/**
 * Bringing a guest's money into a new account, once (INT-02, D2). The amount comes from the save the account has already
 * uploaded, counts only income the game is known to pay (provenance.mjs), and is capped. The request carries no amount.
 *
 * A guest pass is given to a device when guest play starts and proves only when that was. One pass, one account; one
 * conversion, one account. A reinstall gets a new, young pass. What makes farming accounts pointless is that money
 * brought this way, like all starting money, cannot be sent to another player (transfers.mjs).
 */
import { createHash, randomBytes } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { hasActivity, openFromSave } from './opening.mjs';
import { auditSave, balanceOf } from './provenance.mjs';
import { ruleOf } from './rules.mjs';
import { Rejection } from './wallet.mjs';
import { ORIGIN_BALANCE } from './catalogue.mjs';

const hash = (pass) => createHash('sha256').update(pass).digest('hex');
const PASSES_PER_HOUR = 60;

/** Counts one use of `key`; false once there are more than `limit` in the window. */
async function within(tx, key, limit, seconds) {
  const { rows: [r] } = await tx.query(`INSERT INTO rate_limit_buckets(bucket_key, window_started_at, request_count, updated_at)
      VALUES ($1, clock_timestamp(), 1, clock_timestamp())
    ON CONFLICT (bucket_key) DO UPDATE SET
      window_started_at = CASE WHEN rate_limit_buckets.window_started_at <= clock_timestamp() - make_interval(secs => $2) THEN clock_timestamp() ELSE rate_limit_buckets.window_started_at END,
      request_count = CASE WHEN rate_limit_buckets.window_started_at <= clock_timestamp() - make_interval(secs => $2) THEN 1 ELSE rate_limit_buckets.request_count + 1 END,
      updated_at = clock_timestamp()
    RETURNING request_count`, [key, seconds]);
  return r.request_count <= limit;
}

/** POST /api/game/guest-pass: no sign-in, no personal data; the server keeps only the pass's hash and time. */
export async function issuePass(db, address) {
  await db.query(`DELETE FROM rate_limit_buckets WHERE bucket_key LIKE 'guest-%' AND window_started_at < clock_timestamp() - interval '2 days'`);
  if (!(await within(db, 'guest-pass:' + address, PASSES_PER_HOUR, 3600))) throw new RequestError(429, 'Too many requests. Try again later.');
  const guestPass = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO guest_passes(pass_hash) VALUES ($1)', [hash(guestPass)]);
  return { guestPass };
}

/** guest.convert { guestPass } */
export async function convert(tx, id, params, actionId, ctx) {
  if (Object.keys(params).some((k) => k !== 'guestPass')) throw new RequestError(400, 'Send only the guest pass; the server works out the amount.');
  if (!/^[A-Za-z0-9_-]{43}$/.test(params.guestPass ?? '')) throw new RequestError(400, 'That guest pass is not valid.');
  if ((await tx.query('SELECT 1 FROM wallet_openings WHERE account_id = $1', [id])).rows.length) throw new Rejection('already_converted', 'Your guest progress is already in this account.');
  if ((await tx.query('SELECT 1 FROM legacy_game_saves WHERE account_id = $1', [id])).rows.length) throw new Rejection('not_a_guest', 'This account was not made from guest play.');
  if (await hasActivity(tx, id)) throw new Rejection('after_activity', 'Guest progress is brought in before the account is used.');
  const { rows: [pass] } = await tx.query(`SELECT used_by, extract(epoch FROM clock_timestamp() - created_at)::float8 / 60 AS minutes
    FROM guest_passes WHERE pass_hash = $1 FOR UPDATE`, [hash(params.guestPass)]);
  if (!pass) throw new Rejection('unknown_pass', 'That guest pass is not known.');
  if (pass.used_by) throw new Rejection('pass_used', 'That guest pass has been used.');
  const least = await ruleOf(tx, 'guest.min_minutes');
  if (pass.minutes < least) throw new Rejection('pass_too_new', 'Play a little longer as a guest first.', { retryAfterSeconds: Math.ceil((least - pass.minutes) * 60) });
  const { rows: [saved] } = await tx.query('SELECT save FROM account_saves WHERE account_id = $1', [id]);
  if (balanceOf(saved?.save) === null) throw new Rejection('no_save', 'There is no guest progress in this account yet.');
  if (!(await within(tx, 'guest-convert:' + (ctx?.address ?? 'local'), await ruleOf(tx, 'guest.per_address_day'), 86_400))) {
    throw new Rejection('too_many', 'Too many guest accounts from this network today. Try again tomorrow.');
  }
  const save = saved.save;
  const audit = auditSave(save);
  const cap = await ruleOf(tx, 'guest.cap');
  const amount = Math.min(audit.verified, cap);
  // belongings come too when the history adds up and recognised income could have paid for them
  const withGoods = !audit.flags.some((f) => ['history_mismatch', 'bad_entry', 'no_history', 'goods_exceed_spending', 'unknown_goods', 'test_money'].includes(f)) && audit.goodsValue <= audit.known;
  await openFromSave(tx, id, save, audit, { source: 'guest', amount, withGoods });
  await tx.query('UPDATE guest_passes SET used_by = $2, used_at = clock_timestamp() WHERE pass_hash = $1', [hash(params.guestPass), id]);
  // the origin was chosen in guest play; it is not chosen (or paid) again
  const originId = Object.hasOwn(ORIGIN_BALANCE, save.economy.origin ?? '') ? save.economy.origin : null;
  if (originId) await tx.query('INSERT INTO player_origins(account_id, origin_id) VALUES ($1, $2)', [id, originId]);
  return { amount, cap, capped: audit.verified > cap, goodsBrought: withGoods, originId };
}
