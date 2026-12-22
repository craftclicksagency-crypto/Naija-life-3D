/**
 * Rehearsal of roadmap step 1, schema and identity reconciliation (docs/SCHEMA_IDENTITY_RECONCILIATION.md), on disposable
 * PostgreSQL databases. Nothing here touches a real account store.
 *
 *   node --test tools/reconcile/reconcile.test.mjs
 *
 * Engine:
 *  - PGlite (the PostgreSQL engine in WebAssembly) by default: `npm install @electric-sql/pglite` in .local/tools/pglite
 *    (git-ignored), or PGLITE_DIR pointing at another folder with it installed;
 *  - a real PostgreSQL server when PG_TEST_URL names a superuser connection to a disposable cluster: each test makes and
 *    drops its own database. Needs node-postgres (.local/tools/pg or PG_MODULE_DIR) and pg_dump / pg_restore in PG_BIN.
 * Without its engine every test is skipped and says so.
 * The game accounts are made by the game's own account server (apps/server/accounts.mjs) in a temporary SQLite file.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createAccountHandler } from '../../apps/server/accounts.mjs';
import { importAccounts, readSqliteAccounts, ImportError } from './import-sqlite-accounts.mjs';
import { passwordFormat, verifyStoredPassword, needsUpgrade } from './passwords.mjs';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const DB_LANE = join(ROOT, 'recovery/db/apps/server/migrations');
const M013 = join(ROOT, 'tools/reconcile/migrations/013_game_identity.sql');
const PGLITE_DIR = resolve(process.env.PGLITE_DIR ?? join(ROOT, '.local/tools/pglite'));
/** The DB lane server's development starter allowance (server.mjs: STARTER_ALLOWANCE_NAIRA, 25000 outside production). */
const STARTER = 25000;
const START = { starterAllowance: STARTER };

async function load(dir, name) {
  try { return await import(pathToFileURL(createRequire(join(dir, 'package.json')).resolve(name)).href); } catch { return null; }
}
const PG_URL = process.env.PG_TEST_URL;
const PG_BIN = process.env.PG_BIN ?? '';
const PGlite = PG_URL ? null : (await load(PGLITE_DIR, '@electric-sql/pglite'))?.PGlite;
const pg = PG_URL ? (await load(resolve(process.env.PG_MODULE_DIR ?? join(ROOT, '.local/tools/pg')), 'pg'))?.default : null;
/** Which engine this run uses (printed in the test names' report through ENGINE). */
const ENGINE = PG_URL ? 'PostgreSQL server' : 'PGlite';
const skip = PG_URL ? (pg ? false : 'node-postgres not found (see the header of this file)')
  : PGlite ? false : `PGlite not found in ${PGLITE_DIR} (see the header of this file)`;

/** One connection to a fresh, empty database; close() also drops a server database. */
async function newDb() {
  if (!PG_URL) {
    const db = new PGlite();
    return Object.assign(db, { backup: () => db.dumpDataDir('none') });
  }
  const name = 'naija_reconcile_' + randomBytes(5).toString('hex');
  const admin = new pg.Client({ connectionString: PG_URL });
  await admin.connect(); await admin.query(`CREATE DATABASE ${name}`); await admin.end();
  const url = new URL(PG_URL); url.pathname = '/' + name;
  const client = new pg.Client({ connectionString: url.href });
  await client.connect();
  return {
    query: (text, params) => client.query(text, params),
    exec: (text) => client.query(text),
    url: url.href,
    /** pg_dump --format=custom, as recovery/db backup.mjs does; returns the file. */
    async backup() {
      const file = join(mkdtempSync(join(tmpdir(), 'naija-reconcile-dump-')), 'backup.dump');
      await promisify(execFile)(join(PG_BIN, 'pg_dump'), ['--format=custom', '--file', file, url.href]);
      return file;
    },
    async close() {
      await client.end().catch(() => {});
      const c = new pg.Client({ connectionString: PG_URL }); await c.connect();
      await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await c.end();
    },
  };
}

