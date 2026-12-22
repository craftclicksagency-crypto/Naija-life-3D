/** The wallet's history and receipts, for the player who owns them (INT-02). Reading only. */
import { RequestError } from '../accounts.mjs';

export async function history(db, id, query) {
  const limit = Number(query.get('limit') ?? 30);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RequestError(400, 'limit is 1 to 100.');
  let at = null, before = null;
  const cursor = query.get('before');
  if (cursor) {
    try { [at, before] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')); } catch { /* checked below */ }
    if (!/^\d{1,20}$/.test(at ?? '') || typeof before !== 'string') throw new RequestError(400, 'That page of the history does not exist.');
  }
  // whole microseconds, so no two entries are lost to a rounded time
  const { rows } = await db.query(`SELECT t.id, t.amount, t.description, t.created_at, (extract(epoch FROM t.created_at) * 1000000)::bigint::text AS us, r.receipt_id
    FROM wallet_transactions t LEFT JOIN purchase_receipts r ON r.account_id = t.account_id AND r.transaction_id = t.id
    WHERE t.account_id = $1 AND ($2::text IS NULL OR ((extract(epoch FROM t.created_at) * 1000000)::bigint, t.id) < ($2::text::bigint, $3::text))
    ORDER BY t.created_at DESC, t.id DESC LIMIT $4`, [id, at, before, limit + 1]);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    entries: page.map((t) => ({ id: t.id, amount: Number(t.amount), description: t.description, at: t.created_at, receiptId: t.receipt_id ?? null })),
    next: rows.length > limit ? Buffer.from(JSON.stringify([last.us, last.id])).toString('base64url') : null,
  };
}

export async function receiptOf(db, id, receiptId) {
  const { rows: [r] } = await db.query(`SELECT p.receipt_id, p.transaction_id, p.receipt, t.amount, t.created_at FROM purchase_receipts p
    JOIN wallet_transactions t ON t.account_id = p.account_id AND t.id = p.transaction_id WHERE p.account_id = $1 AND p.receipt_id = $2`, [id, receiptId]);
  if (!r) throw new RequestError(404, 'There is no such receipt.');
  return { receiptId: r.receipt_id, transactionId: r.transaction_id, amount: Number(r.amount), at: r.created_at, receipt: r.receipt };
}
