/**
 * Roadmap step 2, auth and persistence cutover (docs/AUTH_PERSISTENCE_CUTOVER.md): the game's account API on the DB lane's
 * PostgreSQL schema (apps/server/accountsPostgres.mjs), on disposable databases only. Nothing here touches a real account store.
 *
 *   node --test tools/reconcile/auth-cutover.test.mjs
 *
 * Two engines:
 *  - PGlite (PostgreSQL in WebAssembly, one connection), from .local/tools/pglite or PGLITE_DIR, as in reconcile.test.mjs;
 *  - a real PostgreSQL server when PG_TEST_URL names a superuser connection to a disposable cluster (each test makes and
 *    drops its own database), with node-postgres from .local/tools/pg or PG_MODULE_DIR and pg_dump / pg_restore from
 *    PG_BIN. Only these show several connections at once, two server processes sharing one limit, and pg_dump backups.
 * A missing engine skips its tests and says why.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createAccountHandler } from '../../apps/server/accounts.mjs';
import { createPostgresAccountHandler, pgDatabase, AUTH_LIMIT } from '../../apps/server/accountsPostgres.mjs';
import { importAccounts, readSqliteAccounts } from './import-sqlite-accounts.mjs';
import { passwordFormat } from './passwords.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DB_LANE = join(ROOT, 'recovery/db/apps/server/migrations');
const OURS = join(ROOT, 'tools/reconcile/migrations');
const STARTER = 25000;
const run = promisify(execFile);

async function load(dir, name) {
  try {
    const entry = createRequire(join(dir, 'package.json')).resolve(name);
    return await import(pathToFileURL(entry).href);
  } catch { return null; }
}
const PGlite = (await load(resolve(process.env.PGLITE_DIR ?? join(ROOT, '.local/tools/pglite')), '@electric-sql/pglite'))?.PGlite;
const pg = (await load(resolve(process.env.PG_MODULE_DIR ?? join(ROOT, '.local/tools/pg')), 'pg'))?.default;
const PG_URL = process.env.PG_TEST_URL;
const PG_BIN = process.env.PG_BIN ?? '';
const skipLite = PGlite ? false : 'PGlite not found (see the header of this file)';
const skipReal = !PG_URL ? 'PG_TEST_URL is not set (no disposable PostgreSQL server given)' : !pg ? 'node-postgres not found' : false;

/** The DB lane chain (inert .snapshot copies), then 013 to 017; `upTo` stops after that version. */
function chain(upTo = '017_social_business') {
  const lane = readdirSync(DB_LANE).filter((f) => f.endsWith('.sql.snapshot')).sort()
    .map((f) => ({ version: f.replace(/\.sql\.snapshot$/, ''), sql: readFileSync(join(DB_LANE, f), 'utf8') }));
  const ours = readdirSync(OURS).filter((f) => f.endsWith('.sql')).sort()
    .map((f) => ({ version: f.replace(/\.sql$/, ''), sql: readFileSync(join(OURS, f), 'utf8') }));
  const all = [...lane, ...ours];
  return all.slice(0, all.findIndex((m) => m.version === upTo) + 1);
}

