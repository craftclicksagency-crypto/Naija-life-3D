/**
 * Roadmap M3 (DB-05C.3 to C.5, server side): the taxi on the live game server, over HTTP, as a client would use it
 * (docs/TAXI_SERVER_M3.md). The worker is driven by hand here (runBatch, with the car's clock rewound as Crusher's
 * tests do), so each step can be checked.
 *
 *   PG_TEST_URL=... node --test tools/reconcile/taxi/taxiServer.test.mjs
 *
 * The full ride and the reconnect refund need a real PostgreSQL server: a fare is only ever taken in
 * naija_disposable / test_<hex> (testkit.disposableDb). The charging lock and the position rules run on PGlite too.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresAccountHandler } from '../../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../../apps/server/game/actions.mjs';
import { runBatch } from '../../../apps/server/game/taxi/rides.mjs';
import { taxiQuote } from '../../../packages/shared/src/transport.ts';
import { toAbuja } from '../../../apps/client/src/world/link/abujaNetwork.ts';
import { closeAll, disposableDb, liteDb, serve, skipLite, skipReal } from '../testkit.mjs';

after(closeAll);
const STARTER = 25000;
const ORIGIN = { districtId: 'wuse-2', x: -1802.25, z: -1020.27 };
const DEST = { area: 'wuse-2', x: -1699.22, z: -1174.42 };
let serial = 0;

async function gameServer(db, taxi) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER });
  const game = createGameHandler({ db, taxi });
  await game.ready();
  const handler = (req, res, next) => accounts(req, res, () => game(req, res, next));
  handler.close = () => { accounts.close?.(); game.close(); };
  return serve(handler);
}

async function player(call, db) {
  const { data, status } = await call('/api/accounts/signup', { method: 'POST',
    body: { username: 'rider_' + (++serial), password: 'test-only password!', fullName: 'Test Rider', age: 30, location: 'Abuja', state: 'FCT' } });
  assert.equal(status, 201);
  const { token, account } = data;
  const id = account.id;
  let n = 0;
  const act = (kind, params = {}, requestKey = kind.replace('.', '-') + '-' + id.slice(-8) + '-' + (++n)) =>
    call('/api/game/actions', { method: 'POST', token, body: { requestKey, kind, params } });
  // a fixture clock: the last accepted move is `seconds` ago, so a walk of that long is allowed
  const later = (seconds) => db.query("UPDATE player_worlds SET moved_at = clock_timestamp() - $2 * interval '1 second' WHERE account_id = $1", [id, seconds]);
  const at = (body) => call('/api/game/position', { method: 'POST', token, body });
  const taxi = async () => (await call('/api/game/taxi', { token })).data;
  return { id, token, act, later, at, taxi };
}

const wallet = async (db, id) => Number((await db.query('SELECT wallet FROM accounts WHERE id = $1', [id])).rows[0].wallet);
const motion = async (db, ride) => (await db.query('SELECT * FROM taxi_motion WHERE ride_id = $1', [ride])).rows[0];
const phaseOf = async (db, ride) => (await db.query('SELECT phase FROM taxi_rides WHERE id = $1', [ride])).rows[0].phase;
async function balanced(db) {
  const { rows } = await db.query(`SELECT a.wallet::bigint = coalesce(sum(t.amount), 0) AS ok FROM accounts a
    LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.ok);
}

/** The worker, by hand, until the ride's car reaches `leg` (or the ride `phase`). Real time passes while it stands. */
async function drive(db, ride, until, limit = 400) {
  for (let n = 0; n < limit; n++) {
    const m = await motion(db, ride);
    if (m.leg === until || (await phaseOf(db, ride)) === until) return m;
    const still = m.leg === 'blocked' || m.progress.hold === 'signal'
      || (['approach', 'trip'].includes(m.leg) && Math.abs(m.car.speed) < 0.05 && (m.progress.idle ?? 0) > 0);
    if (still) await new Promise((done) => setTimeout(done, 1000));
    await db.query("UPDATE taxi_motion SET tick_at = clock_timestamp() - $2 * interval '1 second' WHERE ride_id = $1",
      [ride, m.leg === 'blocked' ? m.progress.recovery.cooldown : still ? 1 : 2]);
    await runBatch(db);
  }
  assert.fail('the car did not reach ' + until);
}

/** Signs up, stands at ORIGIN, asks for a fare and a car, and waits for it at the kerb. */
async function rideToPickup(call, db) {
  const p = await player(call, db);
  assert.equal((await p.at(ORIGIN)).status, 200);
  const quoted = await p.act('taxi.quote', { destination: DEST });
  assert.equal(quoted.status, 200, JSON.stringify(quoted.data));
  const { rideId, fare, routeM } = quoted.data.result;
  assert.equal(fare, taxiQuote(routeM).fare);
  assert.ok(fare >= 600);
  const requested = await p.act('taxi.request', { rideId });
  assert.equal(requested.status, 200, JSON.stringify(requested.data));
  assert.equal(requested.data.result.phase, 'dispatched');
  await drive(db, rideId, 'waiting');
  return { p, rideId, fare };
}