/** A new database holding what `backup` holds (pg_restore --clean --if-exists --no-owner, as recover.mjs does). */
async function restoreDb(backup) {
  if (!PG_URL) return new PGlite({ loadDataDir: backup });
  const db = await newDb();
  await promisify(execFile)(join(PG_BIN, 'pg_restore'), ['--clean', '--if-exists', '--no-owner', '--dbname', db.url, backup]);
  return db;
}

/** The DB lane's migration files (inert .snapshot copies in recovery/db), in order, then 013. */
function chain({ with013 = true } = {}) {
  const files = readdirSync(DB_LANE).filter((f) => f.endsWith('.sql.snapshot')).sort()
    .map((f) => ({ version: f.replace(/\.sql\.snapshot$/, ''), sql: readFileSync(join(DB_LANE, f), 'utf8') }));
  if (with013) files.push({ version: '013_game_identity', sql: readFileSync(M013, 'utf8') });
  return files;
}

/** Applies pending migrations as the DB lane's db.mjs migrate() does: one transaction, its advisory lock, schema_migrations. */
async function migrate(db, files) {
  await db.query('BEGIN');
  try {
    await db.query('SELECT pg_advisory_xact_lock(42875102)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const applied = new Set((await db.query('SELECT version FROM schema_migrations')).rows.map((r) => r.version));
    for (const f of files) {
      if (applied.has(f.version)) continue;
      await db.exec(f.sql);
      await db.query('INSERT INTO schema_migrations(version) VALUES($1)', [f.version]);
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

/** Game accounts made by the game's account server, as players make them (signup, then a save). */
const PLAYERS = [
  { username: 'Ada_Hustle', password: 'correct horse battery 1', fullName: 'Ada Test', age: 24, location: 'Wuse', state: 'Federal Capital Territory',
    save: { location: 'wuse-2', player: { x: 812.5, y: 0, z: -402.25, yaw: 1.2 }, appearance: { gender: 'female', outfit: 'ankara' }, economy: { wallet: 48000, transactions: [] } } },
  { username: 'bayo_test', password: 'another long secret 2', fullName: 'Bayo Test', age: 31, location: 'Garki', state: 'Federal Capital Territory' },
  { username: 'Chidi99', password: 'third long password 33', fullName: 'Chidi Test', age: 15, location: 'Kano', state: 'Kano',
    save: { location: 'abuja-estate', player: { x: 3, y: 0, z: -12, yaw: 0 }, economy: { wallet: 900 } } },
];

async function makeGameSqlite(players) {
  const file = join(mkdtempSync(join(tmpdir(), 'naija-reconcile-')), 'accounts.sqlite');
  const handler = createAccountHandler({ dbPath: file });
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/api/accounts/`;
  const saves = {};
  try {
    for (const p of players) {
      const signup = await fetch(base + 'signup', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: p.username, password: p.password, fullName: p.fullName, age: p.age, location: p.location, state: p.state }) });
      assert.equal(signup.status, 201, `signup ${p.username}`);
      const { token, account } = await signup.json();
      if (p.save) {
        const save = { version: 1, savedAt: Date.now(), displayName: p.fullName, vehicles: {}, ...p.save };
        const put = await fetch(base + 'save', { method: 'PUT', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(save) });
        assert.equal(put.status, 200, `save ${p.username}`);
        saves[account.id] = save;
      }
    }
  } finally {
    server.close();
  }
  return { file, saves };
}

/** An account made the DB lane's way (recovery/db server.mjs register + db.mjs persist), with its starter allowance. */
async function seedDbLaneAccount(db, { id = 'acc_seed', email = 'seed@test.invalid', password = 'db lane password 1', username = null } = {}) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await promisify(scrypt)(password, salt, 32)).toString('hex');
  await db.query('BEGIN');
  await db.query(`INSERT INTO game_state(id, state) VALUES (1, '{"accounts":{},"events":[],"securityEvents":[],"economyAlerts":[]}') ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet${username ? ', username' : ''})
    VALUES ($1, $2, 'Seed Player', $3, 25000${username ? ', $4' : ''})`, username ? [id, email, `${salt}:${hash}`, username] : [id, email, `${salt}:${hash}`]);
  await db.query(`INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, created_at)
    VALUES ('tx_seed_' || $1, $1, 25000, 'credit', 'Starter allowance', now())`, [id]);
  await db.query(`INSERT INTO player_profiles(account_id, appearance) VALUES ($1, '{"pillar":"celebrity"}')`, [id]);
  await db.query(`INSERT INTO player_worlds(account_id, district, x, z, home) VALUES ($1, 'abuja-estate', -7.606047, -3.47727, '{"homeId":"starter_home_01"}')`, [id]);
  await db.query(`UPDATE game_state SET state = jsonb_set(state, ARRAY['accounts', $1::text], $2::jsonb) WHERE id = 1`,
    [id, { id, wardrobe: { selected: 'm_starter_casual' }, restaurantOrder: null }]);
  await db.query('COMMIT');
  return { id, password, stored: `${salt}:${hash}` };
}

/** Everything the import may touch, to prove "unchanged" exactly. */
async function snapshot(db) {
  const q = async (sql) => (await db.query(sql)).rows;
  return {
    accounts: await q('SELECT id, email, username, full_name, age, location, state, wallet::text, password_hash FROM accounts ORDER BY id'),
    profiles: await q('SELECT account_id, appearance FROM player_profiles ORDER BY account_id'),
    worlds: await q('SELECT account_id, district, x, z, yaw FROM player_worlds ORDER BY account_id'),
    saves: await q('SELECT account_id, source_digest FROM legacy_game_saves ORDER BY account_id'),
    tx: await q('SELECT account_id, id, amount::text FROM wallet_transactions ORDER BY account_id, id'),
    audit: await q("SELECT count(*)::int n FROM audit_events WHERE event_type = 'legacy_account_imported'"),
    state: (await q('SELECT state FROM game_state WHERE id = 1'))[0]?.state ?? null,
  };
}

/** The DB lane server's own consistency rule (db.mjs transaction): every account in game_state has all three rows. */
async function serverWouldLoad(db) {
  const { rows: [{ state }] } = await db.query('SELECT state FROM game_state WHERE id = 1');
  const joined = await db.query(`SELECT a.id FROM accounts a JOIN player_profiles p ON p.account_id = a.id
    JOIN player_worlds w ON w.account_id = a.id ORDER BY a.id`);
  return joined.rows.length === Object.keys(state.accounts).length
    && joined.rows.every((r) => state.accounts[r.id]?.wardrobe && typeof state.accounts[r.id].wardrobe === 'object');
}

async function ledgerBalances(db) {
  const { rows } = await db.query(`SELECT a.id, a.wallet::bigint = coalesce(sum(t.amount), 0) AS ok
    FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.ok);
}

test('empty database: 001-012 then 013 apply in one migration run; both kinds of account can exist', { skip }, async () => {
  const db = await newDb();
  await migrate(db, chain());
  const versions = (await db.query('SELECT version FROM schema_migrations ORDER BY version')).rows.map((r) => r.version);
  assert.equal(versions.length, 13);
  assert.equal(versions.at(-1), '013_game_identity');
  // the DB lane's own test fixtures still work unchanged (email account, any password text)
  await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet) VALUES ('acc_x', 'x@test.invalid', 'X', 'test', 0)`);
  // a username-only account
  await db.query(`INSERT INTO accounts(id, display_name, password_hash, username, age) VALUES ('u1', 'Ada', 'x', 'Ada_1', 20)`);
  // no way to sign in: refused
  await assert.rejects(db.query(`INSERT INTO accounts(id, display_name, password_hash) VALUES ('u2', 'Nobody', 'x')`), /accounts_sign_in_identity/);
  // usernames are unique without regard to case, as in the game (username_key)
  await assert.rejects(db.query(`INSERT INTO accounts(id, display_name, password_hash, username) VALUES ('u3', 'Ada', 'x', 'ada_1')`), /accounts_username_unique/);
  await assert.rejects(db.query(`INSERT INTO accounts(id, display_name, password_hash, username) VALUES ('u4', 'Bad', 'x', 'no spaces allowed')`), /accounts_username_format/);
  await assert.rejects(db.query(`INSERT INTO accounts(id, display_name, password_hash, username, age) VALUES ('u5', 'Old', 'x', 'Old_1', 130)`), /accounts_age_range/);
  await db.close();
});

test('populated database: game accounts are imported whole, beside an existing DB lane account, with the standard starter allowance', { skip }, async () => {
  const { file, saves } = await makeGameSqlite(PLAYERS);
  const rows = await readSqliteAccounts(file);
  assert.equal(rows.length, 3);
  const db = await newDb();
  await migrate(db, chain());
  const seed = await seedDbLaneAccount(db);
  const before = await snapshot(db);

  const result = await importAccounts(db, rows, START);
  assert.deepEqual(result, { total: 3, withSave: 2, imported: 3, unchanged: 0, dryRun: false });
  assert.ok(await serverWouldLoad(db), 'the DB lane server would load every account (no "Account set mismatch")');
  assert.ok(await ledgerBalances(db), 'every wallet equals its ledger');

  const after = await snapshot(db);
  // the existing account is untouched
  assert.deepEqual(after.accounts.find((a) => a.id === seed.id), before.accounts.find((a) => a.id === seed.id));
  assert.deepEqual(after.tx.filter((t) => t.account_id === seed.id), before.tx, 'the existing ledger is untouched');

  for (const row of rows) {
    const p = PLAYERS.find((x) => x.username === row.username);
    const a = after.accounts.find((x) => x.id === row.id);
    assert.equal(a.email, null);
    assert.equal(a.username, p.username);
    assert.deepEqual([a.full_name, a.age, a.location, a.state], [p.fullName, p.age, p.location, p.state]);
    // owner decision (22 Dec 2026): the server's standard start, whatever the save claims (Ada's save claims 48000)
    assert.equal(a.wallet, String(STARTER), 'the standard starter allowance, not the saved wallet');
    const credits = (await db.query('SELECT amount::text, transaction_type, description, attempt_id FROM wallet_transactions WHERE account_id = $1', [row.id])).rows;
    assert.deepEqual(credits, [{ amount: String(STARTER), transaction_type: 'credit', description: 'Starter allowance', attempt_id: null }]);
    assert.equal(passwordFormat(a.password_hash), 'game');
    assert.equal(await verifyStoredPassword(p.password, a.password_hash), true, `${p.username} signs in with their password`);
    assert.equal(await verifyStoredPassword(p.password + 'x', a.password_hash), false);
    assert.ok(needsUpgrade(a.password_hash));
    const legacy = (await db.query('SELECT save, saved_at FROM legacy_game_saves WHERE account_id = $1', [row.id])).rows[0];
    assert.deepEqual(legacy.save, saves[row.id] ?? null, 'the save is kept exactly');
    const world = after.worlds.find((w) => w.account_id === row.id);
    if (p.save) assert.deepEqual([world.district, world.x, world.z, world.yaw], [p.save.location, p.save.player.x, p.save.player.z, p.save.player.yaw]);
    else assert.equal(world.district, 'abuja-estate');
    const appearance = after.profiles.find((x) => x.account_id === row.id).appearance;
    assert.deepEqual(appearance, p.save?.appearance ?? {});
  }
  // the DB lane account still signs in with its own format
  assert.equal(await verifyStoredPassword(seed.password, seed.stored), true);
  assert.equal(passwordFormat(seed.stored), 'db-lane');
  // no sessions are carried over: players sign in again
  assert.equal((await db.query('SELECT count(*)::int n FROM sessions')).rows[0].n, 0);
  assert.equal(after.audit[0].n, 3);
  await db.close();
});

test('running the import again changes nothing; a changed row stops it and nothing is written', { skip }, async () => {
  const { file } = await makeGameSqlite(PLAYERS.slice(0, 2));
  const rows = await readSqliteAccounts(file);
  const db = await newDb();
  await migrate(db, chain());
  await importAccounts(db, rows, START);
  const first = await snapshot(db);
  assert.deepEqual(await importAccounts(db, rows, START), { total: 2, withSave: 1, imported: 0, unchanged: 2, dryRun: false });
  assert.deepEqual(await snapshot(db), first);

  const changed = rows.map((r, i) => (i === 0 ? { ...r, full_name: 'Someone Else' } : r));
  await assert.rejects(importAccounts(db, changed, START), (e) => e instanceof ImportError && /account 1: changed since it was imported/.test(e.message));
  assert.deepEqual(await snapshot(db), first);
  await db.close();
});

test('all or nothing: a username already in the database stops the whole batch, before or after other accounts', { skip }, async () => {
  const { file } = await makeGameSqlite(PLAYERS);
  const rows = await readSqliteAccounts(file);
  const db = await newDb();
  await migrate(db, chain());
  // a DB lane account that has since chosen the third player's username (in another case)
  await seedDbLaneAccount(db, { username: 'chidi99' });
  const before = await snapshot(db);
  await assert.rejects(importAccounts(db, rows, START), (e) => e instanceof ImportError && /account 3: its username is already taken/.test(e.message));
  assert.deepEqual(await snapshot(db), before, 'the first two accounts were not kept either');
  await db.close();
});

test('a bad row stops the import before anything is written, and the message carries no personal data', { skip }, async () => {
  const { file } = await makeGameSqlite(PLAYERS.slice(0, 2));
  const rows = await readSqliteAccounts(file);
  const db = await newDb();
  await migrate(db, chain());
  const before = await snapshot(db);
  const broken = [rows[0], { ...rows[1], save_json: '{"version":2}' }];
  await assert.rejects(importAccounts(db, broken, START), (e) => {
    assert.match(e.message, /^account 2: save is not a version 1 save$/);
    for (const p of PLAYERS) for (const v of [p.username, p.fullName, p.location]) assert.ok(!e.message.includes(v));
    return true;
  });
  assert.deepEqual(await snapshot(db), before);
  // without 013 the importer refuses to run at all
  const old = await newDb();
  await migrate(old, chain({ with013: false }));
  await assert.rejects(importAccounts(old, rows, START), /013_game_identity is not applied/);
  await db.close();
  await old.close();
});

test('rollback rehearsal: a failing 013 leaves 001-012 exactly as they were; a backup taken before restores the whole store', { skip }, async () => {
  const db = await newDb();
  await migrate(db, chain({ with013: false }));
  await seedDbLaneAccount(db);
  const columns = async (d) => (await d.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'accounts' ORDER BY 1`)).rows.map((r) => r.column_name);
  const cols012 = await columns(db);
  // 013 with a statement that fails at the end: the migration run rolls back as one unit
  const failing = [{ version: '013_game_identity', sql: readFileSync(M013, 'utf8') + '\nSELECT 1/0;' }];
  await assert.rejects(migrate(db, failing), /division by zero/);
  assert.deepEqual(await columns(db), cols012);
  assert.equal((await db.query(`SELECT count(*)::int n FROM schema_migrations WHERE version = '013_game_identity'`)).rows[0].n, 0);
  assert.equal((await db.query(`SELECT count(*)::int n FROM pg_tables WHERE tablename = 'legacy_game_saves'`)).rows[0].n, 0);

  // forward-only: there is no "down" migration. The way back is the backup taken before cutover.
  const backup = await db.backup();
  const { file } = await makeGameSqlite(PLAYERS.slice(0, 1));
  await migrate(db, chain());
  await importAccounts(db, await readSqliteAccounts(file), START);
  assert.equal((await db.query('SELECT count(*)::int n FROM accounts')).rows[0].n, 2);
  const restored = await restoreDb(backup);
  assert.deepEqual(await columns(restored), cols012);
  assert.equal((await restored.query('SELECT count(*)::int n FROM accounts')).rows[0].n, 1);
  assert.equal((await restored.query('SELECT count(*)::int n FROM schema_migrations')).rows[0].n, 12);
  await db.close();
  await restored.close();
});

