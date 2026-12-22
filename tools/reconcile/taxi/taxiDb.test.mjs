/**
 * Crusher's two database taxi tests (recovery/db/apps/server/taxiBatch.test.mjs and taxiRecoveryDb.test.mjs), ported
 * to the live server's taxi (apps/server/game/taxi/rides.mjs). What they check is unchanged; only how they reach it
 * changed: the old all-accounts state object became the per-player tables, so the fixtures write accounts,
 * player_worlds and the ledger (through postWallet), and every lifecycle call takes the player lock as the server does.
 * One expectation moved with the map, and says so where it does.
 *
 * Needs a real PostgreSQL server (PG_TEST_URL): fares are only taken in naija_disposable / test_<hex> (disposableDb).
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { ROOT, closeAll, disposableDb, skipReal } from '../testkit.mjs';
import { postWallet } from '../../../apps/server/game/wallet.mjs';
import { assignTaxi, boardTaxi, lockPlayer, recordQuote, rider, runBatch, tickTaxi } from '../../../apps/server/game/taxi/rides.mjs';
import { quoteTaxi } from '../../../apps/server/game/taxi/routing.mjs';
import { planTaxi } from '../../../apps/server/game/taxi/motion.mjs';
import { makeTrafficCar } from '../../../apps/client/src/gameplay/trafficCore.ts';
import { streetPoint } from '../../../apps/client/src/world/streetlife/layout.ts';
import { estateToAbuja } from '../../../apps/client/src/world/link/abujaLink.ts';

after(closeAll);

/** As the server does it: the player's lock, then the ride code, in one transaction. */
const as = (db, owner, work) => db.transaction(async (tx) => { await lockPlayer(tx, owner); return work(tx); });
const assign = (db, id, owner, live) => as(db, owner, (tx) => assignTaxi(tx, id, owner, live));
const board = (db, id, owner, live) => as(db, owner, (tx) => boardTaxi(tx, id, owner, live));
const quote = (db, owner, dest) => as(db, owner, async (tx) => (await recordQuote(tx, await rider(tx, owner), dest)).rideId);

/** Fixture players: an account, a world at `at`, and `wallet` naira credited through the one wallet writer. */
async function players(db, ids, at, wallet) {
  for (const id of ids) {
    await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet) VALUES ($1, $2, 'Fixture', 'disabled', 0)`, [id, id + '@test.invalid']);
    await db.query(`INSERT INTO player_worlds(account_id, district, x, z, moved_at, home) VALUES ($1, $2, $3, $4, clock_timestamp(), '{}')`, [id, at.area, at.x, at.z]);
    if (wallet) await db.transaction((tx) => postWallet(tx, id, { id: 'tx_fixture_' + id, amount: wallet, description: 'fixture' }));
  }
}
/** Every wallet equals the sum of its ledger (the DB lane's reconcile()). */
async function balanced(db) {
  const { rows } = await db.query(`SELECT a.id, a.wallet::bigint AS wallet, coalesce(sum(t.amount), 0)::bigint AS ledger
    FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.wallet === r.ledger);
}

