/**
 * Shared set-up for the server tests in tools/reconcile: disposable databases (PGlite, or a real PostgreSQL server when
 * PG_TEST_URL is set), the migration chain, and the game's HTTP API over a local port. Nothing here touches a real store.
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { pgDatabase } from '../../apps/server/accountsPostgres.mjs';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DB_LANE = join(ROOT, 'recovery/db/apps/server/migrations');
const OURS = join(ROOT, 'tools/reconcile/migrations');

async function load(dir, name) {
  try { return await import(pathToFileURL(createRequire(join(dir, 'package.json')).resolve(name)).href); } catch { return null; }
}
export const PGlite = (await load(resolve(process.env.PGLITE_DIR ?? join(ROOT, '.local/tools/pglite')), '@electric-sql/pglite'))?.PGlite;
export const pg = (await load(resolve(process.env.PG_MODULE_DIR ?? join(ROOT, '.local/tools/pg')), 'pg'))?.default;
const PG_URL = process.env.PG_TEST_URL;
export const skipLite = PGlite ? false : 'PGlite not found (.local/tools/pglite or PGLITE_DIR)';
export const skipReal = !PG_URL ? 'PG_TEST_URL is not set (no disposable PostgreSQL server given)' : !pg ? 'node-postgres not found' : false;

/** The DB lane chain (inert .snapshot copies), then tools/reconcile/migrations in order, up to and including `upTo`. */
export function chain(upTo) {
  const lane = readdirSync(DB_LANE).filter((f) => f.endsWith('.sql.snapshot')).sort()
    .map((f) => ({ version: f.replace(/\.sql\.snapshot$/, ''), sql: readFileSync(join(DB_LANE, f), 'utf8') }));
  const ours = readdirSync(OURS).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => ({ version: f.replace(/\.sql$/, ''), sql: readFileSync(join(OURS, f), 'utf8') }));
  const all = [...lane, ...ours];
  return upTo ? all.slice(0, all.findIndex((m) => m.version === upTo) + 1) : all;
}

/** As the DB lane's db.mjs migrate(): one transaction, its advisory lock, schema_migrations. */
export async function migrate(db, files) {
  await db.transaction(async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(42875102)');
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const applied = new Set((await tx.query('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
    for (const f of files) {
      if (applied.has(f.version)) continue;
      if (tx.exec) await tx.exec(f.sql); else await tx.query(f.sql);
      await tx.query('INSERT INTO schema_migrations(version) VALUES($1)', [f.version]);
    }
  });
}

const closers = [];
/** Closes every database opened here; call from an after() hook (an open PGlite keeps the process alive). */
export const closeAll = () => Promise.all(closers.splice(0).map((close) => close().catch(() => {})));

/** A migrated PGlite database. */
export async function liteDb(upTo) {
  const db = new PGlite();
  closers.push(() => db.close());
  await migrate(db, chain(upTo));
  return db;
}

/** A migrated database on the real server; `open()` gives another connection pool on it (a second server process). */
export async function realDb(upTo) {
  const name = 'naija_test_' + randomBytes(5).toString('hex');
  const admin = new pg.Client({ connectionString: PG_URL });
  await admin.connect(); await admin.query(`CREATE DATABASE ${name}`); await admin.end();
  const url = new URL(PG_URL); url.pathname = '/' + name;
  const pools = [];
  const open = () => { const pool = new pg.Pool({ connectionString: url.href, max: 8 }); pools.push(pool); return pgDatabase(pool); };
  const db = open();
  closers.push(async () => {
    await Promise.all(pools.map((p) => p.end().catch(() => {})));
    const c = new pg.Client({ connectionString: PG_URL }); await c.connect();
    await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await c.end();
  });
  await migrate(db, chain(upTo));
  return { db, open, url: url.href };
}

/**
 * A migrated schema test_<32 hex> in the database naija_disposable on the real server: the only place where Crusher's
 * ledger gate lets a taxi fare be taken (game/taxi/rides.mjs). Dropped on close. Never point PG_TEST_URL at real data.
 */
export async function disposableDb(upTo) {
  const admin = new pg.Client({ connectionString: PG_URL });
  await admin.connect();
  try {
    if (!(await admin.query("SELECT 1 FROM pg_database WHERE datname = 'naija_disposable'")).rowCount) {
      await admin.query('CREATE DATABASE naija_disposable').catch((error) => { if (error.code !== '42P04') throw error; });
    }
  } finally { await admin.end(); }
  const schema = 'test_' + randomBytes(16).toString('hex');
  const url = new URL(PG_URL);
  url.pathname = '/naija_disposable';
  url.search = '';
  url.searchParams.set('options', '-c search_path=' + schema);
  const pools = [];
  const open = () => { const pool = new pg.Pool({ connectionString: url.href, max: 8 }); pools.push(pool); return pgDatabase(pool); };
  const db = open();
  await db.query('CREATE SCHEMA ' + schema);
  closers.push(async () => {
    await db.query('DROP SCHEMA ' + schema + ' CASCADE').catch(() => {});
    await Promise.all(pools.map((p) => p.end().catch(() => {})));
  });
  await migrate(db, chain(upTo));
  return { db, open, url: url.href, schema };
}

/** An HTTP server around `handler`; returns call(path, { method, token, body }) → { status, data }. */
export async function serve(handler) {
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function call(path, { method = 'GET', token, body } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    const response = await fetch(origin + path, { headers, method, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  }
  call.close = () => { handler.close?.(); const closed = new Promise((done) => server.close(done)); server.closeAllConnections(); return closed; };
  call.origin = origin;
  closers.push(() => call.close());
  return call;
}

/* ---- the player's position and the passing of time, for paid work (INT-02) ---- */

const { PARCEL_COUNTERS, PARCEL_DESKS } = await import('../../apps/server/game/places.mjs');
/** Puts a player at a place without map travel, as if they had walked there. */
export const standAt = (db, id, place) => db.query(`UPDATE player_worlds SET district = $2, x = $3, z = $4, moved_at = clock_timestamp() WHERE account_id = $1`,
  [id, place.districtId, place.x, place.z]);
export const atCounter = (db, id) => standAt(db, id, PARCEL_COUNTERS[0]);
/** At the desk, a minute after the parcel was collected and after the last payment. */
export async function atDesk(db, id) {
  await standAt(db, id, PARCEL_DESKS[0]);
  await db.query(`UPDATE player_worlds SET travelled_at = travelled_at - interval '1 minute' WHERE account_id = $1`, [id]);
  await db.query(`UPDATE mission_attempts SET updated_at = updated_at - interval '1 minute' WHERE account_id = $1`, [id]);
  await db.query(`UPDATE shared_activity_members SET updated_at = updated_at - interval '1 minute' WHERE account_id = $1`, [id]);
  await db.query(`UPDATE paid_activities SET paid_at = paid_at - interval '1 minute' WHERE account_id = $1`, [id]);
}
/** A game day passes: yesterday's paid work no longer counts. */
export const nextGameDay = (db, id) => db.query(`UPDATE paid_activities SET paid_at = paid_at - interval '48 minutes' WHERE account_id = $1`, [id]);