test('the starter allowance must be given, as the server requires; an allowance of 0 writes no ledger entry', { skip }, async () => {
  const { file } = await makeGameSqlite(PLAYERS.slice(0, 1));
  const rows = await readSqliteAccounts(file);
  const db = await newDb();
  await migrate(db, chain());
  const before = await snapshot(db);
  for (const bad of [{}, { starterAllowance: -1 }, { starterAllowance: 1.5 }, { starterAllowance: '25000' }]) {
    await assert.rejects(importAccounts(db, rows, bad), (e) => e instanceof ImportError && /starter allowance/.test(e.message));
  }
  assert.deepEqual(await snapshot(db), before);
  await importAccounts(db, rows, { starterAllowance: 0 });
  const { rows: [a] } = await db.query('SELECT wallet::text FROM accounts WHERE id = $1', [rows[0].id]);
  assert.equal(a.wallet, '0');
  assert.equal((await db.query('SELECT count(*)::int n FROM wallet_transactions')).rows[0].n, 0);
  assert.ok(await ledgerBalances(db));
  await db.close();
});

test('the DB lane migration files this rehearsal uses are present', () => {
  assert.ok(existsSync(DB_LANE));
  assert.equal(chain({ with013: false }).length, 12);
});

test(`M0 (${ENGINE}): the migration rehearsed twice, then restored; every account, character, world and ledger entry keeps its identity`, { skip }, async () => {
  const { file, saves } = await makeGameSqlite(PLAYERS);
  const rows = await readSqliteAccounts(file);
  const versions = async (d) => (await d.query('SELECT version FROM schema_migrations ORDER BY 1')).rows.map((r) => r.version);
  const legacy = async (d) => (await d.query('SELECT account_id, save FROM legacy_game_saves ORDER BY 1')).rows;
  const rehearse = async () => {
    const db = await newDb();
    await migrate(db, chain());
    await importAccounts(db, rows, START);
    return db;
  };
  const one = await rehearse();
  const two = await rehearse();
  let restored;
  try {
    const first = await snapshot(one);
    // the same SQLite file on two fresh databases: the same accounts, ids, passwords, characters, worlds, ledger, game_state
    assert.deepEqual(await snapshot(two), first, 'two rehearsals give the same result');
    assert.deepEqual(first.accounts.map((a) => a.id), rows.map((r) => r.id).sort(), 'every account keeps its SQLite id');
    // both steps again on the same database: nothing changes
    await migrate(one, chain());
    assert.deepEqual(await importAccounts(one, rows, START), { total: 3, withSave: 2, imported: 0, unchanged: 3, dryRun: false });
    assert.deepEqual(await snapshot(one), first, 'a second run on the same database changes nothing');
    // a backup restored into a new database holds exactly the same
    restored = await restoreDb(await one.backup());
    assert.deepEqual(await snapshot(restored), first, 'the restore keeps every identity');
    assert.deepEqual(await versions(restored), await versions(one));
    assert.deepEqual(await legacy(restored), await legacy(one));
    for (const [id, save] of Object.entries(saves)) {
      assert.deepEqual((await legacy(restored)).find((r) => r.account_id === id).save, save, 'each save survives byte for byte');
    }
    assert.ok(await serverWouldLoad(restored), 'the restored database loads in the DB lane server');
    assert.ok(await ledgerBalances(restored), 'every restored wallet equals its ledger');
    for (const p of PLAYERS) {
      const { rows: [a] } = await restored.query('SELECT password_hash FROM accounts WHERE username = $1', [p.username]);
      assert.equal(await verifyStoredPassword(p.password, a.password_hash), true, 'passwords still verify after the restore');
    }
  } finally {
    await one.close(); await two.close(); await restored?.close();
  }
});
