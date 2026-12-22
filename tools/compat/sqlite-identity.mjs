import { DatabaseSync } from 'node:sqlite';

// Integration usernames are case-insensitive NFKC; never infer an email from them.
const key = name => name.normalize('NFKC').trim().toLowerCase();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// The authority schema has email logins, not unique usernames. Reserve every
// PostgreSQL ID, including tombstones; display names are not login identities.
// This is a point-in-time assessment, not a reservation for a later import.
export async function rehearseAuthorityIdentities(dbPath, database) {
  await database.assertReady();
  const { rows } = await database.pool.query('SELECT id FROM accounts ORDER BY id');
  return rehearseSqliteIdentities(dbPath, rows);
}

function saveMetadata(row) {
  if (row.save_json === null && row.saved_at === -1) return null;
  let save;
  try { save = JSON.parse(row.save_json); } catch { /* Reject without including raw save text. */ }
  if (!object(save) || save.version !== 1 || save.savedAt !== row.saved_at ||
      !Number.isSafeInteger(save.savedAt) || save.savedAt < 0 || save.savedAt > Date.now() + 300_000 ||
      !['abuja-estate', 'wuse-2'].includes(save.location) || !object(save.player) ||
      !['x', 'y', 'z', 'yaw'].every(axis => Number.isFinite(save.player[axis])) ||
      !object(save.economy) || (save.appearance !== undefined && !object(save.appearance)) ||
      (save.displayName != null && typeof save.displayName !== 'string') ||
      (save.roleTitle !== undefined && typeof save.roleTitle !== 'string')) {
    throw new Error('Invalid or unsupported account save');
  }
  // A readable save is not proof of earned money, ownership, progress or an accepted position.
  return { version: 1, savedAt: save.savedAt, location: save.location };
}

/**
 * Read-only preflight, not an import. Supply the full target id/username inventory,
 * including soft-deleted accounts. Conflicts block the entire plan; never auto-link.
 * UUIDs fit PostgreSQL's text PK, though new Crusher accounts use acc_ IDs.
 * No password material, session tokens, usernames or raw saves leave this reader.
 */
export function rehearseSqliteIdentities(dbPath, targetAccounts) {
  const ids = new Set();
  const usernames = new Set();
  function reserve(id, username) {
    if (typeof id !== 'string' || !id.trim() ||
        (username != null && (typeof username !== 'string' || !key(username)))) {
      throw new Error('Invalid identity inventory');
    }
    if (ids.has(id)) throw new Error('Account ID collision');
    ids.add(id);
    if (username != null) {
      const normalized = key(username);
      if (usernames.has(normalized)) throw new Error('Username collision');
      usernames.add(normalized);
    }
  }
  if (!Array.isArray(targetAccounts)) throw new Error('Target inventory required');
  for (const account of targetAccounts) reserve(account.id, account.username);

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const candidates = [];
    const rows = db.prepare(`
      SELECT id, username, username_key, age, saved_at, save_json,
             typeof(password_salt) = 'blob' AND length(password_salt) = 16
             AND typeof(password_hash) = 'blob' AND length(password_hash) = 64 AS legacy_credential
      FROM accounts ORDER BY id
    `).iterate();
    for (const row of rows) {
      if (!uuid.test(row.id) || typeof row.username !== 'string' ||
          !/^[a-zA-Z0-9_]{3,24}$/.test(row.username) || row.username_key !== key(row.username) ||
          !Number.isInteger(row.age) || row.age < 1 || row.age > 120) {
        throw new Error('Invalid SQLite identity');
      }
      if (!row.legacy_credential) throw new Error('Unknown SQLite credential format');
      reserve(row.id, row.username);
      candidates.push({ sourceId: row.id, proposedId: row.id, save: saveMetadata(row) });
    }
    return {
      candidates,
      // SQLite stores a raw salt + 64-byte scrypt result. Crusher DB login expects an
      // email plus a text salt:hash record with a 32-byte result. Never transplant it.
      required: ['verify-email', 'reauthenticate-and-rehash', 'issue-new-session', 'reconcile-server-state'],
    };
  } finally {
    db.close();
  }
}
