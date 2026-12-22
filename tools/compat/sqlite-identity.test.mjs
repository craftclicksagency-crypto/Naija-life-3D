import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { build } from 'esbuild';
import { createAccountHandler } from '../../apps/server/accounts.mjs';
import { rehearseAuthorityIdentities, rehearseSqliteIdentities } from './sqlite-identity.mjs';
import { disposableSchema } from '../../apps/server/authority/preview.mjs';

// The account handler owns a process-lifetime SQLite handle. A dedicated worker
// lets us exercise it unchanged and close it before removing the temporary files.
if (!isMainThread && workerData?.sqliteFixture) {
  const handler = createAccountHandler({ dbPath: workerData.sqliteFixture });
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  server.listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port));
} else {
  test('guest saves remain on device and separate from signed-in saves', guestRoundTrip);
  test('SQLite account and save preflight never imports client authority or sessions', accountRoundTrip);
}

function save() {
  return {
    version: 1, savedAt: Date.now(), location: 'wuse-2',
    player: { x: 2, y: 1, z: 3, yaw: 0 }, displayName: null, vehicles: {},
    economy: { wallet: 999999999 }, owned: { vehicles: ['unverified'] },
    missions: { claimed: true }, email: 'untrusted@test.invalid',
  };
}

async function guestRoundTrip() {
  // Exercise the real TypeScript client modules without browser storage or a live API.
  const bundle = await build({
    stdin: {
      contents: `
        export { offline, accounts } from './accounts/accountClient.ts';
        export { readAccountSave, storeAccountSave } from './gameplay/saveStorage.ts';
      `,
      resolveDir: fileURLToPath(new URL('../../apps/client/src/', import.meta.url)),
    },
    banner: { js: `
      function memoryStorage() {
        const values = new Map();
        return {
          getItem: key => values.get(key) ?? null,
          setItem: (key, value) => values.set(key, value),
          removeItem: key => values.delete(key)
        };
      }
      const localStorage = memoryStorage(), sessionStorage = memoryStorage();
    ` },
    bundle: true, write: false, platform: 'node', format: 'esm',
  });
  const client = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const guest = client.offline.guest();
  assert.equal(guest.account.id, 'guest');
  assert.equal(guest.account.age, null);
  const guestSave = save();
  client.storeAccountSave(guest.account.id, guestSave);
  assert.equal(client.offline.setGuestAge(16).account.age, 16);
  // Guest mode reopens the local profile, not an authenticated session.
  assert.equal(await client.accounts.restore(), null);
  assert.equal(client.offline.guest().account.age, 16);
  assert.equal(client.offline.start().account.id, guest.account.id);
  const restored = await client.accounts.restore();
  assert.equal(restored.account.age, 16);
  assert.deepEqual(client.readAccountSave(restored.account.id), guestSave);
  assert.equal(client.readAccountSave(randomUUID()), null);
  await client.accounts.signOut(restored.token);
  assert.equal(await client.accounts.restore(), null);
  assert.deepEqual(client.readAccountSave(guest.account.id), guestSave);
}

async function accountRoundTrip(t) {
  const directory = mkdtempSync(join(tmpdir(), 'naija-sqlite-preflight-'));
  const dbPath = join(directory, 'synthetic.sqlite');
  const worker = new Worker(new URL(import.meta.url), { workerData: { sqliteFixture: dbPath } });
  t.after(async () => {
    await worker.terminate();
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  });
  const [port] = await once(worker, 'message');
  async function request(method, path, status, token, body) {
    const response = await fetch('http://127.0.0.1:' + port + '/api/accounts/' + path, {
      method, headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body),
    });
    assert.equal(response.status, status, method + ' ' + path);
    return response.json();
  }
  const signup = {
    username: 'Trial_User', password: randomUUID(), age: 16,
    fullName: 'Fixture Player', location: 'Abuja', state: 'FCT',
  };
  const first = await request('POST', 'signup', 201, null, signup);
  const id = first.account.id;
  const login = { username: ' trial_USER ', password: signup.password };
  await request('POST', 'signup', 409, null, { ...signup, ...login });
  assert.deepEqual(rehearseSqliteIdentities(dbPath, []).candidates, [{ sourceId: id, proposedId: id, save: null }]);
  const current = save();
  await request('PUT', 'save', 401, 'offline', current);
  await request('PUT', 'save', 200, first.token, current);
  await request('PUT', 'save', 200, first.token, { ...current, savedAt: current.savedAt - 1, economy: {} });
  await request('POST', 'signout', 200, first.token);
  await request('GET', 'me', 401, first.token);
  await request('POST', 'signin', 401, null, { ...login, password: randomUUID() });
  const second = await request('POST', 'signin', 200, null, login);
  assert.equal(second.account.id, id);
  assert.equal(second.account.age, signup.age);
  assert.deepEqual(second.save, current);

  const plan = rehearseSqliteIdentities(dbPath, [{ id: 'acc_existing', username: null }]);
  assert.deepEqual(plan.candidates, [{
    sourceId: id, proposedId: id, save: { version: 1, savedAt: current.savedAt, location: 'wuse-2' },
  }]);
  assert.ok(plan.required.includes('verify-email'));
  assert.ok(plan.required.includes('reauthenticate-and-rehash'));
  assert.throws(() => rehearseSqliteIdentities(dbPath), /inventory required/);
  assert.throws(() => rehearseSqliteIdentities(dbPath, [{ id }]), /ID collision/);
  assert.throws(() => rehearseSqliteIdentities(dbPath, [{ id: 'other', username: ' ＴRIAL_user ' }]), /Username collision/);
  assert.deepEqual((await request('GET', 'me', 200, second.token)).save, current);

  await t.test('read-only PG inventory: soft-deleted IDs stay reserved; display names are not usernames', async t => {
    const { db, close } = await disposableSchema();
    t.after(close);
    await db.migrate();
    const existing = randomUUID();
    const reserve = key => db.pool.query(`
      INSERT INTO accounts(id, email, display_name, password_hash, deleted_at)
      VALUES ($1, $2, 'Trial_User', 'disabled', now())
    `, [key, key + '@test.invalid']);
    await reserve(existing);
    assert.deepEqual(await rehearseAuthorityIdentities(dbPath, db), plan);
    assert.deepEqual((await db.pool.query('SELECT id FROM accounts')).rows, [{ id: existing }]);
    await reserve(id);
    await assert.rejects(rehearseAuthorityIdentities(dbPath, db), /ID collision/);
    assert.equal((await db.pool.query('SELECT 1 FROM sessions')).rowCount, 0);
    assert.equal((await db.pool.query('SELECT 1 FROM wallet_transactions')).rowCount, 0);
    assert.deepEqual((await request('GET', 'me', 200, second.token)).save, current);
  });

  // Corrupt only the synthetic fixture to check that the preflight fails closed.
  const fixture = new DatabaseSync(dbPath);
  try {
    fixture.exec('UPDATE accounts SET saved_at = 0');
    assert.throws(() => rehearseSqliteIdentities(dbPath, []), /unsupported account save/);
    fixture.exec('UPDATE accounts SET password_hash = zeroblob(32)');
    assert.throws(() => rehearseSqliteIdentities(dbPath, []), /credential format/);
  } finally {
    fixture.close();
  }
}
