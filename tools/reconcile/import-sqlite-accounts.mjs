/**
 * Imports the game's SQLite accounts (apps/server/accounts.mjs, .local/accounts.sqlite) into the DB lane's PostgreSQL
 * schema (recovery/db migrations 001-012, then tools/reconcile/migrations/013_game_identity.sql).
 * Design: docs/SCHEMA_IDENTITY_RECONCILIATION.md.
 *
 * Rules:
 *  - One transaction under the DB lane's migration lock (42875102): it imports every account or none.
 *  - Each account becomes the four records the DB lane's server needs together (db.mjs transaction(): "Account set
 *    mismatch" otherwise): accounts, player_profiles, player_worlds and its entry in game_state.state.accounts.
 *  - Money (owner decision, 22 Dec 2026): every imported account starts with the server's standard starter allowance, as a
 *    new DB lane account does (server.mjs register: STARTER_ALLOWANCE_NAIRA, one "Starter allowance" credit). The wallet a
 *    save claims is not used; the save stays verbatim in legacy_game_saves.
 *  - Sessions are not imported: players sign in again.
 *  - Running it again changes nothing when the SQLite rows are the same; a changed or conflicting row stops the whole run.
 *  - Messages name accounts by their position in the file only, never by name, username or contents.
 *
 * Use:
 *   node tools/reconcile/import-sqlite-accounts.mjs --sqlite <file> --dry-run
 *   DATABASE_URL=... STARTER_ALLOWANCE_NAIRA=... node tools/reconcile/import-sqlite-accounts.mjs --sqlite <file> --apply --writers-stopped
 * --apply needs the `pg` package, a database with 013 applied, every old writer (the SQLite server) stopped, and the starter
 * allowance the server itself uses (STARTER_ALLOWANCE_NAIRA, or --starter-allowance); like the server, it has no default.
 */
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { encodeGamePassword } from './passwords.mjs';

export const MIGRATION_LOCK = 42875102;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISTRICTS = new Set(['abuja-estate', 'wuse-2']);
/** Where the DB lane's server puts a new account (recovery/db server.mjs register), used when a save has no position. */
const DB_LANE_START = { district: 'abuja-estate', x: -7.606047, z: -3.47727, yaw: 0 };
/** game_state as the DB lane keeps it after 006-008 (server.mjs defaultState without the moved-out keys). */
const EMPTY_GAME_STATE = { accounts: {}, events: [], securityEvents: [], economyAlerts: [] };

export class ImportError extends Error {}

/** The account rows of a game SQLite file, read-only. */
export async function readSqliteAccounts(file) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(`SELECT id, username, username_key, password_salt, password_hash, full_name, age, location, state,
      save_json, saved_at FROM accounts ORDER BY rowid`).all();
  } finally {
    db.close();
  }
}

