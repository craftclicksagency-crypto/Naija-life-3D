import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createDatabase } from './db.mjs';

// A preview gets a fresh namespace, never the normal account server's DB.
// Refuse connection overrides (including host/search_path in URL parameters).
export async function disposableSchema() {
  if (!process.env.NAIJA_TEST_DATABASE_URL)
    throw new Error('Set NAIJA_TEST_DATABASE_URL to a local naija_disposable PostgreSQL database.');
  const url = new URL(process.env.NAIJA_TEST_DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/naija_disposable' || url.search || url.hash)
    throw new Error('Expected a disposable loopback database without connection overrides');
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('options', '-c search_path=' + schema);
  const db = createDatabase(url.href);
  try {
    const {rows:[target]} = await db.pool.query(`SELECT current_database()='naija_disposable'
      AND inet_server_addr()='127.0.0.1'::inet AS isolated`);
    if (!target.isolated) throw new Error('Unexpected database target');
    await db.pool.query('CREATE SCHEMA ' + schema);
  } catch (error) {
    await db.close();
    throw error;
  }
  return {
    db, url,
    async close() {
      try { await db.pool.query('DROP SCHEMA ' + schema + ' CASCADE'); }
      finally { await db.close(); }
    },
  };
}

export function previewProcess(url, port = 0) {
  return spawn(process.execPath, ['server.mjs'], {
    cwd: import.meta.dirname,
    env: {
      ...process.env, NODE_ENV: 'development', NAIJA_TAXI_PREVIEW: '1',
      PORT: String(port), HOST: '127.0.0.1', DATABASE_URL: url.href,
      CORS_ORIGINS: 'http://localhost:5173,http://127.0.0.1:5173',
      AUTH_EMAIL_MODE: '', AUTH_DELIVERY_URL: '', STARTER_ALLOWANCE_NAIRA: '25000',
    },
    stdio: ['ignore','pipe','inherit'],
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fixture = await disposableSchema();
  try {
    const child = previewProcess(fixture.url, 18787);
    child.stdout.pipe(process.stdout);
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => child.kill());
    const [code] = await once(child,'exit');
    process.exitCode = code ?? 0;
  } finally { await fixture.close(); }
}