/** Walks the player to `to` (district-local), in legal steps. */
async function walkTo(p, to) {
  await p.later(10);
  const moved = await p.at({ districtId: to.area, x: to.x, z: to.z });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
}

test('without the taxi switched on: no taxi, and the action is a stored refusal', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db, null);
  const p = await player(call, db);
  assert.deepEqual(await p.taxi(), { available: false, ride: null });
  const quoted = await p.act('taxi.quote', { destination: DEST }, 'quote-taxi-off-1');
  assert.equal(quoted.status, 422);
  assert.equal(quoted.data.reason, 'taxi_unavailable');
  assert.equal((await p.act('taxi.quote', { destination: DEST }, 'quote-taxi-off-1')).data.replayed, true);
});

test('position: placed once, then no faster than a car, never a 60 m jump, continuous through the estate gate', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db, null);
  const p = await player(call, db);
  for (const bad of [{ districtId: 'lagos', x: 0, z: 0 }, { districtId: 'wuse-2', x: Number.NaN, z: 0 },
    { districtId: 'wuse-2', x: 0, z: 0, speed: 99 }, { districtId: 'wuse-2', x: 1e6, z: 0 }]) {
    assert.equal((await p.at(bad)).status, 400, JSON.stringify(bad));
  }
  const first = await p.at(ORIGIN);
  assert.equal(first.status, 200);
  assert.equal(first.data.jumped, true); // the first report places the player
  const tooFast = await p.at({ ...ORIGIN, x: ORIGIN.x + 20 });
  assert.equal(tooFast.status, 409);
  assert.equal(tooFast.data.code, 'movement_rejected');
  assert.deepEqual([tooFast.data.accepted.x, tooFast.data.accepted.z], [ORIGIN.x, ORIGIN.z]);
  await p.later(5);
  assert.equal((await p.at({ ...ORIGIN, x: ORIGIN.x + 20 })).status, 200);
  await p.later(10);
  assert.equal((await p.at({ ...ORIGIN, x: ORIGIN.x + 81 })).data.code, 'movement_rejected'); // 61 m: never in one move
  const jump = await p.at({ districtId: 'wuse-2', x: 100, z: 100, jump: true });
  assert.equal(jump.data.jumped, true);
  // three metres across the estate gate: the estate's local (0, 0) is beside a Wuse II point in the shared frame
  const [ax, az] = toAbuja('abuja-estate', 0, 0);
  assert.equal((await p.at({ districtId: 'wuse-2', x: ax + 3, z: az, jump: true })).status, 200);
  await p.later(1);
  const crossed = await p.at({ districtId: 'abuja-estate', x: 0, z: 0 });
  assert.equal(crossed.status, 200, JSON.stringify(crossed.data));
  assert.equal(crossed.data.jumped, false);
});

test('charging stays off outside a disposable test schema: boarding is refused and nothing is kept', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db, { worker: false });
  const { p, rideId } = await rideToPickup(call, db);
  const before = await wallet(db, p.id);
  const { door } = (await p.taxi()).ride;
  await walkTo(p, door);
  const boarded = await p.act('taxi.board', { rideId });
  assert.equal(boarded.status, 422);
  assert.equal(boarded.data.reason, 'charging_disabled');
  assert.equal(await wallet(db, p.id), before);
  const m = await motion(db, rideId);
  assert.equal(m.leg, 'waiting'); // the seat reservation rolled back with the refused fare
  assert.equal(m.passenger_id, null);
  assert.equal((await db.query('SELECT 1 FROM taxi_settlements')).rows.length, 0);
  const cancelled = await p.act('taxi.cancel', { rideId });
  assert.equal(cancelled.data.result.phase, 'cancelled');
  assert.equal((await motion(db, rideId)).leg, 'closed');
  assert.equal(await wallet(db, p.id), before);
});

