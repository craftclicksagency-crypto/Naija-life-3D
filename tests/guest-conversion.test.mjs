/**
 * Guest conversion (docs/AUTH_PERSISTENCE_CUTOVER.md): a guest or offline player who makes an account keeps the progress
 * from this device. Runs the game's own client code (accountClient.ts, saveStorage.ts, bundled with esbuild as Vite would)
 * against the account server over HTTP, with in-memory browser storage.
 *
 *   node --test tests/guest-conversion.test.mjs
 *
 * The server here is the SQLite store; the PostgreSQL store answers the same requests (tools/reconcile/auth-cutover.test.mjs).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createAccountHandler } from '../apps/server/accounts.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.has(key) ? this.#items.get(key) : null; }
  setItem(key, value) { this.#items.set(key, String(value)); }
  removeItem(key) { this.#items.delete(key); }
  keys() { return [...this.#items.keys()]; }
}

/** The client's account and save code, bundled once. */
async function clientCode() {
  const entry = join(mkdtempSync(join(tmpdir(), 'naija-guest-')), 'entry.ts');
  writeFileSync(entry, [
    `export * from ${JSON.stringify(join(ROOT, 'apps/client/src/accounts/accountClient.ts'))};`,
    `export { readAccountSave, storeAccountSave, moveAccountSave } from ${JSON.stringify(join(ROOT, 'apps/client/src/gameplay/saveStorage.ts'))};`,
  ].join('\n'));
  const out = entry.replace(/entry\.ts$/, 'client.mjs');
  await build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent',
    define: { 'import.meta.env': '{}' }, mainFields: ['module', 'main'], conditions: ['import', 'module', 'default'],
  });
  return import(pathToFileURL(out).href);
}

const guestSave = (savedAt) => ({
  version: 1, savedAt, location: 'abuja-estate', player: { x: 4, y: 0, z: -9, yaw: 1 }, displayName: 'Guest',
  economy: { wallet: 1234 }, vehicles: {},
});

test('a guest who signs up keeps their progress; signing in to an existing account does not overwrite it', async () => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
  globalThis.window ??= globalThis;
  const client = await clientCode();

  const handler = createAccountHandler({ dbPath: ':memory:' });
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  globalThis.location = new URL('http://127.0.0.1:' + server.address().port);
  try {
    // 1. playing as a guest: the progress lives on this device under the guest profile
    const guest = client.offline.guest();
    assert.equal(guest.account.id, 'guest');
    client.storeAccountSave('guest', guestSave(Date.now() - 5000));

    // 2. the guest makes an account: the progress moves to it on this device
    const session = await client.accounts.signUp({ username: 'new_player', password: 'a long test password', fullName: 'New Player',
      age: 22, location: 'Abuja', state: 'FCT' });
    assert.equal(client.readAccountSave('guest'), null, 'the guest copy is cleared');
    const carried = client.readAccountSave(session.account.id);
    assert.equal(carried?.player.z, -9);
    assert.equal(session.save, null, 'the server had nothing yet');

    // 3. the launcher (GameLauncher SessionGame) prefers the newer local save and uploads it: the account now has it
    assert.ok(carried.savedAt > (session.save?.savedAt ?? -1));
    await client.accounts.save(session.token, carried);
    const restored = await client.accounts.restore();
    assert.equal(restored.save.player.z, -9);
    assert.deepEqual(restored.save.economy, { wallet: 1234 });

    // 4. a second guest session on the device, then signing IN to the existing account: nothing is moved or overwritten
    await client.accounts.signOut(session.token);
    client.storeAccountSave('guest', guestSave(Date.now()));
    const back = await client.accounts.signIn({ username: 'new_player', password: 'a long test password' });
    assert.equal(back.save.player.z, -9);
    assert.ok(client.readAccountSave('guest'), 'signing in leaves the guest progress where it was');

    // 5. signing up when this device already holds a save for that account id never replaces it
    assert.equal(client.moveAccountSave('guest', session.account.id), false);
    assert.equal(client.moveAccountSave('guest', 'guest'), false);
  } finally {
    await new Promise((done) => server.close(done));
  }
});
