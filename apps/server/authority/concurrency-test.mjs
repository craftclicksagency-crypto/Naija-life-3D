import { createDatabase } from './db.mjs';
import { randomUUID } from 'node:crypto';

const url = new URL(process.env.DATABASE_URL);
if (url.hostname !== '127.0.0.1' || url.pathname !== '/naija_disposable' ||
    !/^-c search_path=test_[0-9a-f]{32}$/.test(url.searchParams.get('options')) ||
    url.searchParams.size !== 1) throw new Error('Isolated local test schema required');
const database = createDatabase(url.href);
const client = await database.pool.connect();
const accountId = `concurrency_${randomUUID()}`;
try {
  await database.migrate();
  await client.query('BEGIN');
  await client.query('INSERT INTO accounts(id, email, display_name, password_hash, wallet) VALUES($1, $2, $3, $4, $5)', [accountId, `${accountId}@test.invalid`, 'Concurrency Test', 'test', 20_000]);
  await client.query('INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, created_at) VALUES($1, $2, $3, $4, $5, now())', [`starter_${accountId}`, accountId, 20_000, 'credit', 'Concurrency test starter']);
  await client.query('COMMIT');
  const attempts = await Promise.all(Array.from({ length: 20 }, async (_, index) => {
    const worker = await database.pool.connect();
    try {
      await worker.query('BEGIN');
      const result = await worker.query('UPDATE accounts SET wallet = wallet - 100, updated_at = now() WHERE id = $1 AND wallet >= 100 RETURNING wallet', [accountId]);
      if (result.rowCount !== 1) { await worker.query('ROLLBACK'); return false; }
      await worker.query('INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, created_at) VALUES($1, $2, $3, $4, $5, now())', [`debit_${accountId}_${index}`, accountId, -100, 'debit', 'Concurrency test debit']);
      await worker.query('COMMIT');
      return true;
    } catch (error) { await worker.query('ROLLBACK'); throw error; } finally { worker.release(); }
  }));
  const check = await client.query('SELECT wallet, (SELECT COALESCE(SUM(amount), 0) FROM wallet_transactions WHERE account_id = $1) AS ledger_balance FROM accounts WHERE id = $1', [accountId]);
  const row = check.rows[0];
  if (attempts.filter(Boolean).length !== 20 || Number(row.wallet) !== 18_000 || Number(row.ledger_balance) !== 18_000) throw new Error(`Concurrency invariant failed: ${JSON.stringify(row)}`);
  console.log('PostgreSQL concurrency test passed: 20/20 debits, wallet and ledger balanced.');
} finally {
  await client.query('DELETE FROM accounts WHERE id = $1', [accountId]);
  client.release();
  await database.close();
}
