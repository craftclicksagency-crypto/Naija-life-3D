import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTaxiPreview } from '../../apps/client/src/dev/taxiPreview.ts';

const idle = { ok: true, balance: 25_000, ride: null };
const quote = { ok: true, rideId: 'ride-a', quote: { fare: 700, minutes: 5, routeM: 1800 } };
const motion = {
  vehicleId: 'car-a', model: 'w201_1982', leg: 'approach', frame: 'abuja',
  revision: '9007199254740993', x: 1, z: 2, yaw: 0, speed: 3,
};
const ride = { id: quote.rideId, phase: 'dispatched', fare: 700, motion };
const active = { ...idle, ride };
const session = () => ({ ok: true, token: crypto.randomUUID(), account: {} });

function fixture(...responses: unknown[]) {
  const calls: Array<{ path: string; headers: Headers; body: Record<string, string> }> = [];
  const client = createTaxiPreview(async (url, options) => {
    const path = String(url).replace('http://127.0.0.1:18787/preview/v1/', '');
    calls.push({ path, headers: new Headers(options?.headers), body: JSON.parse(String(options?.body ?? '{}')) });
    const result = responses.shift();
    if (result instanceof Error) throw result;
    if (result instanceof Response) return result;
    return Response.json(result);
  });
  return { client, calls };
}

test('test account and quote require a separate dispatch click; retry reuses the key and never sends money or pose', async () => {
  const auth = session();
  const { client, calls } = fixture(auth, idle, new Error('lost quote'), quote, active, idle);
  await client.connect();
  assert.match(calls[0].body.email, /^taxi-[a-f0-9-]+@test\.invalid$/);
  assert.equal(calls[0].headers.has('Authorization'), false);
  assert.equal(calls[1].headers.get('Authorization'), 'Bearer ' + auth.token);
  assert.ok(!JSON.stringify(client.snapshot()).includes(auth.token));
  await client.quote();
  assert.equal(client.snapshot().error, 'lost quote');
  await client.quote();
  assert.ok(calls[2].headers.get('Idempotency-Key'));
  assert.equal(calls[2].headers.get('Idempotency-Key'), calls[3].headers.get('Idempotency-Key'));
  assert.deepEqual(calls[3].body, { area: 'wuse-2', x: -1729.54, z: -1295.53 });
  assert.equal(client.snapshot().estimate?.fare, 700);
  assert.equal(client.snapshot().ride, null);
  assert.equal(calls.length, 4);
  await Promise.all([client.dispatch(), client.dispatch()]);
  assert.deepEqual(calls[4].body, { rideId: ride.id });
  assert.deepEqual(client.snapshot().ride, ride);
  await client.cancel();
  assert.deepEqual(calls[5].body, { rideId: ride.id });
  assert.deepEqual(calls.map(c => c.path), [
    'accounts/register', 'taxi/active', 'taxi/quote', 'taxi/quote', 'taxi/dispatch', 'taxi/cancel',
  ]);
  assert.equal(client.snapshot().ride, null);
  assert.equal(client.snapshot().balance, idle.balance);
});

test('uncertain dispatch requires an active read; resumed vehicle cannot regress revision or cross coordinate frames', async () => {
  const snapshot = (delta: object) => ({ ...active, ride: { ...ride, motion: { ...motion, ...delta } } });
  const { client, calls } = fixture(session(), idle, quote, new Error('lost dispatch'), active,
    snapshot({ revision: '9007199254740992' }), snapshot({ frame: 'estate' }),
    snapshot({ vehicleId: 'car-b' }), snapshot({ revision: '9007199254740994', x: 8 }));
  await client.connect();
  await client.quote();
  await client.dispatch();
  await client.dispatch();
  await client.quote();
  assert.equal(calls.length, 4);
  assert.equal(client.snapshot().balance, null);
  await client.refresh();
  for (let i = 0; i < 3; i++) {
    await client.refresh();
    assert.ok(client.snapshot().error);
    assert.deepEqual(client.snapshot().ride, ride);
  }
  await client.refresh();
  assert.equal(client.snapshot().ride?.motion?.x, 8);
  assert.equal(client.snapshot().error, '');
});

test('logout, resume and expiry discard local authority without cancelling or charging a passenger', async () => {
  const next = session();
  const { client, calls } = fixture(session(), active, { ok: true }, next, active,
    Response.json({ ok: false, error: 'expired', message: 'Sign in again.' }, { status: 401 }));
  await client.connect();
  await client.disconnect();
  assert.equal(client.snapshot().ride, null);
  assert.equal(client.snapshot().balance, null);
  await client.connect();
  assert.equal(calls[3].path, 'accounts/login');
  assert.deepEqual(calls[3].body, calls[0].body);
  assert.equal(calls[4].headers.get('Authorization'), 'Bearer ' + next.token);
  assert.deepEqual(client.snapshot().ride, ride);
  await client.refresh();
  assert.equal(client.snapshot().connected, false);
  assert.equal(client.snapshot().error, 'Sign in again.');
  assert.equal(client.snapshot().ride, null);
  assert.ok(calls.every(c => !/cancel|pay|board/.test(c.path)));
});
