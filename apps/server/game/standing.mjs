/** Clout, street heat and election approval on the server (INT-02): changed only by the server's own actions. */
const clamp = (v, low, high) => Math.max(low, Math.min(high, Math.round(v)));
const view = (r) => ({ clout: r.clout, heat: r.heat, approval: r.approval });

export async function standingOf(tx, id) {
  await tx.query('INSERT INTO player_standing(account_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
  return view((await tx.query('SELECT clout, heat, approval FROM player_standing WHERE account_id = $1 FOR UPDATE', [id])).rows[0]);
}
export async function setStanding(tx, id, { clout, heat, approval }) {
  const now = await standingOf(tx, id);
  const next = { clout: clamp(clout ?? now.clout, 0, 1_000_000), heat: clamp(heat ?? now.heat, 0, 100), approval: clamp(approval ?? now.approval, 0, 100) };
  await tx.query('UPDATE player_standing SET clout = $2, heat = $3, approval = $4, updated_at = clock_timestamp() WHERE account_id = $1', [id, next.clout, next.heat, next.approval]);
  return next;
}
export async function addStanding(tx, id, { clout = 0, heat = 0, approval = 0 }) {
  const now = await standingOf(tx, id);
  return setStanding(tx, id, { clout: now.clout + clout, heat: now.heat + heat, approval: now.approval + approval });
}
