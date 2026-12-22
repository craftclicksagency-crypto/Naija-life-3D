/** A player's needs in the database (player_needs), for every action that changes them. The rules are in needs.mjs. */
import { START, catchUp, NEEDS } from './needs.mjs';

/** A player's needs, locked for the transaction and brought up to the database's now (created at the start values). */
export async function lockNeeds(tx, accountId) {
  await tx.query(`INSERT INTO player_needs(account_id, energy, hunger, hygiene, comfort, health, social, stress, motivation, as_of)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, clock_timestamp()) ON CONFLICT (account_id) DO NOTHING`,
  [accountId, ...NEEDS.map((n) => START[n])]);
  const { rows: [row] } = await tx.query(`SELECT *, (extract(epoch FROM as_of) * 1000)::bigint AS as_of_ms,
    (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now_ms FROM player_needs WHERE account_id = $1 FOR UPDATE`, [accountId]);
  const stored = Object.fromEntries(NEEDS.map((n) => [n, Number(row[n])]));
  return { values: catchUp(stored, Number(row.as_of_ms), Number(row.now_ms)), revision: Number(row.revision) };
}

export async function saveNeeds(tx, accountId, values) {
  const { rows: [row] } = await tx.query(`UPDATE player_needs SET energy = $2, hunger = $3, hygiene = $4, comfort = $5,
    health = $6, social = $7, stress = $8, motivation = $9, as_of = clock_timestamp(), revision = revision + 1
    WHERE account_id = $1 RETURNING revision`, [accountId, ...NEEDS.map((n) => values[n])]);
  return { values, revision: Number(row.revision) };
}
