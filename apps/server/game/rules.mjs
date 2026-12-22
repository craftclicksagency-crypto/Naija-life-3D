/**
 * The economy's adjustable rules (INT-02): limits, cooldowns and caps. The defaults are the owner's decisions of 22 Dec 2026
 * (D2, D4, D5) or marked PROVISIONAL. A row in economy_rules replaces a default at once, on every server, within the
 * range given here; tools/reconcile/set-economy-rule.mjs writes it and keeps the history.
 *
 * Limits count on the database's clock over the last game day (48 real minutes). The device's clock and the game's own
 * clock, which sleeping moves on, are never used.
 */
import { Rejection } from './wallet.mjs';

const rule = (value, min, max, about) => Object.freeze({ value, min, max, about });
export const RULES = Object.freeze({
  'gameday.seconds': rule(2880, 60, 86_400, 'length of a game day for limits, in real seconds'),
  'parcel.per_day': rule(5, 0, 50, 'paid parcel deliveries per game day, alone and for two together (D4)'),
  'parcel.cooldown_seconds': rule(30, 0, 3600, 'wait between paid deliveries (PROVISIONAL)'),
  'parcel.min_seconds': rule(8, 0, 600, 'shortest believable time from counter to desk (PROVISIONAL)'),
  'mission.per_day': rule(6, 0, 50, 'paid story missions per game day, each at most once (PROVISIONAL)'),
  'custom.per_day': rule(2, 0, 50, 'paid custom missions per game day (PROVISIONAL)'),
  'contract.per_day': rule(1, 0, 20, 'bullion escort and corporate merger, each, per game day (PROVISIONAL)'),
  'mission.cooldown_seconds': rule(120, 0, 7200, 'wait between paid missions (PROVISIONAL)'),
  'tailor.per_day': rule(6, 0, 50, 'paid tailoring orders per game day (PROVISIONAL)'),
  'music.royalties_per_day': rule(4100, 0, 1_000_000, 'most royalties paid per game day, in naira (PROVISIONAL)'),
  'transfer.daily_limit': rule(50_000, 0, 10_000_000, 'most a player can send in any 24 hours, in naira (D5)'),
  'transfer.friend_hours': rule(24, 0, 8760, 'how long two players must be friends before money moves (PROVISIONAL)'),
  'transfer.expires_minutes': rule(10, 1, 1440, 'how long a prepared transfer waits for its confirmation'),
  'transfer.protect_starting_money': rule(1, 0, 1, '1: starting and guest money cannot be sent, so new accounts cannot be farmed (PROVISIONAL)'),
  'guest.cap': rule(15_000, 0, 1_000_000, 'most a guest brings into an account, in naira (D2)'),
  'guest.min_minutes': rule(30, 0, 10_080, 'how old a guest pass must be (PROVISIONAL)'),
  'guest.per_address_day': rule(20, 0, 10_000, 'guest conversions from one network address in 24 hours; many phones share one (PROVISIONAL)'),
  'opening.review_repeatable_above': rule(100_000, 0, 1_000_000_000, 'mission pay in a save above which its balance is reviewed (PROVISIONAL)'),
  'opening.review_above': rule(1_000_000, 0, 1_000_000_000, 'balance above which it is reviewed (PROVISIONAL)'),
});

/** The value in force. An unknown key is a programming error. */
export async function ruleOf(db, key) {
  const spec = RULES[key];
  if (!spec) throw new TypeError('unknown economy rule ' + key);
  const { rows: [row] } = await db.query('SELECT value FROM economy_rules WHERE rule_key = $1', [key]);
  const value = row ? Number(row.value) : spec.value;
  // a value written past the tool is held to the allowed range
  return Math.max(spec.min, Math.min(spec.max, value));
}

export async function allRules(db) {
  const out = {};
  for (const key of Object.keys(RULES)) out[key] = await ruleOf(db, key);
  return out;
}

/** Changes a rule, with its reason, in the caller's transaction. */
export async function setRule(tx, key, value, reason) {
  const spec = RULES[key];
  if (!spec) throw new TypeError('unknown economy rule ' + key);
  if (!Number.isSafeInteger(value) || value < spec.min || value > spec.max) throw new RangeError(`${key} is a whole number from ${spec.min} to ${spec.max}`);
  if (typeof reason !== 'string' || reason.trim().length < 3) throw new TypeError('give a reason');
  const old = await ruleOf(tx, key);
  await tx.query(`INSERT INTO economy_rules(rule_key, value) VALUES ($1, $2)
    ON CONFLICT (rule_key) DO UPDATE SET value = $2, updated_at = clock_timestamp()`, [key, value]);
  await tx.query('INSERT INTO economy_rule_changes(rule_key, old_value, new_value, reason) VALUES ($1, $2, $3, $4)', [key, old, value, reason.trim()]);
  return { key, old, value };
}

/**
 * Refuses paid work past its limit for the game day. `activity` is one name or a list that share the limit. Runs under
 * the player's lock, so two requests cannot both take the last place.
 */
export async function requireAllowance(tx, accountId, { activity, limit, message = 'You have done all the paid work of this kind for today.' }) {
  const most = await ruleOf(tx, limit);
  const day = await ruleOf(tx, 'gameday.seconds');
  const { rows } = await tx.query(`SELECT extract(epoch FROM clock_timestamp() - paid_at)::float8 AS ago FROM paid_activities
    WHERE account_id = $1 AND activity = ANY($2) AND paid_at > clock_timestamp() - make_interval(secs => $3) ORDER BY paid_at DESC`,
  [accountId, [activity].flat(), day]);
  if (rows.length >= most) {
    throw new Rejection('daily_limit', message, { limit: most, ...(most > 0 ? { retryAfterSeconds: Math.max(1, Math.ceil(day - rows[most - 1].ago)) } : {}) });
  }
  return { left: most - rows.length };
}

/** Refuses paid work too soon after the last payment for any of these activities. */
export async function requireCooldown(tx, accountId, activity, key) {
  const wait = await ruleOf(tx, key);
  const { rows: [{ ago }] } = await tx.query(`SELECT extract(epoch FROM clock_timestamp() - max(paid_at))::float8 AS ago FROM paid_activities
    WHERE account_id = $1 AND activity = ANY($2)`, [accountId, [activity].flat()]);
  if (ago !== null && ago < wait) throw new Rejection('cooldown', 'Take a short break before the next one.', { retryAfterSeconds: Math.ceil(wait - ago) });
}

/** Records one payment for work. The same work twice is refused by the key. */
export async function recordPaid(tx, accountId, activity, ref, amount) {
  const { rows } = await tx.query(`INSERT INTO paid_activities(account_id, activity, ref, amount) VALUES ($1, $2, $3, $4)
    ON CONFLICT DO NOTHING RETURNING ref`, [accountId, activity, ref, amount]);
  if (!rows.length) throw new Rejection('already_paid', 'This work is already paid.');
}
