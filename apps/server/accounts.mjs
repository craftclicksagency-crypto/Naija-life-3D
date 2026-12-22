import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const passwordCost = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const sessionLifetime = 7 * 24 * 60 * 60 * 1000;
const authWindow = 60_000;
const saveLimit = 1024 * 1024;
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(64);
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * I-01: a save older than the one the account holds. Recoverable: the answer carries the server save's time, and
 * GET /api/accounts/me returns that save. A repeat of the same save (same savedAt) is accepted, so retries are safe.
 */
export function staleSave(serverSavedAt) {
  const error = new RequestError(409, 'A newer save of this game is already on the server.');
  error.body = { code: 'stale_save', message: error.message, serverSavedAt: Number(serverSavedAt) };
  return error;
}

export async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new RequestError(413, 'That request is too large.');
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestError(400, 'The request could not be read.');
  }
}

export const clean = value => typeof value === 'string' ? value.normalize('NFKC').trim() : '';

export function accountDetails(body) {
  const fullName = clean(body.fullName);
  const location = clean(body.location);
  const state = clean(body.state);
  if (fullName.length < 2 || fullName.length > 100 || !location || location.length > 80 || !state || state.length > 80) {
    throw new RequestError(400, 'Enter your full name, city or town, and state.');
  }
  return { fullName, location, state };
}

const publicAccount = (row) => ({
  id: row.id, username: row.username, fullName: row.full_name, age: row.age, location: row.location, state: row.state,
});

export function validateSave(save) {
  const player = save.player;
  if (save.version !== 1 || !Number.isSafeInteger(save.savedAt) || save.savedAt < 0 || save.savedAt > Date.now() + 5 * 60_000
      || !['abuja-estate', 'wuse-2'].includes(save.location) || !player
      || ![player.x, player.y, player.z, player.yaw].every(Number.isFinite)
      || !save.economy || typeof save.economy !== 'object' || Array.isArray(save.economy)
      || (save.appearance !== undefined && (!save.appearance || typeof save.appearance !== 'object' || Array.isArray(save.appearance)))
      || (save.displayName != null && typeof save.displayName !== 'string')
      || (save.roleTitle !== undefined && typeof save.roleTitle !== 'string')) {
    throw new RequestError(400, 'That game save is invalid.');
  }
  const likeness = save.appearance?.likeness;
  if (likeness) {
    // The account only keeps the six proportions used by the avatar.
    const keys = ['width', 'jaw', 'eyes', 'nose', 'mouth', 'chin'];
    const features = likeness.features;
    save.appearance.likeness = likeness.status === 'generated'
      && features && keys.every(key => Number.isFinite(features[key]) && features[key] >= .83 && features[key] <= 1.17)
      ? { mode: 'photo', status: 'generated', features: Object.fromEntries(keys.map(key => [key, features[key]])) }
      : { mode: 'preset', status: 'none' };
  }
  return save;
}

