/**
 * The one wallet writer (roadmap M1, ECO-08). Every naira that enters or leaves a player's wallet on the game's server
 * goes through postWallet, inside the caller's transaction:
 *  - the account row is locked first, so two actions on one wallet run one after the other;
 *  - the ledger entry (wallet_transactions) and the balance (accounts.wallet) change together, so the wallet always
 *    equals the sum of its ledger;
 *  - the wallet revision rises by one with every change, so a client holding an older revision can be told;
 *  - a wallet never goes below zero: that is a rejection, with nothing written.
 * game-authority.test.mjs checks that no other server file writes accounts.wallet or wallet_transactions.
 */

/** A business refusal: stored with the action and replayed on retry. Never thrown after a write the caller keeps. */
export class Rejection extends Error {
  constructor(reason, message, details = {}) {
    super(message);
    this.reason = reason;
    this.details = details;
  }
}

/**
 * Locks the account's wallet for the rest of the transaction and returns it. NO KEY: the account's id never changes, so
 * another player may still write a row that refers to this account (a mute, a report) without waiting for the wallet.
 */
export async function lockWallet(tx, accountId) {
  const { rows: [row] } = await tx.query('SELECT wallet, wallet_revision FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [accountId]);
  if (!row) throw new Error('No such account.');
  return { balance: Number(row.wallet), revision: Number(row.wallet_revision) };
}

/**
 * Adds `amount` (negative to spend) to the wallet with one ledger entry. `id` must be unique for the account and
 * stable for the action it records, so the same action can never be entered twice.
 */
export async function postWallet(tx, accountId, { id, amount, description, attemptId = null, metadata = {} }) {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new TypeError('amount must be a non-zero whole number of naira');
  if (typeof id !== 'string' || !id) throw new TypeError('a ledger entry needs an id');
  const wallet = await lockWallet(tx, accountId);
  const balance = wallet.balance + amount;
  if (balance < 0) {
    throw new Rejection('insufficient_funds', 'Not enough money for that.', { balance: wallet.balance, needed: -amount });
  }
  await tx.query(`INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, attempt_id, metadata, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, clock_timestamp())`,
  [id, accountId, amount, amount > 0 ? 'credit' : 'debit', description, attemptId, JSON.stringify(metadata)]);
  await tx.query('UPDATE accounts SET wallet = $2, wallet_revision = wallet_revision + 1 WHERE id = $1', [accountId, balance]);
  return { transactionId: id, balance, revision: wallet.revision + 1 };
}
