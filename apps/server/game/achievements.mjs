/**
 * Achievements (roadmap M5, master design M5): paths the player can finish without romance, a degree or owning
 * property. The player chooses the path they are working towards; the server recognises an achievement only from its
 * own records (paid deliveries, settled tailor orders), once, and never takes it away.
 */
import { RequestError } from '../accounts.mjs';
import { Rejection } from './wallet.mjs';
import { ordersDelivered } from './business.mjs';
import { sharedDeliveries } from './shared.mjs';

/** Parcels delivered and paid: solo parcel runs (M1) and shared runs (M5). */
async function deliveries(tx, id) {
  const { rows: [{ n }] } = await tx.query(`SELECT count(*)::int AS n FROM mission_attempts WHERE account_id = $1 AND state = 'delivered'`, [id]);
  return Number(n) + await sharedDeliveries(tx, id);
}

export const ACHIEVEMENTS = Object.freeze({
  trusted_courier: Object.freeze({ id: 'trusted_courier', title: 'Trusted courier', goal: 10, unit: 'parcels delivered', count: deliveries }),
  master_tailor: Object.freeze({ id: 'master_tailor', title: 'Master tailor', goal: 5, unit: 'tailoring orders delivered', count: ordersDelivered }),
});

export async function choose(tx, id, params) {
  const achievementId = typeof params.achievementId === 'string' ? params.achievementId : '';
  if (!Object.hasOwn(ACHIEVEMENTS, achievementId)) throw new RequestError(400, 'Choose one of: ' + Object.keys(ACHIEVEMENTS).join(', ') + '.');
  await tx.query('UPDATE player_achievements SET chosen = false WHERE account_id = $1 AND chosen AND achievement_id <> $2', [id, achievementId]);
  await tx.query(`INSERT INTO player_achievements(account_id, achievement_id, chosen, chosen_at) VALUES ($1, $2, true, clock_timestamp())
    ON CONFLICT (account_id, achievement_id) DO UPDATE SET chosen = true, chosen_at = clock_timestamp()`, [id, achievementId]);
  return (await progress(tx, id)).find((a) => a.achievementId === achievementId);
}

/** Every achievement's progress; any newly reached is recorded as earned (once). */
export async function progress(tx, id) {
  const { rows } = await tx.query('SELECT achievement_id, chosen, earned_at FROM player_achievements WHERE account_id = $1', [id]);
  const held = Object.fromEntries(rows.map((r) => [r.achievement_id, r]));
  const out = [];
  for (const a of Object.values(ACHIEVEMENTS)) {
    const done = await a.count(tx, id);
    let earnedAt = held[a.id]?.earned_at ?? null;
    if (!earnedAt && done >= a.goal) {
      const { rows: [r] } = await tx.query(`INSERT INTO player_achievements(account_id, achievement_id, earned_at) VALUES ($1, $2, clock_timestamp())
        ON CONFLICT (account_id, achievement_id) DO UPDATE SET earned_at = coalesce(player_achievements.earned_at, clock_timestamp())
        RETURNING earned_at`, [id, a.id]);
      earnedAt = r.earned_at;
    }
    out.push({ achievementId: a.id, title: a.title, goal: a.goal, unit: a.unit, done: Math.min(done, a.goal),
      chosen: held[a.id]?.chosen === true, earned: !!earnedAt, earnedAt });
  }
  return out;
}

export async function clearChoice(tx, id) {
  const { rowCount } = await tx.query('UPDATE player_achievements SET chosen = false WHERE account_id = $1 AND chosen', [id]);
  if (!rowCount) throw new Rejection('nothing_chosen', 'You have not chosen a path.');
  return { chosen: null };
}
