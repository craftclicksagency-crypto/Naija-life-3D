/**
 * Sending money to a friend (INT-02, D5). Two steps: transfer.prepare names the friend and shows who and how much;
 * transfer.confirm moves the money, both wallets together. Friends only, by the same age and blocking rules as any
 * connection between two players (social.mjs mayInvite), up to a limit in any 24 hours on the database's clock. Both
 * players' locks are held (locks.mjs).
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { requireLocks } from './locks.mjs';
import { receipt } from './ownership.mjs';
import { ruleOf } from './rules.mjs';
import { mayInvite, otherPlayer, profile } from './social.mjs';
import { Rejection, lockWallet, postWallet } from './wallet.mjs';

/** Everything that must hold, now, for `amount` to go from `me` to `other`. */
async function requireSendable(tx, me, other, amount) {
  await mayInvite(tx, me, other);
  const hours = await ruleOf(tx, 'transfer.friend_hours');
  const { rows: [f] } = await tx.query(`SELECT extract(epoch FROM clock_timestamp() - since)::float8 / 3600 AS hours FROM player_friends
    WHERE account_id = $1 AND friend_id = $2`, [me.id, other.id]);
  if (!f) throw new Rejection('not_friends', 'You can send money to friends only.');
  if (f.hours < hours) throw new Rejection('friendship_too_new', `You can send money ${hours} hours after becoming friends.`, { retryAfterSeconds: Math.ceil((hours - f.hours) * 3600) });
  const limit = await ruleOf(tx, 'transfer.daily_limit');
  const { rows: [{ sent }] } = await tx.query(`SELECT coalesce(sum(amount), 0)::bigint AS sent FROM player_transfers
    WHERE from_id = $1 AND status = 'sent' AND sent_at > clock_timestamp() - interval '24 hours'`, [me.id]);
  const left = Math.max(0, limit - Number(sent));
  if (amount > left) throw new Rejection('transfer_limit', `You can send ₦${left.toLocaleString('en-NG')} more in this 24 hours.`, { limit, left });
  const { balance } = await lockWallet(tx, me.id);
  if (amount > balance) throw new Rejection('insufficient_funds', 'Not enough money for that.', { balance, needed: amount });
  if (await ruleOf(tx, 'transfer.protect_starting_money')) {
    // money given to every new account stays with that account, or making accounts would make money. What can be sent is
    // what was earned or received and not already sent; a refund is neither
    const { rows: [{ earned }] } = await tx.query(`SELECT coalesce(sum(amount) FILTER (WHERE amount > 0
        AND id NOT IN ('tx_starter_' || $1::text, 'tx_origin_' || $1::text, 'tx_guest_' || $1::text)
        AND id NOT LIKE 'tx\\_taxi\\_refund\\_%' AND id NOT LIKE 'tx\\_credit\\_%'), 0)::bigint
      + coalesce(sum(amount) FILTER (WHERE id LIKE 'tx\\_tr\\_%\\_out'), 0)::bigint AS earned
      FROM wallet_transactions WHERE account_id = $1`, [me.id]);
    const free = Math.max(0, Math.min(balance, Number(earned)));
    if (amount > free) throw new Rejection('starting_money', `You can send money you have earned: ₦${free.toLocaleString('en-NG')} now. Starting money stays with you.`, { sendable: free });
  }
  return { left: left - amount, limit };
}

/** transfer.prepare { username, amount }: nothing moves yet. */
export async function prepare(tx, id, params) {
  const { amount } = params;
  if (!Number.isSafeInteger(amount) || amount < 1) throw new RequestError(400, 'Send a whole amount of naira above 0.');
  const me = await profile(tx, id), other = await otherPlayer(tx, id, params);
  requireLocks(tx, id, other.id);
  const { left, limit } = await requireSendable(tx, me, other, amount);
  await tx.query(`UPDATE player_transfers SET status = 'cancelled' WHERE from_id = $1 AND status = 'prepared'`, [id]); // one at a time
  const transferId = 'tr_' + randomUUID();
  const minutes = await ruleOf(tx, 'transfer.expires_minutes');
  await tx.query(`INSERT INTO player_transfers(transfer_id, from_id, to_id, amount, status, expires_at)
    VALUES ($1, $2, $3, $4, 'prepared', clock_timestamp() + make_interval(mins => $5))`, [transferId, id, other.id, amount, minutes]);
  return { transferId, to: other.username, amount, status: 'prepared', expiresInMinutes: minutes, limit, leftAfter: left };
}

/** transfer.confirm { transferId, username, amount }: the player repeats what they saw, and the money moves once. */
export async function confirm(tx, id, params) {
  const transferId = typeof params.transferId === 'string' ? params.transferId : '';
  const { rows: [t] } = await tx.query(`SELECT *, expires_at <= clock_timestamp() AS expired FROM player_transfers WHERE transfer_id = $1 AND from_id = $2 FOR UPDATE`, [transferId, id]);
  if (!t) throw new Rejection('no_such_transfer', 'That transfer is not yours.');
  requireLocks(tx, id, t.to_id);
  if (t.status === 'sent') throw new Rejection('already_paid', 'This transfer is already sent.');
  if (t.status !== 'prepared') throw new Rejection('transfer_closed', 'That transfer was cancelled.');
  if (t.expired) throw new Rejection('expired', 'The transfer ran out of time. Start it again.');
  const me = await profile(tx, id), other = await profile(tx, t.to_id);
  if (!other) throw new Rejection('no_such_player', 'That player is no longer here.');
  const amount = Number(t.amount);
  if (params.amount !== amount || String(params.username).toLowerCase() !== other.username.toLowerCase()) {
    throw new Rejection('confirmation_mismatch', 'The name or the amount is not the one you prepared.', { to: other.username, amount });
  }
  const { left } = await requireSendable(tx, me, other, amount);
  const out = await postWallet(tx, id, { id: `tx_${transferId}_out`, amount: -amount, description: 'Sent to ' + other.username, metadata: { transferId } });
  const into = await postWallet(tx, other.id, { id: `tx_${transferId}_in`, amount, description: 'Received from ' + me.username, metadata: { transferId } });
  await tx.query(`UPDATE player_transfers SET status = 'sent', sent_at = clock_timestamp() WHERE transfer_id = $1`, [transferId]);
  const body = { kind: 'transfer', transferId, from: me.username, to: other.username, amount };
  const receiptId = await receipt(tx, id, out.transactionId, body);
  await receipt(tx, other.id, into.transactionId, body);
  return { transferId, to: other.username, amount, status: 'sent', left, receiptId };
}

export async function cancel(tx, id, params) {
  const { rows } = await tx.query(`UPDATE player_transfers SET status = 'cancelled' WHERE transfer_id = $1 AND from_id = $2 AND status = 'prepared' RETURNING transfer_id`,
    [typeof params.transferId === 'string' ? params.transferId : '', id]);
  if (!rows.length) throw new Rejection('transfer_closed', 'There is no transfer waiting to be cancelled.');
  return { transferId: rows[0].transfer_id, status: 'cancelled' };
}