/** As the DB lane's db.mjs migrate(): one transaction, its advisory lock, schema_migrations. */
async function migrate(db, files) {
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

/** Every PGlite opened here, closed when the tests end (an open one keeps the process alive). */
const opened = [];
const lite = (options) => { const db = new PGlite(options); opened.push(db); return db; };
after(() => Promise.all(opened.map((db) => db.close().catch(() => {}))));

async function liteDb(upTo) {
  const db = lite();
  await migrate(db, chain(upTo));
  return db;
}

/** A fresh database on the real server; returns the db adapter, its URL and a drop(). */
async function realDb(upTo) {
  const name = 'naija_cutover_' + Math.random().toString(36).slice(2, 10);
  const admin = new pg.Client({ connectionString: PG_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(PG_URL); url.pathname = '/' + name;
  const pools = [];
  const open = () => { const pool = new pg.Pool({ connectionString: url.href, max: 8 }); pools.push(pool); return pgDatabase(pool); };
  const db = open();
  await migrate(db, chain(upTo));
  return {
    db, url: url.href, name, open,
    async drop() {
      await Promise.all(pools.map((p) => p.end().catch(() => {})));
      const c = new pg.Client({ connectionString: PG_URL }); await c.connect();
      await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await c.end();
    },
  };
}

/** The account API over HTTP, as the game calls it. */
async function serve(handler) {
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function call(path, { method = 'GET', token, body, requestOrigin } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    if (requestOrigin) headers.origin = requestOrigin;
    const response = await fetch(origin + '/api/accounts/' + path, { headers, method, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json(), headers: response.headers };
  }
  // close kept-alive connections too, so no later request can reach a server whose test has ended
  call.close = () => { handler.close?.(); const closed = new Promise((done) => server.close(done)); server.closeAllConnections(); return closed; };
  return call;
}

const pgHandler = (db) => createPostgresAccountHandler({ db, allowedOrigins: ['capacitor://localhost'], starterAllowance: STARTER });
const PASSWORD = 'test-only password!';
const details = { fullName: 'Test Citizen', age: 25, location: 'Abuja', state: 'FCT' };
const signup = (call, username) => call('signup', { method: 'POST', body: { username, password: PASSWORD, ...details } });
const signin = (call, username, password = PASSWORD) => call('signin', { method: 'POST', body: { username, password } });
const saveAt = (savedAt, z = 2) => ({ version: 1, location: 'abuja-estate', savedAt, player: { x: 1, y: 0, z, yaw: 0 }, economy: {}, vehicles: {} });

/** tests/account-service.test.mjs, the SQLite store's contract, word for word in its checks, on PostgreSQL. */
async function contract(call) {
  const collision = await Promise.all([signup(call, 'Sulex'), signup(call, 'sulex')]);
  assert.deepEqual(collision.map((r) => r.status).sort(), [201, 409]);
  const { account, token } = collision.find((r) => r.status === 201).data;
  assert.equal(account.username.toLowerCase(), 'sulex');
  assert.equal(account.age, 25);
  assert.ok(!JSON.stringify(account).includes('password'));
  assert.equal((await call('me')).status, 401);
  const other = await signup(call, 'dara');
  assert.equal(other.status, 201);
  const save = { version: 1, location: 'abuja-estate', savedAt: Date.now(),
    player: { x: 1, y: 0, z: 2, yaw: 0 }, economy: {}, vehicles: {},
    appearance: { likeness: { mode: 'photo', status: 'generated', originalPhoto: 'do not store',
      features: { width: 1, jaw: 1, eyes: 1, nose: 1, mouth: 1, chin: 1 } } } };
  assert.equal((await call('save', { method: 'PUT', token, body: save })).status, 200);
  assert.equal((await call('me', { token: other.data.token })).data.save, null);
  const mine = await call('me', { token, requestOrigin: 'capacitor://localhost' });
  assert.equal(mine.headers.get('access-control-allow-origin'), 'capacitor://localhost');
  assert.ok(!('originalPhoto' in mine.data.save.appearance.likeness));
  assert.equal((await call('me', { token, requestOrigin: 'https://unauthorized.example' })).status, 403);
  const update = await call('me', { method: 'PATCH', token, body: { fullName: 'Test Citizen', location: 'Ikeja', state: 'Lagos' } });
  assert.equal(update.data.account.state, 'Lagos');
  assert.equal((await signin(call, 'Sulex', 'wrong password here')).status, 401);
  const again = await signin(call, 'SULEX');
  assert.equal(again.data.account.id, account.id);
  assert.equal(again.data.save.player.z, 2);
  assert.equal((await call('signout', { method: 'POST', token })).status, 200);
  assert.equal((await call('me', { token })).status, 401);
  assert.equal((await call('me', { token: again.data.token })).status, 200);
}

test('the SQLite contract passes unchanged on PostgreSQL (PGlite)', { skip: skipLite }, async () => {
  const call = await serve(pgHandler(await liteDb()));
  try { await contract(call); } finally { await call.close(); }
});

test('a new account is complete for the DB lane server: wallet, credit, profile, world, game_state', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await serve(pgHandler(db));
  try {
    const { data } = await signup(call, 'Ngozi_1');
    const id = data.account.id;
    const { rows: [a] } = await db.query('SELECT email, display_name, wallet, password_hash, username, age FROM accounts WHERE id = $1', [id]);
    assert.equal(a.email, null);
    assert.equal(a.display_name, 'Ngozi_1');
    assert.equal(Number(a.wallet), STARTER);
    assert.equal(passwordFormat(a.password_hash), 'game');
    const { rows: tx } = await db.query('SELECT amount, description FROM wallet_transactions WHERE account_id = $1', [id]);
    assert.deepEqual(tx.map((t) => [Number(t.amount), t.description]), [[STARTER, 'Starter allowance']]);
    for (const table of ['player_profiles', 'player_worlds']) {
      assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE account_id = $1`, [id])).rows.length, 1, table);
    }
    const { rows: [{ state }] } = await db.query('SELECT state FROM game_state WHERE id = 1');
    assert.deepEqual(state.accounts[id], { id, wardrobe: { selected: null }, restaurantOrder: null });
    // the DB lane's own "Account set mismatch" check (db.mjs load): the three tables and game_state name the same accounts
    const sets = await Promise.all(['accounts(id)', 'player_profiles(account_id)', 'player_worlds(account_id)'].map(async (t) => {
      const [table, col] = t.split(/[()]/);
      return (await db.query(`SELECT ${col} AS id FROM ${table} ORDER BY 1`)).rows.map((r) => r.id).join();
    }));
    assert.equal(new Set([...sets, Object.keys(state.accounts).sort().join()]).size, 1);
  } finally { await call.close(); }
});

test('expired sign-ins are refused and cleaned up; sessions last seven days', { skip: skipLite }, async () => {
  const db = await liteDb();
  const handler = pgHandler(db);
  const call = await serve(handler);
  try {
    const { data: { token, account } } = await signup(call, 'expiry_test');
    const { rows: [s] } = await db.query(`SELECT extract(epoch FROM expires_at - created_at) AS seconds FROM sessions WHERE account_id = $1`, [account.id]);
    assert.equal(Math.round(Number(s.seconds)), 7 * 24 * 60 * 60);
    assert.equal((await call('me', { token })).status, 200);
    // a sign-in made eight days ago (the DB lane's session_lifetime check keeps expires_at after created_at)
    await db.query(`UPDATE sessions SET created_at = clock_timestamp() - interval '8 days',
      expires_at = clock_timestamp() - interval '1 day' WHERE account_id = $1`, [account.id]);
    assert.equal((await call('me', { token })).status, 401);
    assert.equal((await call('save', { method: 'PUT', token, body: saveAt(Date.now()) })).status, 401);
    assert.equal((await handler.cleanup()).sessions, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n, 0);
    const back = await signin(call, 'expiry_test');
    assert.equal(back.status, 200);
    assert.equal((await call('me', { token: back.data.token })).status, 200);
  } finally { await call.close(); }
});

test('sign-in limits are kept in the database: they survive a restart and reopen after the window', { skip: skipLite }, async () => {
  const db = await liteDb();
  let call = await serve(pgHandler(db));
  try {
    for (let i = 0; i < AUTH_LIMIT; i++) assert.equal((await signin(call, 'nobody_here')).status, 401, 'attempt ' + (i + 1));
    assert.equal((await signin(call, 'nobody_here')).status, 429);
    await call.close();
    call = await serve(pgHandler(db)); // a restarted server
    assert.equal((await signin(call, 'nobody_here')).status, 429);
    await db.query(`UPDATE rate_limit_buckets SET window_started_at = clock_timestamp() - interval '61 seconds'`);
    assert.equal((await signin(call, 'nobody_here')).status, 401);
  } finally { await call.close(); }
});

test('every request reaches only the signed-in account', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await serve(pgHandler(db));
  try {
    const a = (await signup(call, 'player_a')).data;
    const b = (await signup(call, 'player_b')).data;
    await call('save', { method: 'PUT', token: b.token, body: saveAt(Date.now(), 99) });
    await call('save', { method: 'PUT', token: a.token, body: saveAt(Date.now(), 7) });
    await call('me', { method: 'PATCH', token: a.token, body: { fullName: 'Changed Name', location: 'Kubwa', state: 'FCT' } });
    await call('signout', { method: 'POST', token: a.token });
    const bMe = await call('me', { token: b.token });
    assert.equal(bMe.status, 200, "A's sign-out leaves B signed in");
    assert.equal(bMe.data.save.player.z, 99, "A's save never lands on B");
    assert.equal(bMe.data.account.fullName, 'Test Citizen', "A's details never land on B");
    // a deleted account can neither use its token nor sign in again
    await db.query('UPDATE accounts SET deleted_at = clock_timestamp() WHERE id = $1', [b.account.id]);
    assert.equal((await call('me', { token: b.token })).status, 401);
    assert.equal((await signin(call, 'player_b')).status, 401);
  } finally { await call.close(); }
});

test('an older save is refused with a recoverable conflict (I-01) and never replaces a newer one; a retry is accepted', { skip: skipLite }, async () => {
  const call = await serve(pgHandler(await liteDb()));
  try {
    const { token } = (await signup(call, 'late_save')).data;
    const now = Date.now();
    assert.equal((await call('save', { method: 'PUT', token, body: saveAt(now, 5) })).status, 200);
    const late = await call('save', { method: 'PUT', token, body: saveAt(now - 60_000, 1) });
    assert.equal(late.status, 409, 'not {ok:true}');
    assert.deepEqual(late.data, { code: 'stale_save', message: 'A newer save of this game is already on the server.', serverSavedAt: now });
    assert.equal((await call('me', { token })).data.save.player.z, 5, 'the newer save is what Continue gets');
    assert.equal((await call('save', { method: 'PUT', token, body: saveAt(now, 5) })).status, 200, 'the same save again is a retry');
  } finally { await call.close(); }
});

test('an account moved from SQLite signs in with its old password and keeps its save until it saves again', { skip: skipLite }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'naija-cutover-'));
  const file = join(dir, 'accounts.sqlite');
  const sqlite = await serve(createAccountHandler({ dbPath: file }));
  const old = (await signup(sqlite, 'moved_player')).data;
  await sqlite('save', { method: 'PUT', token: old.token, body: saveAt(Date.now() - 1000, 42) });
  await sqlite.close();

  const db = await liteDb();
  await importAccounts(db, await readSqliteAccounts(file), { starterAllowance: STARTER });
  const call = await serve(pgHandler(db));
  try {
    assert.equal((await call('me', { token: old.token })).status, 401, 'SQLite sign-ins do not carry over; players sign in once');
    const back = await signin(call, 'Moved_Player');
    assert.equal(back.status, 200);
    assert.equal(back.data.account.id, old.account.id);
    assert.equal(back.data.save.player.z, 42, 'the imported save is served');
    const imported = back.data.save.savedAt;
    const olderDevice = await call('save', { method: 'PUT', token: back.data.token, body: saveAt(imported - 1, 7) });
    assert.equal(olderDevice.status, 409, 'an old device cannot overwrite the imported save');
    assert.equal(olderDevice.data.serverSavedAt, imported);
    assert.equal((await call('me', { token: back.data.token })).data.save.player.z, 42);
    await call('save', { method: 'PUT', token: back.data.token, body: saveAt(Date.now(), 43) });
    assert.equal((await call('me', { token: back.data.token })).data.save.player.z, 43);
    assert.equal((await signup(call, 'MOVED_PLAYER')).status, 409, 'its name stays taken');
  } finally { await call.close(); }
});

test('a server on a database without 014 refuses requests instead of half-working', { skip: skipLite }, async () => {
  const call = await serve(pgHandler(await liteDb('013_game_identity')));
  const quiet = console.error; console.error = () => {};
  try {
    const result = await signup(call, 'too_early');
    assert.equal(result.status, 500);
    assert.equal(result.data.message, 'The account service could not complete the request.');
  } finally { console.error = quiet; await call.close(); }
});

test('backup and restore (PGlite data directory): a restored database signs players in with their saves', { skip: skipLite }, async () => {
  const db = await liteDb();
  let call = await serve(pgHandler(db));
  const { token } = (await signup(call, 'backed_up')).data;
  await call('save', { method: 'PUT', token, body: saveAt(Date.now(), 11) });
  await call.close();
  const backup = await db.dumpDataDir('gzip');
  const later = await serve(pgHandler(db));
  await signup(later, 'after_backup'); // changes after the backup are not in it
  await later.close();
  const restored = lite({ loadDataDir: backup });
  call = await serve(pgHandler(restored));
  try {
    const back = await signin(call, 'backed_up');
    assert.equal(back.status, 200);
    assert.equal(back.data.save.player.z, 11);
    assert.equal((await signin(call, 'after_backup')).status, 401);
  } finally { await call.close(); }
});

/* ---- real PostgreSQL ---- */

test('real PostgreSQL: the contract, with sign-ups racing on separate connections', { skip: skipReal }, async () => {
  const real = await realDb();
  const call = await serve(pgHandler(real.db));
  try {
    await contract(call);
    const race = await Promise.all(Array.from({ length: 8 }, (_, i) => signup(call, i % 2 ? 'Race_Name' : 'race_name')));
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409, 409, 409]);
    const many = await Promise.all(Array.from({ length: 6 }, (_, i) => signup(call, 'parallel_' + i)));
    assert.ok(many.every((r) => r.status === 201));
    const { rows: [{ state }] } = await real.db.query('SELECT state FROM game_state WHERE id = 1');
    const ids = (await real.db.query('SELECT id FROM accounts ORDER BY id')).rows.map((r) => r.id);
    assert.deepEqual(Object.keys(state.accounts).sort(), ids, 'no sign-up lost its game_state entry under concurrency');
  } finally { await call.close(); await real.drop(); }
});

test('real PostgreSQL: two server processes share one sign-in limit', { skip: skipReal }, async () => {
  const real = await realDb();
  const one = await serve(pgHandler(real.open()));
  const two = await serve(pgHandler(real.open()));
  try {
    const half = Math.ceil(AUTH_LIMIT / 2);
    const results = await Promise.all([
      ...Array.from({ length: half }, () => signin(one, 'nobody_here')),
      ...Array.from({ length: AUTH_LIMIT - half }, () => signin(two, 'nobody_here')),
    ]);
    // six at once per process is the in-flight cap; anything over it is also a 429, so count only what reached the limit
    assert.ok(results.every((r) => r.status === 401 || r.status === 429));
    const { rows: [{ request_count: used }] } = await real.db.query(`SELECT request_count FROM rate_limit_buckets WHERE bucket_key LIKE 'account-auth:%'`);
    for (let i = Number(used); i < AUTH_LIMIT; i++) await signin(i % 2 ? one : two, 'nobody_here');
    assert.equal((await signin(one, 'nobody_here')).status, 429);
    assert.equal((await signin(two, 'nobody_here')).status, 429);
  } finally { await one.close(); await two.close(); await real.drop(); }
});

test('real PostgreSQL: pg_dump backup and pg_restore, as recovery/db backup.mjs and recover.mjs do', { skip: skipReal }, async () => {
  const real = await realDb();
  const target = await realDb('001_initial'); // restored over with --clean
  let call = await serve(pgHandler(real.db));
  try {
    const { token } = (await signup(call, 'dumped')).data;
    await call('save', { method: 'PUT', token, body: saveAt(Date.now(), 21) });
    await call.close();
    const file = join(mkdtempSync(join(tmpdir(), 'naija-dump-')), 'backup.dump');
    await run(join(PG_BIN, 'pg_dump'), ['--format=custom', '--file', file, real.url]);
    await run(join(PG_BIN, 'pg_restore'), ['--clean', '--if-exists', '--no-owner', '--dbname', target.url, file]);
    call = await serve(pgHandler(target.db));
    const back = await signin(call, 'dumped');
    assert.equal(back.status, 200);
    assert.equal(back.data.save.player.z, 21);
    assert.equal((await target.db.query(`SELECT count(*)::int AS n FROM schema_migrations`)).rows[0].n, chain().length);
  } finally { await call.close(); await real.drop(); await target.drop(); }
});
