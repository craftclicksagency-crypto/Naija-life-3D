/**
 * The game's account API (/api/accounts/*, the same requests and answers as accounts.mjs) on the PostgreSQL database of
 * Crusher's DB lane, migrations 001-012 plus tools/reconcile/migrations 013 and 014 (docs/AUTH_PERSISTENCE_CUTOVER.md).
 *
 * Chosen by NAIJA_ACCOUNT_STORE=postgres in index.mjs; SQLite (accounts.mjs) stays the default. Never run both stores as
 * writers for the same players: move the accounts once with tools/reconcile/import-sqlite-accounts.mjs, then switch.
 *
 * `db` is anything with query(text, params) → { rows } and transaction(async (tx) => …) where tx.query runs on one
 * connection: PGlite as it is, or pgDatabase(pool) below for a node-postgres Pool.
 *
 * Every account it creates is complete for the DB lane's server (accounts, player_profiles, player_worlds, its entry in
 * game_state.state.accounts, the starter allowance as one wallet credit), so that server never stops on "Account set mismatch".
 */
import { createHash, randomBytes, randomUUID, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { RequestError, accountDetails, clean, readBody, send, staleSave, validateSave } from './accounts.mjs';
import { encodeGamePassword, verifyStoredPassword } from '../../tools/reconcile/passwords.mjs';
import { postWallet } from './game/wallet.mjs';

const deriveKey = promisify(scrypt);
/** The same cost as accounts.mjs, stored with the hash (passwords.mjs, "game" format). */
const passwordCost = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const AUTH_WINDOW_MS = 60_000;
export const AUTH_LIMIT = 25;
const AUTH_IN_FLIGHT = 6;
const SAVE_LIMIT = 1024 * 1024;
const CLEANUP_EVERY_MS = 10 * 60_000;
const BUCKET_PREFIX = 'account-auth:';
/** The tools/reconcile migrations this store and the game routes (game/actions.mjs) rely on. */
export const REQUIRED_MIGRATIONS = ['013_game_identity', '014_account_saves', '015_game_authority', '016_ownership', '017_social_business',
  '018_unified_economy'];
/** Where the DB lane's register puts a new account (recovery/db server.mjs), and its empty game_state. */
const START = { district: 'abuja-estate', x: -7.606047, z: -3.47727, yaw: 0 };
const EMPTY_GAME_STATE = { accounts: {}, events: [], securityEvents: [], economyAlerts: [] };
/** Compared against when the username does not exist, so a missing account takes as long as a wrong password. */
const DUMMY_PASSWORD = encodeGamePassword(randomBytes(16), randomBytes(64));
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const json = (value) => JSON.stringify(value);

const publicAccount = (row) => ({
  id: row.id, username: row.username, fullName: row.full_name, age: row.age, location: row.location, state: row.state,
});

/**
 * Save versions this store accepts (roadmap M1, FND-06). Version 1 is the client's whole local game. Version 2 is the
 * same shape without what the server owns: it may not carry the wallet or its history (economy.wallet,
 * economy.transactions), which come from GET /api/game/state. A version 1 save is still accepted from older clients,
 * but nothing in it is ever applied to the server's wallet, needs or jobs.
 */
export function validateAnySave(save) {
  if (save?.version !== 2) return validateSave(save);
  const economy = save.economy;
  if (economy && typeof economy === 'object' && ('wallet' in economy || 'transactions' in economy)) {
    throw new RequestError(400, 'A version 2 save may not carry the wallet; the server keeps it.');
  }
  return { ...validateSave({ ...save, version: 1 }), version: 2 };
}

/** Allows a browser request from the game's own site or a listed origin (the Android app), else 403. */
export function allowOrigin(req, res, allowedOrigins) {
  const origin = req.headers.origin;
  let sameOrigin = false;
  try { sameOrigin = new URL(origin).host === req.headers.host && /^https?:/.test(origin); } catch { /* invalid Origin */ }
  if (!sameOrigin && !allowedOrigins.includes(origin)) throw new RequestError(403, 'This site cannot access the account service.');
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
}

/** The signed-in account of a request (a live session of an account not deleted), else a 401. */
export async function signedIn(db, req) {
  const token = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
  const tokenHash = token && hashToken(token);
  const row = tokenHash && (await db.query(`SELECT a.id, a.username, a.full_name, a.age, a.location, a.state
    FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.token_hash = $1 AND s.expires_at > clock_timestamp() AND a.deleted_at IS NULL`, [tokenHash])).rows[0];
  if (!row) throw new RequestError(401, 'Sign in to access your account.');
  return { row, tokenHash };
}

/** A node-postgres Pool as the `db` this file expects. */
export function pgDatabase(pool) {
  return {
    query: (text, params) => pool.query(text, params),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({ query: (text, params) => client.query(text, params) });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

/** The account API on PostgreSQL. `starterAllowance` is the server's STARTER_ALLOWANCE_NAIRA, in whole naira. */
export function createPostgresAccountHandler({ db, allowedOrigins = [], starterAllowance, sessionLifetimeMs = SESSION_LIFETIME_MS }) {
  if (!db || typeof db.query !== 'function' || typeof db.transaction !== 'function') throw new TypeError('db must have query and transaction');
  if (!Number.isSafeInteger(starterAllowance) || starterAllowance < 0) throw new TypeError('starterAllowance must be whole naira, 0 or more');
  let authInFlight = 0;
  let ready;
  let timer = null;

  /** Refuses to start on a database without 013-018, instead of failing on the first player. */
  function checkSchema() {
    ready ??= db.query(`SELECT version FROM schema_migrations WHERE version = ANY($1)`, [REQUIRED_MIGRATIONS])
      .then(({ rows }) => {
        if (rows.length !== REQUIRED_MIGRATIONS.length) throw new Error('The account database needs migrations ' + REQUIRED_MIGRATIONS.join(', ') + '.');
      })
      .catch((error) => { ready = undefined; throw error; });
    return ready;
  }

  /** Removes expired sign-ins and old sign-in counters. Runs every ten minutes while the server is up, and at each sign-in. */
  async function cleanup() {
    const sessions = await db.query('DELETE FROM sessions WHERE expires_at <= clock_timestamp()');
    const buckets = await db.query(`DELETE FROM rate_limit_buckets WHERE bucket_key LIKE $1
      AND window_started_at <= clock_timestamp() - ($2 * interval '1 millisecond')`, [BUCKET_PREFIX + '%', AUTH_WINDOW_MS * 2]);
    return { sessions: sessions.affectedRows ?? sessions.rowCount ?? 0, buckets: buckets.affectedRows ?? buckets.rowCount ?? 0 };
  }

  function startCleanup() {
    if (timer) return;
    timer = setInterval(() => { cleanup().catch((error) => console.error('Account cleanup failed', error)); }, CLEANUP_EVERY_MS);
    timer.unref?.();
  }

  /** One attempt in this address's window, counted in the database so every server process shares it and a restart keeps it. */
  async function allowAttempt(address) {
    const { rows } = await db.query(`
      INSERT INTO rate_limit_buckets(bucket_key, window_started_at, request_count, updated_at)
      VALUES ($1, clock_timestamp(), 1, clock_timestamp())
      ON CONFLICT (bucket_key) DO UPDATE SET
        window_started_at = CASE WHEN rate_limit_buckets.window_started_at <= clock_timestamp() - ($3 * interval '1 millisecond')
          THEN clock_timestamp() ELSE rate_limit_buckets.window_started_at END,
        request_count = CASE WHEN rate_limit_buckets.window_started_at <= clock_timestamp() - ($3 * interval '1 millisecond')
          THEN 1 ELSE rate_limit_buckets.request_count + 1 END,
        updated_at = clock_timestamp()
      RETURNING request_count <= $2 AS allowed`, [BUCKET_PREFIX + address, AUTH_LIMIT, AUTH_WINDOW_MS]);
    return Boolean(rows[0]?.allowed);
  }

  async function createSession(q, accountId) {
    const token = randomBytes(32).toString('base64url');
    await q.query('DELETE FROM sessions WHERE account_id = $1 AND expires_at <= clock_timestamp()', [accountId]);
    await q.query(`INSERT INTO sessions(token_hash, account_id, created_at, expires_at)
      VALUES ($1, $2, clock_timestamp(), clock_timestamp() + ($3 * interval '1 millisecond'))`, [hashToken(token), accountId, sessionLifetimeMs]);
    return token;
  }

  async function savedGame(accountId) {
    const { rows } = await db.query(`SELECT COALESCE(s.save, l.save) AS save FROM accounts a
      LEFT JOIN account_saves s ON s.account_id = a.id LEFT JOIN legacy_game_saves l ON l.account_id = a.id
      WHERE a.id = $1`, [accountId]);
    return rows[0]?.save ?? null;
  }

  async function signUp(username, password, body) {
    const details = accountDetails(body);
    if (!Number.isInteger(body.age) || body.age < 1 || body.age > 120) throw new RequestError(400, 'Enter your age in years.');
    const salt = randomBytes(16);
    const stored = encodeGamePassword(salt, await deriveKey(password, salt, 64, passwordCost));
    const id = randomUUID();
    try {
      const token = await db.transaction(async (tx) => {
        const taken = await tx.query('SELECT 1 FROM accounts WHERE lower(username) = lower($1)', [username]);
        if (taken.rows.length) throw new RequestError(409, 'That username is already taken.');
        await tx.query('INSERT INTO game_state(id, state) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING', [json(EMPTY_GAME_STATE)]);
        await tx.query('SELECT 1 FROM game_state WHERE id = 1 FOR UPDATE');
        await tx.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet, username, full_name, age, location, state)
          VALUES ($1, NULL, $2, $3, 0, $2, $4, $5, $6, $7)`,
          [id, username, stored, details.fullName, body.age, details.location, details.state]);
        // the starting money goes through the one wallet writer, like every other naira (game/wallet.mjs)
        if (starterAllowance > 0) {
          await postWallet(tx, id, { id: 'tx_starter_' + id, amount: starterAllowance, description: 'Starter allowance',
            metadata: { source: 'game-signup' } });
        }
        await tx.query(`INSERT INTO player_profiles(account_id, appearance, details) VALUES ($1, '{}'::jsonb, '{}'::jsonb)`, [id]);
        await tx.query(`INSERT INTO player_worlds(account_id, district, x, z, yaw, moved_at, revision, saved_at, home, transition)
          VALUES ($1, $2, $3, $4, $5, NULL, 0, clock_timestamp(), '{}'::jsonb, NULL)`, [id, START.district, START.x, START.z, START.yaw]);
        await tx.query(`UPDATE game_state SET state = jsonb_set(
            CASE WHEN state ? 'accounts' THEN state ELSE state || '{"accounts":{}}'::jsonb END,
            ARRAY['accounts', $1::text], $2::jsonb, true), updated_at = now() WHERE id = 1`,
          [id, json({ id, wardrobe: { selected: null }, restaurantOrder: null })]);
        await tx.query(`INSERT INTO audit_events(id, account_id, event_type, payload) VALUES ($1, $2, 'game_account_created', '{}'::jsonb)`,
          [randomUUID(), id]);
        return createSession(tx, id);
      });
      return { token, account: { id, username, ...details, age: body.age }, save: null };
    } catch (error) {
      // two sign-ups for one name at the same moment: the unique index decides
      if (error?.code === '23505') throw new RequestError(409, 'That username is already taken.');
      throw error;
    }
  }

  async function signIn(username, password) {
    const { rows: [row] } = await db.query(`SELECT id, username, full_name, age, location, state, password_hash FROM accounts
      WHERE lower(username) = lower($1) AND deleted_at IS NULL`, [username]);
    const matches = await verifyStoredPassword(password, row?.password_hash ?? DUMMY_PASSWORD);
    if (!row || !matches) throw new RequestError(401, 'The username or password is incorrect.');
    const token = await db.transaction((tx) => createSession(tx, row.id));
    return { token, account: publicAccount(row), save: await savedGame(row.id) };
  }

  async function authenticate(req, signup) {
    const address = req.socket?.remoteAddress ?? 'local';
    if (authInFlight >= AUTH_IN_FLIGHT || !(await allowAttempt(address))) {
      throw new RequestError(429, 'Too many sign-in attempts. Try again in a minute.');
    }
    authInFlight++;
    try {
      const body = await readBody(req, 8192);
      const username = clean(body.username);
      const password = body.password;
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
        throw new RequestError(400, 'Use a 3 to 24 character username and a password of 12 to 128 characters.');
      }
      return signup ? await signUp(username, password, body) : await signIn(username, password);
    } finally {
      authInFlight--;
    }
  }

  async function route(req, res, pathname) {
    const origin = req.headers.origin;
    if (origin) allowOrigin(req, res, allowedOrigins);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' });
      res.end();
      return;
    }
    await checkSchema();
    startCleanup();

    if (req.method === 'POST' && (pathname === '/api/accounts/signup' || pathname === '/api/accounts/signin')) {
      const signup = pathname.endsWith('/signup');
      send(res, signup ? 201 : 200, await authenticate(req, signup));
      return;
    }

    const { row, tokenHash } = await signedIn(db, req);

    // every statement below is limited to the signed-in account (row.id)
    if (req.method === 'GET' && pathname === '/api/accounts/me') {
      send(res, 200, { account: publicAccount(row), save: await savedGame(row.id) });
    } else if (req.method === 'PATCH' && pathname === '/api/accounts/me') {
      const details = accountDetails(await readBody(req, 4096));
      await db.query('UPDATE accounts SET full_name = $1, location = $2, state = $3 WHERE id = $4',
        [details.fullName, details.location, details.state, row.id]);
      send(res, 200, { account: { ...publicAccount(row), ...details } });
    } else if (req.method === 'PUT' && pathname === '/api/accounts/save') {
      const save = validateAnySave(await readBody(req, SAVE_LIMIT));
      // a save older than the account's newest (its own or the one imported from SQLite) is refused with a recoverable
      // conflict, never reported as saved (I-01); the same savedAt again is a retry and is accepted
      const written = await db.query(`INSERT INTO account_saves(account_id, save, saved_at)
        SELECT $1, $2::jsonb, $3::bigint WHERE NOT EXISTS (SELECT 1 FROM legacy_game_saves l
          WHERE l.account_id = $1 AND (extract(epoch FROM l.saved_at) * 1000)::bigint > $3::bigint)
        ON CONFLICT (account_id) DO UPDATE SET save = excluded.save, saved_at = excluded.saved_at, updated_at = clock_timestamp()
        WHERE account_saves.saved_at <= excluded.saved_at
        RETURNING account_id`, [row.id, json(save), save.savedAt]);
      if (!written.rows.length) {
        const { rows: [newest] } = await db.query(`SELECT greatest(
            (SELECT saved_at FROM account_saves WHERE account_id = $1),
            (SELECT (extract(epoch FROM saved_at) * 1000)::bigint FROM legacy_game_saves WHERE account_id = $1)) AS at`, [row.id]);
        throw staleSave(newest.at);
      }
      send(res, 200, { ok: true });
    } else if (req.method === 'POST' && pathname === '/api/accounts/signout') {
      await db.query('DELETE FROM sessions WHERE token_hash = $1 AND account_id = $2', [tokenHash, row.id]);
      send(res, 200, { ok: true });
    } else {
      throw new RequestError(404, 'That account action is unavailable.');
    }
  }

  const handler = (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (!pathname.startsWith('/api/accounts/')) { next(); return; }
    void route(req, res, pathname).catch((error) => {
      if (!(error instanceof RequestError)) console.error('Account service error', error);
      if (!res.headersSent) send(res, error.status ?? 500, error.status ? (error.body ?? { message: error.message }) : { message: 'The account service could not complete the request.' });
    });
  };
  handler.cleanup = cleanup;
  handler.close = () => { if (timer) clearInterval(timer); timer = null; };
  return handler;
}