/** Persistent account API shared by the development server and the packaged web game. */
export function createAccountHandler({ dbPath, allowedOrigins = [] }) {
  let db;
  const attempts = new Map();
  let nextCleanup = 0;
  let authInFlight = 0;

  function database() {
    if (db) return db;
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
    db = new DatabaseSync(dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_key TEXT NOT NULL UNIQUE,
        password_salt BLOB NOT NULL,
        password_hash BLOB NOT NULL,
        full_name TEXT NOT NULL,
        age INTEGER NOT NULL,
        location TEXT NOT NULL,
        state TEXT NOT NULL,
        save_json TEXT,
        saved_at INTEGER NOT NULL DEFAULT -1
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
    `);
    return db;
  }

  function createSession(store, id) {
    const token = randomBytes(32).toString('base64url');
    store.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    store.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), id, Date.now() + sessionLifetime);
    return token;
  }

  async function authenticate(req, store, signup) {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [address, attempt] of attempts) if (attempt.until <= now) attempts.delete(address);
      nextCleanup = now + authWindow;
    }
    const address = req.socket.remoteAddress ?? 'local';
    const previous = attempts.get(address);
    const attempt = previous?.until > now ? previous : { count: 0, until: now + authWindow };
    if (++attempt.count > 25 || authInFlight >= 6) throw new RequestError(429, 'Too many sign-in attempts. Try again in a minute.');
    attempts.set(address, attempt);
    authInFlight++;
    try {
      const body = await readBody(req, 8192);
      const username = clean(body.username);
      const key = username.toLowerCase();
      const password = body.password;
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
        throw new RequestError(400, 'Use a 3 to 24 character username and a password of 12 to 128 characters.');
      }

      if (signup) {
        const details = accountDetails(body);
        if (!Number.isInteger(body.age) || body.age < 1 || body.age > 120) throw new RequestError(400, 'Enter your age in years.');
        const salt = randomBytes(16);
        const hash = await deriveKey(password, salt, 64, passwordCost);
        const id = randomUUID();
        const result = store.prepare(`
          INSERT INTO accounts (id, username, username_key, password_salt, password_hash, full_name, age, location, state)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(username_key) DO NOTHING
        `).run(id, username, key, salt, hash, details.fullName, body.age, details.location, details.state);
        if (!result.changes) throw new RequestError(409, 'That username is already taken.');
        return { token: createSession(store, id), account: { id, username, ...details, age: body.age }, save: null };
      }

      const row = store.prepare('SELECT * FROM accounts WHERE username_key = ?').get(key);
      const actual = await deriveKey(password, row?.password_salt ?? dummySalt, 64, passwordCost);
      const matches = timingSafeEqual(actual, row?.password_hash ?? dummyHash);
      if (!row || !matches) throw new RequestError(401, 'The username or password is incorrect.');
      return { token: createSession(store, row.id), account: publicAccount(row), save: row.save_json ? JSON.parse(row.save_json) : null };
    } finally {
      authInFlight--;
    }
  }

  async function route(req, res, pathname) {
    const origin = req.headers.origin;
    if (origin) {
      let sameOrigin = false;
      try { sameOrigin = new URL(origin).host === req.headers.host && /^https?:/.test(origin); } catch { /* invalid Origin */ }
      if (!sameOrigin && !allowedOrigins.includes(origin)) throw new RequestError(403, 'This site cannot access the account service.');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' });
      res.end();
      return;
    }

    const store = database();
    if (req.method === 'POST' && (pathname === '/api/accounts/signup' || pathname === '/api/accounts/signin')) {
      const signup = pathname.endsWith('/signup');
      send(res, signup ? 201 : 200, await authenticate(req, store, signup));
      return;
    }

    const token = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
    const tokenHash = token && hashToken(token);
    const row = tokenHash && store.prepare(`
      SELECT accounts.* FROM accounts JOIN sessions ON accounts.id = sessions.account_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `).get(tokenHash, Date.now());
    if (!row) throw new RequestError(401, 'Sign in to access your account.');
    if (req.method === 'GET' && pathname === '/api/accounts/me') {
      send(res, 200, { account: publicAccount(row), save: row.save_json ? JSON.parse(row.save_json) : null });
    } else if (req.method === 'PATCH' && pathname === '/api/accounts/me') {
      const details = accountDetails(await readBody(req, 4096));
      store.prepare('UPDATE accounts SET full_name = ?, location = ?, state = ? WHERE id = ?')
        .run(details.fullName, details.location, details.state, row.id);
      send(res, 200, { account: { ...publicAccount(row), ...details } });
    } else if (req.method === 'PUT' && pathname === '/api/accounts/save') {
      const save = validateSave(await readBody(req, saveLimit));
      const result = store.prepare('UPDATE accounts SET save_json = ?, saved_at = ? WHERE id = ? AND saved_at <= ?')
        .run(JSON.stringify(save), save.savedAt, row.id, save.savedAt);
      // a save older than the account's (an old device, or a late upload) is refused, never reported as saved
      if (!result.changes) throw staleSave(store.prepare('SELECT saved_at FROM accounts WHERE id = ?').get(row.id).saved_at);
      send(res, 200, { ok: true });
    } else if (req.method === 'POST' && pathname === '/api/accounts/signout') {
      store.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
      send(res, 200, { ok: true });
    } else {
      throw new RequestError(404, 'That account action is unavailable.');
    }
  }

  return (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (!pathname.startsWith('/api/accounts/')) { next(); return; }
    void route(req, res, pathname).catch(error => {
      if (!(error instanceof RequestError)) console.error('Account service error', error);
      if (!res.headersSent) send(res, error.status ?? 500, error.status ? (error.body ?? { message: error.message }) : { message: 'The account service could not complete the request.' });
    });
  };
}
