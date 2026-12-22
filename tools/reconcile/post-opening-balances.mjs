/**
 * Brings existing players' balances and belongings from the saves the server holds into the server's records (INT-02, D1).
 * Clean balances are kept in full. Anything doubtful is written down for review with its reasons and NOT changed: the
 * owner decides each one. Running it again changes nothing. It does not switch anyone to the server's wallet.
 *
 *   DATABASE_URL=... node tools/reconcile/post-opening-balances.mjs --dry-run
 *   DATABASE_URL=... node tools/reconcile/post-opening-balances.mjs --apply --writers-stopped
 *   DATABASE_URL=... node tools/reconcile/post-opening-balances.mjs --review            accounts waiting, by id only
 *   DATABASE_URL=... node tools/reconcile/post-opening-balances.mjs --release <account id> --reason "..." [--amount <naira>]
 *
 * It prints totals, flags and account ids; never names, usernames or save contents.
 */
import { lockPlayers } from '../../apps/server/game/locks.mjs';
import { hasActivity, openFromSave, reviewOpening } from '../../apps/server/game/opening.mjs';
import { auditSave, balanceOf, digestOf } from '../../apps/server/game/provenance.mjs';
import { ruleOf } from '../../apps/server/game/rules.mjs';
import { DryRun, argOf, orDry, run, withDatabase } from './operator.mjs';

/** The newest save the server holds: the account's own, or the one imported from the old store. */
async function saveOf(tx, id) {
  const { rows: [r] } = await tx.query(`SELECT coalesce(s.save, l.save) AS save FROM accounts a LEFT JOIN account_saves s ON s.account_id = a.id
    LEFT JOIN legacy_game_saves l ON l.account_id = a.id WHERE a.id = $1`, [id]);
  return r?.save ?? null;
}

export async function postOpenings(db, { dryRun = false } = {}) {
  const totals = { accounts: 0, alreadyDone: 0, noBalance: 0, posted: 0, review: 0, nairaPosted: 0, nairaUnderReview: 0, flags: {}, dryRun };
  const { rows } = await db.query('SELECT id FROM accounts WHERE deleted_at IS NULL ORDER BY id');
  for (const { id } of rows) {
    totals.accounts++;
    // one account, one transaction: a failure stops the run and the accounts before it stay complete
    const r = await orDry(db.transaction(async (tx) => {
      await lockPlayers(tx, [id]);
      if ((await tx.query('SELECT 1 FROM wallet_openings WHERE account_id = $1', [id])).rows.length) return { kind: 'alreadyDone' };
      const save = await saveOf(tx, id);
      if (balanceOf(save) === null) return { kind: 'noBalance' };
      const audit = auditSave(save, { repeatableAbove: await ruleOf(tx, 'opening.review_repeatable_above'), balanceAbove: await ruleOf(tx, 'opening.review_above') });
      if (await hasActivity(tx, id)) audit.flags.push('server_activity');
      const result = { kind: audit.flags.length ? 'review' : 'posted', found: audit.found, flags: audit.flags };
      if (audit.flags.length) await reviewOpening(tx, id, save, audit);
      else await openFromSave(tx, id, save, audit, { source: 'save', amount: audit.found, withGoods: true });
      if (dryRun) throw new DryRun(result);
      return result;
    }));
    totals[r.kind]++;
    if (r.kind === 'posted') totals.nairaPosted += r.found;
    if (r.kind === 'review') { totals.nairaUnderReview += r.found; for (const f of r.flags) totals.flags[f] = (totals.flags[f] ?? 0) + 1; }
  }
  return totals;
}

export async function waiting(db) {
  const { rows } = await db.query(`SELECT account_id, found, verified, flags FROM wallet_openings WHERE status = 'review' ORDER BY created_at, account_id`);
  return rows.map((r) => ({ accountId: r.account_id, found: Number(r.found), verified: Number(r.verified), flags: r.flags }));
}

/** The owner's decision on one reviewed balance: all of it unless `amount` says otherwise. */
export async function release(db, id, { reason, amount }) {
  if (typeof reason !== 'string' || reason.trim().length < 3) throw new Error('Give the reason: --reason "..."');
  return db.transaction(async (tx) => {
    await lockPlayers(tx, [id]);
    const { rows: [o] } = await tx.query(`SELECT * FROM wallet_openings WHERE account_id = $1 AND status = 'review' FOR UPDATE`, [id]);
    if (!o) throw new Error('No balance of that account is waiting for review.');
    // money already earned or spent on the server cannot be merged with a second balance by a rule
    if (await hasActivity(tx, id)) throw new Error('That account has already used its server wallet; it needs a correcting entry instead.');
    const save = await saveOf(tx, id);
    if (balanceOf(save) === null || digestOf(save) !== o.save_digest) throw new Error('The save has changed since it was reviewed. Nothing was changed.');
    const chosen = amount ?? Number(o.found);
    if (!Number.isSafeInteger(chosen) || chosen < 0 || chosen > Number(o.found)) throw new Error('The amount is a whole number from 0 to the balance found.');
    const audit = { ...auditSave(save), found: Number(o.found), verified: Number(o.verified), flags: o.flags };
    const wallet = await openFromSave(tx, id, save, audit, { source: 'save', amount: chosen, withGoods: true, decision: reason.trim() });
    return { accountId: id, posted: wallet.balance };
  });
}

run(import.meta.url, async (argv) => withDatabase(async (db) => {
  const id = argOf(argv, '--release');
  if (id) return release(db, id, { reason: argOf(argv, '--reason'), amount: argOf(argv, '--amount') === undefined ? undefined : Number(argOf(argv, '--amount')) });
  if (argv.includes('--review')) return waiting(db);
  if (argv.includes('--dry-run') === argv.includes('--apply')) throw new Error('Use --dry-run, --apply, --review or --release.');
  if (argv.includes('--apply') && !argv.includes('--writers-stopped')) throw new Error('Stop the game server first, then pass --writers-stopped.');
  return postOpenings(db, { dryRun: argv.includes('--dry-run') });
}));
