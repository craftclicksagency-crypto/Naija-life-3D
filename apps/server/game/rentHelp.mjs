/**
 * Money friends pay towards a rent (INT-02). It belongs to one tenancy and one week's rent (home_rent_contributions),
 * never to the owner's wallet: held until that rent falls due, used then, or given back if the rent ends first.
 * Always true: what guests were charged = used + refunded + held.
 *
 * Giving it back must not lock every guest's wallet while the owner's action runs, so it is written as a pending credit
 * and the guest's own next request takes it, once (settleCredits).
 */
import { randomUUID } from 'node:crypto';
import { postWallet } from './wallet.mjs';

/** What friends have paid towards the rent of `tenancy` due on `dueDay`. */
export async function heldFor(tx, ownerId, tenancy, dueDay) {
  const { rows: [r] } = await tx.query(`SELECT coalesce(sum(amount), 0)::bigint AS held FROM home_rent_contributions
    WHERE owner_id = $1 AND tenancy = $2 AND due_day = $3 AND state = 'held'`, [ownerId, tenancy, dueDay]);
  return Number(r.held);
}

/** Records one week's rent as paid, and the friends' money for it as used. The key refuses a second payment. */
export async function recordRent(tx, ownerId, { homeId, tenancy, dueDay, total, fromFriends = 0 }) {
  await tx.query(`INSERT INTO home_rent_payments(owner_id, tenancy, due_day, home_id, total, from_friends, from_owner)
    VALUES ($1, $2, $3, $4, $5, $6, $7)`, [ownerId, tenancy, dueDay, homeId, total, fromFriends, total - fromFriends]);
  if (fromFriends > 0) {
    await tx.query(`UPDATE home_rent_contributions SET state = 'used', settled_at = clock_timestamp()
      WHERE owner_id = $1 AND tenancy = $2 AND due_day = $3 AND state = 'held'`, [ownerId, tenancy, dueDay]);
  }
}

/** The rent has ended (left, bought, moved out): each friend's unused money becomes a credit waiting for them. */
export async function giveBack(tx, ownerId, tenancy) {
  const { rows } = await tx.query(`UPDATE home_rent_contributions SET state = 'refunded', settled_at = clock_timestamp()
    WHERE owner_id = $1 AND tenancy = $2 AND state = 'held' RETURNING contribution_id, guest_id, amount, home_id`, [ownerId, tenancy]);
  for (const c of rows) {
    await tx.query(`INSERT INTO wallet_pending_credits(credit_id, account_id, amount, description, metadata) VALUES ($1, $2, $3, $4, $5::jsonb)`,
      ['credit_' + c.contribution_id, c.guest_id, c.amount, 'Rent help given back', JSON.stringify({ contributionId: c.contribution_id, homeId: c.home_id })]);
  }
}

/** Puts credits waiting for this player into their wallet, each once. Runs under the player's lock. */
export async function settleCredits(tx, id) {
  const { rows } = await tx.query(`UPDATE wallet_pending_credits SET taken_at = clock_timestamp()
    WHERE account_id = $1 AND taken_at IS NULL RETURNING credit_id, amount, description, metadata`, [id]);
  for (const c of rows) await postWallet(tx, id, { id: 'tx_' + c.credit_id, amount: Number(c.amount), description: c.description, metadata: c.metadata });
  return rows.length;
}

export async function contribute(tx, ownerId, guestId, { homeId, tenancy, dueDay, amount, transactionId }) {
  await tx.query(`INSERT INTO home_rent_contributions(contribution_id, owner_id, home_id, tenancy, due_day, guest_id, amount, transaction_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, ['rent_' + randomUUID(), ownerId, homeId, tenancy, dueDay, guestId, amount, transactionId]);
}

/** Who has helped with the week now being saved for, by public name. */
export async function helpersFor(tx, ownerId, tenancy, dueDay) {
  const { rows } = await tx.query(`SELECT a.username, sum(c.amount)::bigint AS amount FROM home_rent_contributions c JOIN accounts a ON a.id = c.guest_id
    WHERE c.owner_id = $1 AND c.tenancy = $2 AND c.due_day = $3 AND c.state = 'held' GROUP BY a.username ORDER BY a.username`, [ownerId, tenancy, dueDay]);
  return rows.map((r) => ({ username: r.username, amount: Number(r.amount) }));
}
