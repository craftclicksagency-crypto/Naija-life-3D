/**
 * The rules every paid parcel shares, alone or for two (INT-02, D4): five a game day, a short wait between them, and the
 * parcel really carried from a counter to a desk.
 */
import { PARCEL_DESKS, PARCEL_RADIUS_M, requireAt, travelledSince } from './places.mjs';
import { requireAllowance, requireCooldown, ruleOf } from './rules.mjs';
import { Rejection } from './wallet.mjs';

/** Whether the player may be paid for another parcel now. */
export async function requireParcelWork(tx, id) {
  await requireAllowance(tx, id, { activity: 'parcel', limit: 'parcel.per_day', message: 'You have done all the paid deliveries for today.' });
}

/** At a desk, on foot or by road since `collectedAt` (a database time), and within the day's limit. */
export async function requireDelivery(tx, id, collectedAt) {
  const world = await requireAt(tx, id, PARCEL_DESKS, PARCEL_RADIUS_M, 'Take the parcel to the courier desk.');
  if (travelledSince(world, collectedAt)) throw new Rejection('travelled', 'The parcel was left behind when you travelled by map. Collect it again.');
  const least = await ruleOf(tx, 'parcel.min_seconds');
  const { rows: [{ seconds }] } = await tx.query('SELECT extract(epoch FROM clock_timestamp() - $1::timestamptz)::float8 AS seconds', [collectedAt]);
  if (seconds < least) throw new Rejection('too_soon', 'That was too quick. Carry on.', { retryAfterSeconds: Math.ceil(least - seconds) });
  await requireParcelWork(tx, id);
  await requireCooldown(tx, id, 'parcel', 'parcel.cooldown_seconds');
}