/** Identifies one SQLite row's content, so a repeated import can tell "already imported" from "changed since". */
export function sourceDigest(row) {
  const parts = [row.id, row.username, row.username_key, Buffer.from(row.password_salt).toString('hex'),
    Buffer.from(row.password_hash).toString('hex'), row.full_name, row.age, row.location, row.state, row.save_json ?? null,
    Number(row.saved_at)];
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

const fail = (index, reason) => { throw new ImportError(`account ${index + 1}: ${reason}`); };

/** Checks one SQLite row and turns it into the records to write. Throws ImportError without personal data. */
export function prepareAccount(row, index) {
  if (typeof row.id !== 'string' || !UUID.test(row.id)) fail(index, 'id is not a UUID');
  if (typeof row.username !== 'string' || !/^[A-Za-z0-9_]{3,24}$/.test(row.username)) fail(index, 'username format');
  if (row.username_key !== row.username.toLowerCase()) fail(index, 'username key does not match the username');
  if (!Number.isInteger(Number(row.age)) || row.age < 1 || row.age > 120) fail(index, 'age out of range');
  for (const [key, min, max] of [['full_name', 2, 100], ['location', 1, 80], ['state', 1, 80]]) {
    if (typeof row[key] !== 'string' || [...row[key]].length < min || [...row[key]].length > max) fail(index, `${key} length`);
  }
  let password;
  try { password = encodeGamePassword(row.password_salt, row.password_hash); } catch { fail(index, 'password record format'); }

  let save = null, savedAt = null;
  if (row.save_json != null) {
    try { save = JSON.parse(row.save_json); } catch { fail(index, 'save is not JSON'); }
    if (!save || typeof save !== 'object' || Array.isArray(save) || save.version !== 1) fail(index, 'save is not a version 1 save');
    if (!Number.isSafeInteger(Number(row.saved_at)) || Number(row.saved_at) < 0) fail(index, 'save time');
    savedAt = new Date(Number(row.saved_at));
  }
  const p = save?.player;
  const world = save && DISTRICTS.has(save.location) && p && [p.x, p.z, p.yaw].every(Number.isFinite)
    ? { district: save.location, x: p.x, z: p.z, yaw: p.yaw } : DB_LANE_START;
  const appearance = save?.appearance && typeof save.appearance === 'object' && !Array.isArray(save.appearance) ? save.appearance : {};
  return {
    id: row.id, username: row.username, fullName: row.full_name, age: Number(row.age), location: row.location,
    state: row.state, password, save, savedAt, world, appearance, digest: sourceDigest(row),
  };
}

/**
 * Imports `rows` (from readSqliteAccounts) into `db`, any client with query(text, params) → { rows } on one connection
 * (pg.Client, PGlite). Returns counts. On any problem it rolls back and throws: the database is left as it was.
 */
export async function importAccounts(db, rows, { dryRun = false, starterAllowance } = {}) {
  if (!dryRun && (!Number.isSafeInteger(starterAllowance) || starterAllowance < 0)) {
    throw new ImportError('the starter allowance must be given in whole naira (the server\'s STARTER_ALLOWANCE_NAIRA)');
  }
  const accounts = rows.map(prepareAccount);
  const keys = new Set();
  accounts.forEach((a, i) => {
    const key = a.username.toLowerCase();
    if (keys.has(key)) fail(i, 'username repeats an earlier row');
    keys.add(key);
  });
  if (dryRun) {
    return { total: accounts.length, withSave: accounts.filter((a) => a.save).length, imported: 0, unchanged: 0, dryRun: true };
  }

  await db.query('BEGIN');
  try {
    await db.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    const applied = await db.query("SELECT 1 FROM schema_migrations WHERE version = '013_game_identity'");
    if (!applied.rows.length) throw new ImportError('migration 013_game_identity is not applied');
    await db.query('INSERT INTO game_state(id, state) VALUES (1, $1) ON CONFLICT (id) DO NOTHING', [EMPTY_GAME_STATE]);
    const { rows: [{ state }] } = await db.query('SELECT state FROM game_state WHERE id = 1 FOR UPDATE');
    let imported = 0, unchanged = 0;
    for (const [i, a] of accounts.entries()) {
      const previous = (await db.query('SELECT source_digest FROM legacy_game_saves WHERE account_id = $1', [a.id])).rows[0];
      if (previous) {
        if (previous.source_digest !== a.digest) fail(i, 'changed since it was imported');
        unchanged++;
        continue;
      }
      if ((await db.query('SELECT 1 FROM accounts WHERE id = $1', [a.id])).rows.length || state?.accounts?.[a.id]) {
        fail(i, 'its id is already used by another account');
      }
      if ((await db.query('SELECT 1 FROM accounts WHERE lower(username) = lower($1)', [a.username])).rows.length) {
        fail(i, 'its username is already taken in the database');
      }
      await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet, username, full_name, age, location, state)
        VALUES ($1, NULL, $2, $3, $8, $2, $4, $5, $6, $7)`,
        [a.id, a.username, a.password, a.fullName, a.age, a.location, a.state, starterAllowance]);
      // the server's standard start, as its register does: the wallet equals this one credit (none when the allowance is 0)
      if (starterAllowance > 0) {
        await db.query(`INSERT INTO wallet_transactions(id, account_id, amount, transaction_type, description, metadata, created_at)
          VALUES ($1, $2, $3, 'credit', 'Starter allowance', $4, clock_timestamp())`,
          ['tx_starter_' + a.id, a.id, starterAllowance, { source: 'sqlite-accounts-import' }]);
      }
      await db.query('INSERT INTO player_profiles(account_id, appearance, details) VALUES ($1, $2, $3)', [a.id, a.appearance, {}]);
      await db.query(`INSERT INTO player_worlds(account_id, district, x, z, yaw, moved_at, revision, saved_at, home, transition)
        VALUES ($1, $2, $3, $4, $5, NULL, 0, $6, $7, NULL)`,
        [a.id, a.world.district, a.world.x, a.world.z, a.world.yaw, a.savedAt ?? new Date(), {}]);
      // the part of the account the DB lane keeps in game_state (db.mjs persist(): what is left after the moved-out keys)
      await db.query(`UPDATE game_state SET state = jsonb_set(
          CASE WHEN state ? 'accounts' THEN state ELSE state || '{"accounts":{}}'::jsonb END,
          ARRAY['accounts', $1::text], $2::jsonb, true), updated_at = now() WHERE id = 1`,
        [a.id, { id: a.id, wardrobe: { selected: null }, restaurantOrder: null }]);
      await db.query(`INSERT INTO legacy_game_saves(account_id, source, source_digest, save, saved_at)
        VALUES ($1, 'sqlite-accounts', $2, $3, $4)`, [a.id, a.digest, a.save, a.savedAt]);
      await db.query(`INSERT INTO audit_events(id, account_id, event_type, payload) VALUES ($1, $2, 'legacy_account_imported', $3)`,
        [randomUUID(), a.id, { source: 'sqlite-accounts', digest: a.digest }]);
      imported++;
    }
    await db.query('COMMIT');
    return { total: accounts.length, withSave: accounts.filter((a) => a.save).length, imported, unchanged, dryRun: false };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const file = arg('--sqlite');
  const dryRun = argv.includes('--dry-run'), apply = argv.includes('--apply');
  if (!file || dryRun === apply) throw new Error('Use --sqlite <file> with exactly one of --dry-run or --apply.');
  const rows = await readSqliteAccounts(file);
  if (dryRun) return importAccounts(null, rows, { dryRun: true });
  if (!argv.includes('--writers-stopped')) throw new Error('Stop the SQLite account server first, then pass --writers-stopped.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for --apply.');
  const allowance = arg('--starter-allowance') ?? process.env.STARTER_ALLOWANCE_NAIRA;
  if (allowance === undefined || !/^\d+$/.test(allowance)) {
    throw new Error('Give the server\'s starter allowance: STARTER_ALLOWANCE_NAIRA or --starter-allowance <whole naira>.');
  }
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try { return await importAccounts(client, rows, { starterAllowance: Number(allowance) }); } finally { await client.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((result) => console.log(JSON.stringify(result)), (error) => {
    console.error(error instanceof ImportError ? 'Import stopped, nothing changed: ' + error.message : error.message);
    process.exitCode = 1;
  });
}
