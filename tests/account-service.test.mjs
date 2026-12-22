import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler } from '../apps/server/accounts.mjs';

test('unique usernames, private profiles, isolated saves and revoked sign-ins', async () => {
  const handler = createAccountHandler({ dbPath: ':memory:', allowedOrigins: ['capacitor://localhost'] });
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function call(path, { method = 'GET', token, body, requestOrigin } = {}) {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token;
    if (requestOrigin) headers.origin = requestOrigin;
    const response = await fetch(origin + '/api/accounts/' + path, {
      headers, method, body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json(), headers: response.headers };
  }
  const signup = (username) => call('signup', { method: 'POST', body: {
    username, password: 'test-only password!', fullName: 'Test Citizen', age: 25, location: 'Abuja', state: 'FCT',
  } });
  try {
    const collision = await Promise.all([signup('Sulex'), signup('sulex')]);
    assert.deepEqual(collision.map(result => result.status).sort(), [201, 409]);
    const { account, token } = collision.find(result => result.status === 201).data;
    assert.equal(account.username.toLowerCase(), 'sulex');
    assert.equal(account.age, 25);
    assert.ok(!JSON.stringify(account).includes('password'));
    assert.equal((await call('me')).status, 401);
    const other = await signup('dara');
    assert.equal(other.status, 201);
    const save = { version: 1, location: 'abuja-estate', savedAt: Date.now(),
      player: { x: 1, y: 0, z: 2, yaw: 0 }, economy: {}, vehicles: {},
      appearance: { likeness: { mode: 'photo', status: 'generated', originalPhoto: 'do not store',
        features: { width: 1, jaw: 1, eyes: 1, nose: 1, mouth: 1, chin: 1 } } },
    };
    assert.equal((await call('save', { method: 'PUT', token, body: save })).status, 200);
    assert.equal((await call('me', { token: other.data.token })).data.save, null);
    const mine = await call('me', { token, requestOrigin: 'capacitor://localhost' });
    assert.equal(mine.headers.get('access-control-allow-origin'), 'capacitor://localhost');
    assert.ok(!('originalPhoto' in mine.data.save.appearance.likeness));
    assert.equal((await call('me', { token, requestOrigin: 'https://unauthorized.example' })).status, 403);
    const update = await call('me', { method: 'PATCH', token, body: { fullName: 'Test Citizen', location: 'Ikeja', state: 'Lagos' } });
    assert.equal(update.data.account.state, 'Lagos');
    const wrong = await call('signin', { method: 'POST', body: { username: 'Sulex', password: 'wrong password here' } });
    assert.equal(wrong.status, 401);
    const signin = await call('signin', { method: 'POST', body: { username: 'SULEX', password: 'test-only password!' } });
    assert.equal(signin.data.account.id, account.id);
    assert.equal(signin.data.save.player.z, 2);
    assert.equal((await call('signout', { method: 'POST', token })).status, 200);
    assert.equal((await call('me', { token })).status, 401);
    assert.equal((await call('me', { token: signin.data.token })).status, 200);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

test('a stale save gets a recoverable conflict, not a silent success (I-01); the same save again is accepted', async () => {
  const handler = createAccountHandler({ dbPath: ':memory:' });
  const server = createServer((req, res) => handler(req, res, () => res.writeHead(404).end()));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = async (path, method, token, body) => {
    const response = await fetch(origin + '/api/accounts/' + path, { method, body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) } });
    return { status: response.status, data: await response.json() };
  };
  const save = (savedAt, z) => ({ version: 1, location: 'wuse-2', savedAt, player: { x: 0, y: 0, z, yaw: 0 }, economy: {}, vehicles: {} });
  try {
    const { data: { token } } = await call('signup', 'POST', null, {
      username: 'stale_test', password: 'test-only password!', fullName: 'Test Citizen', age: 30, location: 'Abuja', state: 'FCT' });
    const now = Date.now();
    assert.equal((await call('save', 'PUT', token, save(now, 9))).status, 200);
    const stale = await call('save', 'PUT', token, save(now - 1, 1));
    assert.equal(stale.status, 409);
    assert.deepEqual(stale.data, { code: 'stale_save', message: 'A newer save of this game is already on the server.', serverSavedAt: now });
    assert.equal((await call('me', 'GET', token)).data.save.player.z, 9);
    assert.equal((await call('save', 'PUT', token, save(now, 9))).status, 200);
    assert.equal((await call('save', 'PUT', token, save(now + 1, 10))).status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