test('32 private-world W201s: one checkpoint per due taxi, no idle rewrites', { skip: skipReal }, async () => {
  const { db } = await disposableDb();
  const origin = { area: 'wuse-2', x: -1802.25, z: -1020.27 };
  const dest = { area: 'wuse-2', x: -1699.22, z: -1174.42 };
  const plan = planTaxi(origin, dest);
  await db.query(`INSERT INTO accounts(id, email, display_name, password_hash, wallet)
    SELECT 'test_' || n, n || '@test.invalid', 'Fixture', 'disabled', 0 FROM generate_series(1, 32) AS n`);
  await db.query(`INSERT INTO player_worlds(account_id, district, x, z, home) SELECT id, 'wuse-2', -1802.25, -1020.27, '{}' FROM accounts`);
  const q = quoteTaxi({ positionDistrict: origin.area, position: origin }, dest);
  await db.query(`INSERT INTO taxi_rides(id, account_id, origin, destination, route_m, fare, phase, driver_id)
    SELECT gen_random_uuid(), id, $1, $2, $3, $4, 'dispatched', gen_random_uuid() FROM accounts`, [origin, dest, q.routeM, q.fare]);
  await db.query(`INSERT INTO taxi_motion(ride_id, account_id, driver_id, vehicle_id, approach, trip, car)
    SELECT id, account_id, driver_id, gen_random_uuid(), $1, $2, $3 FROM taxi_rides`, [JSON.stringify(plan.approach), JSON.stringify(plan.trip), plan.car]);
  const samples = [];
  for (let n = 0; n < 4; n++) {
    await db.query("UPDATE taxi_motion SET tick_at = clock_timestamp() - interval '1 second'");
    const t0 = performance.now();
    assert.equal(await runBatch(db), 32);
    samples.push(Math.round(performance.now() - t0));
    assert.equal((await db.query("SELECT 1 FROM taxi_motion WHERE revision = $1 AND leg = 'approach'", [n + 1])).rowCount, 32);
  }
  await db.query('UPDATE taxi_motion SET tick_at = clock_timestamp()');
  assert.equal(await runBatch(db), 0);
  assert.equal((await db.query('SELECT 1 FROM taxi_motion WHERE revision = 4')).rowCount, 32);
  console.log('32 taxi batch milliseconds', samples);
  const fleet = await db.query("SELECT account_id, progress->'ambient' AS world FROM taxi_motion");
  const agents = fleet.rows.flatMap((row) => row.world.actors);
  assert.ok(agents.some((c) => c.v > 0));
  assert.equal(new Set(fleet.rows.map((row) => row.world.cursor)).size, 32);
  // A stopped vehicle six metres ahead in each isolated world: the default worker, no test callback or browser input.
  await db.query(`INSERT INTO street_vehicles(account_id, vehicle_id, district, x, z, yaw)
    SELECT account_id, 'street-wuse-1', 'wuse-2',
      (car->>'x')::float8 + 6.1 * sin((car->>'yaw')::float8), (car->>'z')::float8 + 6.1 * cos((car->>'yaw')::float8),
      (car->>'yaw')::float8 FROM taxi_motion`);
  const batch = async (seconds) => {
    await db.query("UPDATE taxi_motion SET tick_at = clock_timestamp() - $1 * interval '1 second'", [seconds]);
    const start = performance.now();
    assert.equal(await runBatch(db), 32);
    return performance.now() - start;
  };
  for (let i = 0; i < 10; i++) {
    await batch(1);
    if ((await db.query("SELECT 1 FROM taxi_motion WHERE leg = 'blocked'")).rowCount === 32) break;
  }
  const blocked = await db.query("SELECT account_id, progress, driver_id, vehicle_id FROM taxi_motion WHERE leg = 'blocked'");
  assert.equal(blocked.rowCount, 32);
  assert.ok(blocked.rows.every((r) => r.progress.obstruction.kind === 'street_car'));
  await db.query("DELETE FROM street_vehicles WHERE vehicle_id = 'street-wuse-1'");
  const recoveryMs = await batch(2);
  const resumed = await db.query("SELECT * FROM taxi_motion WHERE leg = 'approach'");
  assert.equal(resumed.rowCount, 32);
  for (const row of resumed.rows) {
    const prev = blocked.rows.find((b) => b.account_id === row.account_id);
    assert.equal(row.driver_id, prev.driver_id);
    assert.equal(row.vehicle_id, prev.vehicle_id);
    assert.ok(row.progress.s > prev.progress.s);
    assert.equal(row.progress.recovery.attempts, 1);
  }
  console.log('traffic metrics', JSON.stringify({ agents: agents.length, recoveryMs, resumed: resumed.rowCount }));
});