test('a full ride over HTTP: consent, a visible driver, no move before boarding, one fare, out at the destination', { skip: skipReal }, async () => {
  const { db } = await disposableDb();
  const call = await gameServer(db, { worker: false });
  const { p, rideId, fare } = await rideToPickup(call, db);
  const view = await p.taxi();
  assert.equal(view.ride.phase, 'waiting');
  assert.equal(view.ride.car.model, 'w201_1982');
  assert.deepEqual(view.ride.car.driver.seat, 'driver');
  assert.equal(view.ride.car.driver.visible, true);
  assert.equal(view.ride.car.passengerSeated, false);
  // someone else cannot get into this car or call it off
  const other = await player(call, db);
  assert.equal((await other.act('taxi.board', { rideId })).data.reason, 'unknown_ride');
  assert.equal((await other.act('taxi.cancel', { rideId })).data.reason, 'unknown_ride');
  // the car waits at the kerb: however long the worker runs, it does not move off before the passenger is in
  const parked = await motion(db, rideId);
  for (let n = 0; n < 5; n++) {
    await db.query("UPDATE taxi_motion SET tick_at = clock_timestamp() - interval '2 seconds' WHERE ride_id = $1", [rideId]);
    await runBatch(db);
  }
  const still = await motion(db, rideId);
  assert.equal(still.leg, 'waiting');
  assert.deepEqual([still.car.x, still.car.z], [parked.car.x, parked.car.z]);
  // not at the door: refused, nothing taken
  const start = await wallet(db, p.id);
  const door = view.ride.door;
  await walkTo(p, { area: door.area, x: door.x + 6, z: door.z });
  const far = await p.act('taxi.board', { rideId });
  assert.equal(far.data.reason, 'invalid_boarding');
  assert.equal(await wallet(db, p.id), start);
  assert.equal(await p.at({ districtId: door.area, x: 0, z: 0, jump: true }).then((r) => r.data.code), 'ride_active');
  // at the door: in, and the fare taken once
  await walkTo(p, door);
  const key = 'board-' + rideId.slice(0, 8);
  const boarded = await p.act('taxi.board', { rideId }, key);
  assert.equal(boarded.status, 200, JSON.stringify(boarded.data));
  assert.equal(boarded.data.result.phase, 'paid');
  assert.equal(boarded.data.result.fare, fare);
  assert.equal(await wallet(db, p.id), start - fare);
  assert.equal((await p.act('taxi.board', { rideId }, key)).data.replayed, true);
  assert.equal((await p.act('taxi.board', { rideId })).data.result.phase, 'paid'); // a second request, no second fare
  assert.equal(await wallet(db, p.id), start - fare);
  assert.equal((await db.query("SELECT 1 FROM wallet_transactions WHERE id = $1", ['tx_taxi_' + rideId])).rows.length, 1);
  assert.equal((await p.act('taxi.cancel', { rideId })).data.reason, 'ride_paid');
  assert.equal((await p.at({ districtId: door.area, x: door.x + 1, z: door.z })).data.code, 'ride_active');
  const inCar = await p.taxi();
  assert.equal(inCar.ride.car.passengerSeated, true);
  assert.equal(inCar.ride.car.leg, 'trip');
  // the ride, by the worker alone, to the destination
  await drive(db, rideId, 'completed');
  const done = await p.taxi();
  assert.equal(done.ride.phase, 'completed');
  const { rows: [w] } = await db.query('SELECT district, x, z FROM player_worlds WHERE account_id = $1', [p.id]);
  const [wx, wz] = toAbuja(w.district, w.x, w.z);
  assert.ok(Math.hypot(wx - DEST.x, wz - DEST.z) <= 40, 'the passenger steps out near the destination');
  assert.equal(await wallet(db, p.id), start - fare);
  assert.equal((await db.query("SELECT status FROM taxi_settlements WHERE ride_id = $1", [rideId])).rows[0].status, 'completed');
  assert.ok(await balanced(db));
});

test('reconnect: a ride whose driver was lost is closed on the next look, and a paid one refunded exactly once', { skip: skipReal }, async () => {
  const { db } = await disposableDb();
  const call = await gameServer(db, { worker: false });
  // called off before the car came: cancelled, no money
  const early = await player(call, db);
  await early.at(ORIGIN);
  const q = (await early.act('taxi.quote', { destination: DEST })).data.result;
  assert.equal((await early.act('taxi.cancel', { rideId: q.rideId })).data.result.phase, 'cancelled');
  // a paid ride whose worker stopped
  const { p, rideId, fare } = await rideToPickup(call, db);
  const start = await wallet(db, p.id);
  await walkTo(p, (await p.taxi()).ride.door);
  assert.equal((await p.act('taxi.board', { rideId })).data.result.phase, 'paid');
  assert.equal(await wallet(db, p.id), start - fare);
  assert.equal((await p.taxi()).recovered, null); // still within the driver's lease
  await db.query("UPDATE taxi_rides SET updated_at = clock_timestamp() - interval '3 minutes' WHERE id = $1", [rideId]);
  const [a, b] = await Promise.all([p.taxi(), p.taxi()]);
  assert.deepEqual([a.recovered, b.recovered].sort(), [null, 'refunded']); // two devices at once: one refund
  assert.equal((await p.taxi()).ride.phase, 'refunded');
  assert.equal(await wallet(db, p.id), start);
  assert.equal((await db.query('SELECT 1 FROM wallet_transactions WHERE id = $1', ['tx_taxi_refund_' + rideId])).rows.length, 1);
  assert.equal((await motion(db, rideId)).leg, 'closed');
  assert.ok(await balanced(db));
});
