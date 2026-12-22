/**
 * Password records for the reconciled account store (docs/SCHEMA_IDENTITY_RECONCILIATION.md §4).
 *
 * Two formats live in `accounts.password_hash` side by side; neither can be turned into the other without the password:
 *  - the DB lane's own (recovery/db server.mjs): `<salt hex 32>:<scrypt hex 64>`, scrypt defaults (N 16384, r 8, p 1), 32 bytes;
 *  - the game's SQLite accounts (apps/server/accounts.mjs): N 32768, r 8, p 3, 64 bytes, a 16-byte salt. Imported verbatim as
 *    `scrypt$32768$8$3$<salt hex 32>$<hash hex 128>`, so the cost the player's password was hashed with is kept with it.
 * A server that signs in against these rows must call verifyStoredPassword. It may re-hash an imported password in its own
 * format after a successful sign-in (needsUpgrade).
 */
import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const DB_LANE = /^([a-f0-9]{32}):([a-f0-9]{64})$/;
const GAME = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/;
/** The game's settings (apps/server/accounts.mjs passwordCost), fixed by the format tag above. */
const GAME_COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

/** The stored form of a password row from the game's SQLite `accounts` table (salt and hash are its two BLOBs). */
export function encodeGamePassword(salt, hash) {
  if (!Buffer.isBuffer(salt) && !(salt instanceof Uint8Array)) throw new TypeError('salt must be bytes');
  if (!Buffer.isBuffer(hash) && !(hash instanceof Uint8Array)) throw new TypeError('hash must be bytes');
  if (salt.length !== 16 || hash.length !== 64) throw new RangeError('a game password has a 16-byte salt and a 64-byte hash');
  return `scrypt$32768$8$3$${Buffer.from(salt).toString('hex')}$${Buffer.from(hash).toString('hex')}`;
}

/** Which format a stored record is in: 'db-lane', 'game', or null for anything else (never accepted). */
export function passwordFormat(stored) {
  if (typeof stored !== 'string') return null;
  if (DB_LANE.test(stored)) return 'db-lane';
  if (GAME.test(stored)) return 'game';
  return null;
}

/** True only when `password` matches `stored`, in either format. An unknown format never matches. */
export async function verifyStoredPassword(password, stored) {
  if (typeof password !== 'string') return false;
  let m = DB_LANE.exec(stored ?? '');
  if (m) {
    // the DB lane passes its salt as the hex text itself (server.mjs: hashPassword(input.password, salt, 32))
    const actual = await derive(password, m[1], 32);
    return timingSafeEqual(actual, Buffer.from(m[2], 'hex'));
  }
  m = GAME.exec(stored ?? '');
  if (m) {
    const actual = await derive(password, Buffer.from(m[1], 'hex'), 64, GAME_COST);
    return timingSafeEqual(actual, Buffer.from(m[2], 'hex'));
  }
  return false;
}

/** An imported game password: the server may store the DB lane's format after the next successful sign-in. */
export const needsUpgrade = (stored) => passwordFormat(stored) === 'game';