test('bounded queue recovery: concurrent private worlds, restart, detour, terminal refund', { skip: skipReal }, async () => {
  const { db, url } = await disposableDb();
  const query = (sql, args) => db.query(sql, args);
  const owners = ['detour', 'refund'];
  const dest = { area: 'wuse-2', x: -1729.54, z: -1295.53 };
  const start = { area: 'wuse-2', x: -1802.25, z: -1020.27 };
  await players(db, [...owners, 'spawn'], start, 5000);
  const rides = [];
  for (const id of [...owners, 'spawn']) rides.push(await quote(db, id, dest));
  const read = async (id) => (await query('SELECT * FROM taxi_motion WHERE ride_id = $1', [id])).rows[0];
  const due = (id, seconds = 1) => query("UPDATE taxi_motion SET tick_at = clock_timestamp() - $2 * interval '1 second' WHERE ride_id = $1", [id, seconds]);
  // A parked private vehicle is read-only even when it obstructs the proposed spawn.
  const spawnRide = rides.pop();
  const { car } = planTaxi(start, dest);
  const vehicle = await query(`INSERT INTO street_vehicles(account_id, vehicle_id, district, x, z, yaw)
    VALUES ($1, 'street-wuse-1', 'wuse-2', $2, $3, $4) RETURNING *`, ['spawn', car.x, car.z, car.yaw]);
  await assert.rejects(assign(db, spawnRide, 'spawn'), /blocked_spawn/);
  assert.deepEqual((await query('SELECT * FROM street_vehicles')).rows, vehicle.rows);
  assert.equal(await read(spawnRide), undefined);
  await Promise.all(rides.map((id, i) => assign(db, id, owners[i])));
  // Moved with the map (22 Dec 2026, M3): on the 37-tile map the planner's nearest upstream vertex gives a 41.6 m
  // approach here, so six one-second batches no longer reach the pickup. The car must still arrive, within 30.
  for (let n = 0; n < 30; n++) {
    await Promise.all(rides.map((id) => due(id)));
    await runBatch(db);
    if ((await Promise.all(rides.map(read))).every((m) => m.leg === 'waiting')) break;
  }
  for (const [i, id] of rides.entries()) {
    const m = await read(id);
    assert.equal(m.leg, 'waiting');
    const { door } = (await query('SELECT door FROM taxi_rides WHERE id = $1', [id])).rows[0];
    await query('UPDATE player_worlds SET x = $1, z = $2 WHERE account_id = $3', [door.x, door.z, owners[i]]);
    const bus = makeTrafficCar('traffic_2', { length: 11, width: 2.5, wheelBase: 5, maxSteer: 0.55 }, m.trip, [], 8);
    bus.s = 0;
    await assert.rejects(board(db, id, owners[i], () => [bus]), /blocked_door/);
    assert.equal((await read(id)).passenger_id, null);
    await board(db, id, owners[i]);
  }
  const jam = () => ({ kind: 'bus', speed: 0 });
  const [detour, refund] = rides;
  const motion = await read(detour);
  const leader = makeTrafficCar('traffic_1', { length: 5, width: 2, wheelBase: 3, maxSteer: 0.55 }, motion.trip, [], 8);
  leader.reason = 'signal';
  await due(detour);
  await runBatch(db, (owner) => (owner === 'detour' ? [leader] : []));
  assert.equal((await read(detour)).progress.hold, 'signal');
  assert.equal((await read(refund)).progress.hold, undefined);
  leader.reason = 'free';
  for (const serviceStop of ['bus_stop', 'pickup']) {
    await due(detour);
    await runBatch(db, (owner) => (owner === 'detour' ? [{ ...leader, serviceStop }] : []));
    assert.equal((await read(detour)).progress.hold, serviceStop);
  }
  // The standalone scheduler's real database feed, without a sensor override.
  const ahead = motion.trip.find(([x, z]) => Math.hypot(x - motion.car.x, z - motion.car.z) > 7);
  await query(`INSERT INTO street_vehicles(account_id, vehicle_id, district, x, z, yaw) VALUES ('detour', 'street-wuse-2', 'wuse-2', $1, $2, 0)`, ahead);
  await due(detour);
  await runBatch(db);
  const observed = await read(detour);
  assert.equal(observed.progress.traffic.cars[0].id, 'street-wuse-2');
  assert.equal(observed.progress.obstruction.kind, 'street_car');
  assert.equal((await read(refund)).progress.traffic, undefined);
  await query("DELETE FROM street_vehicles WHERE account_id = 'detour' AND vehicle_id = 'street-wuse-2'");
  // A junction hold interrupts the prior stationary interval; a genuine jam gets the whole eight seconds first.
  leader.reason = 'yield';
  await due(detour);
  await runBatch(db, (owner) => (owner === 'detour' ? [leader] : []));
  assert.equal((await read(detour)).progress.hold, 'junction');
  assert.equal((await read(detour)).progress.idle, 0);
  const wait = async (id, n) => {
    for (let k = 0; k < n; k++) {
      const m = await read(id);
      await due(id, m.leg === 'blocked' ? m.progress.recovery.cooldown : 1);
      await tickTaxi(db, id, jam);
    }
  };
  await Promise.all(rides.map((id) => wait(id, 8)));
  const before = await read(detour);
  assert.equal(before.leg, 'blocked');
  assert.equal(await tickTaxi(db, detour, jam), 'blocked');
  assert.equal((await read(detour)).revision, before.revision);
  await due(detour, 2);
  // A separate process (a server restart) continues the same car with the same driver.
  const rides_ = pathToFileURL(join(ROOT, 'apps/server/game/taxi/rides.mjs')).href;
  const testkit = pathToFileURL(join(ROOT, 'tools/reconcile/testkit.mjs')).href;
  await promisify(execFile)(process.execPath, ['--input-type=module', '-e',
    `import {pg} from '${testkit}';import {pgDatabase} from '${pathToFileURL(join(ROOT, 'apps/server/accountsPostgres.mjs')).href}';`
    + `import {tickTaxi} from '${rides_}';const pool=new pg.Pool({connectionString:process.argv[1]});`
    + `try{await tickTaxi(pgDatabase(pool),process.argv[2],()=>({kind:'bus'}))}finally{await pool.end()}`, url, detour]);
  const restart = await read(detour);
  assert.equal(restart.progress.recovery.attempts, 1);
  assert.equal(restart.driver_id, before.driver_id);
  assert.equal(restart.vehicle_id, before.vehicle_id);
  await wait(detour, 7);
  const [x, z] = before.trip[25];
  const obstruction = (a, b) => Math.hypot(a - x, b - z) < 4;
  await due(detour, 4);
  const planningStart = performance.now();
  assert.equal(await tickTaxi(db, detour, obstruction), 'trip');
  const replanMs = performance.now() - planningStart;
  const result = await read(detour);
  assert.equal(result.progress.recovery.detours, 1);
  assert.ok(result.progress.s > 0);
  for (let i = 0; i < 90; i++) {
    await due(detour, 2);
    if (await tickTaxi(db, detour, obstruction) === 'completed') break;
  }
  assert.equal(await tickTaxi(db, detour), 'completed');
  await wait(refund, 24);
  const final = await read(refund);
  assert.equal(final.progress.recovery.attempts, 3);
  assert.equal(final.progress.recovery.replans, 1);
  assert.equal(final.progress.recovery.detours, 0);
  await due(refund, 16);
  const refundStart = performance.now();
  assert.deepEqual(await Promise.all([tickTaxi(db, refund, jam), tickTaxi(db, refund, jam)]), ['refunded', 'refunded']);
  console.log('recovery wall ms', JSON.stringify({ replanMs, concurrentRefundMs: performance.now() - refundStart }));
  assert.equal((await query("SELECT * FROM wallet_transactions WHERE account_id = 'refund' AND description = 'Taxi refund'")).rowCount, 1);
  assert.equal(Number((await query("SELECT wallet FROM accounts WHERE id = 'refund'")).rows[0].wallet), 5000);
  // Iya Bisi's map entrance (restaurant anchor and estatePlaces sidewalk), both ways across the estate gate.
  const kitchen = streetPoint(24, 4.6);
  const [kx, kz] = estateToAbuja(kitchen.x, kitchen.z);
  for (const [district, px, pz, target] of [
    ['wuse-2', -1671.94, -1245.30, { area: 'abuja-estate', x: kx, z: kz }],
    ['abuja-estate', 0, 0, dest],
  ]) {
    await query('UPDATE player_worlds SET district = $1, x = $2, z = $3 WHERE account_id = $4', [district, px, pz, 'detour']);
    const ride = await quote(db, 'detour', target);
    await assign(db, ride, 'detour');
    let phase;
    const began = performance.now();
    // Moved with the map (22 Dec 2026, M3): the estate stands inside Wuse II now and these crossings are kilometres
    // long, so the 120-tick bound (240 simulated seconds) became 600 ticks. Each tick is still two seconds.
    // The server times traffic lights by the database clock (tick_at), so they change with real time. A rewound tick
    // simulates 2 s while hardly any real time passes, which would hold a red light, and the queue behind it, for
    // ever. So whenever the car stands still (at a light, in a queue, or waiting out a recovery cooldown) one real
    // second passes for each simulated one, as in play; moving stretches stay accelerated.
    for (let n = 0; n < 600 && phase !== 'completed'; n++) {
      const m = await read(ride);
      const still = m && (m.leg === 'blocked' || m.progress.hold === 'signal'
        || (['approach', 'trip'].includes(m.leg) && Math.abs(m.car.speed) < 0.05 && (m.progress.idle ?? 0) > 0));
      if (still) await new Promise((done) => setTimeout(done, 1000));
      await due(ride, m?.leg === 'blocked' ? m.progress.recovery.cooldown : still ? 1 : 2);
      phase = await tickTaxi(db, ride);
      if (phase === 'waiting') {
        const { door } = (await query('SELECT door FROM taxi_rides WHERE id = $1', [ride])).rows[0];
        assert.equal(door.area, district);
        await query("UPDATE player_worlds SET x = $1, z = $2 WHERE account_id = 'detour'", [door.x, door.z]);
        await board(db, ride, 'detour');
      }
    }
    assert.equal(phase, 'completed');
    assert.equal((await read(ride)).passenger_id, null);
    assert.equal((await query("SELECT district FROM player_worlds WHERE account_id = 'detour'")).rows[0].district, target.area);
    console.log('crossing', district, target.area, 'accelerated ms', performance.now() - began);
  }
  await query("UPDATE player_worlds SET district = 'wuse-2', x = -1802.25, z = -1020.27 WHERE account_id = 'refund'");
  // A broken junction producer must not renew an immobile ride forever.
  const queued = await quote(db, 'refund', dest);
  await assign(db, queued, 'refund');
  const endless = () => ({ kind: 'traffic_1', stop: 'junction', speed: 0 });
  for (let attempt = 0; attempt <= 3; attempt++) {
    for (let i = 0; i < 32; i++) {
      const m = await read(queued);
      await due(queued, m.leg === 'blocked' ? m.progress.recovery.cooldown : 2);
      if (await tickTaxi(db, queued, endless) === 'blocked') break;
    }
    const held = await read(queued);
    assert.equal(held.progress.blocked.reason, 'queue_timeout');
    assert.equal(held.progress.recovery.attempts, attempt);
    assert.ok(held.progress.blocked.seconds >= 60);
  }
  await due(queued, 16);
  assert.equal(await tickTaxi(db, queued, endless), 'cancelled');
  assert.equal(Number((await query("SELECT wallet FROM accounts WHERE id = 'refund'")).rows[0].wallet), 5000);
  assert.ok(await balanced(db));
  assert.deepEqual((await query('SELECT * FROM street_vehicles')).rows, vehicle.rows);
});
