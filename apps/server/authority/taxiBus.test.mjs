import assert from 'node:assert/strict';
import test from 'node:test';
import { busPose, serviceStart, stepService, stops } from '../../client/src/gameplay/busService.ts';
import { abujaToEstate, abujaYawToEstate } from '../../client/src/world/link/abujaLink.ts';
import { streetPoint, streetYaw } from '../../client/src/world/streetlife/layout.ts';
import { estateBusAt, estateBusSensor } from './taxiBus.mjs';
import { accessPose, clearBusSpawn, planTaxi, simulate, spawnClear, spec } from './taxiMotion.mjs';
import { onEstateLeg, trafficWorld } from './taxiTraffic.mjs';

test('B1 repeats all four ten-second dwells and follows the client route through both turnarounds', () => {
  const reference = serviceStart();
  const seen = [];
  let firstArrival = null;
  for (let i = 0; i < 4000; i++) {
    const waiting = reference.dwell > 0;
    stepService(reference, 0.05, false);
    if (!waiting && reference.dwell > 0) {
      firstArrival ??= i;
      seen.push({ name: stops[reference.next].name, ticks: 0 });
    }
    if (firstArrival === null) continue;
    const seconds = (i - firstArrival) / 20;
    const bus = estateBusAt(seconds);
    const pose = busPose(reference.distance);
    const point = streetPoint(pose.s, pose.u);
    const [x, z] = abujaToEstate(bus.x, bus.z);
    assert.ok(Math.hypot(point.x - x, point.z - z) < 1e-8);
    assert.ok(Math.cos(abujaYawToEstate(bus.yaw) - streetYaw(pose.s) - pose.yaw) > 0.999999);
    assert.equal(bus.speed, reference.speed);
    assert.equal(bus.frame, 'abuja');
    if (seen.length === 5) {
      assert.deepEqual(bus, estateBusAt(0));
      break;
    }
    if (reference.dwell > 0) {
      assert.equal(bus.speed, 0);
      assert.equal(bus.stop, 'bus_stop');
      assert.equal(bus.platform, seen.at(-1).name);
      seen.at(-1).ticks++;
    } else {
      assert.equal(bus.stop, undefined);
    }
  }
  assert.equal(seen.length, 5);
  assert.deepEqual(seen.slice(0, 4), stops.map(({ name }) => ({ name, ticks: 200 })));
});

test('the bus blocks its nose, tail and sides, but not the adjacent lane or a vacated stop', () => {
  const radius = 0.95;
  const sensor = estateBusSensor(0, radius);
  const bus = estateBusAt(0);
  const sin = Math.sin(bus.yaw), cos = Math.cos(bus.yaw);
  const probe = (along, across) => sensor(bus.x + along * sin + across * cos, bus.z + along * cos - across * sin);
  for (const sign of [-1, 1]) {
    assert.equal(probe(sign * (bus.length / 2 + radius - 0.01), 0)?.stop, 'bus_stop');
    assert.equal(probe(sign * (bus.length / 2 + radius + 0.01), 0), undefined);
    assert.equal(probe(0, sign * (bus.width / 2 + radius - 0.01))?.kind, 'bus');
    assert.equal(probe(0, sign * 3.66), undefined);
  }
  assert.equal(probe(bus.length / 2 + radius * 0.8, bus.width / 2 + radius * 0.8), undefined);
  assert.equal(estateBusSensor(15, radius)(bus.x, bus.z), undefined);
});

test('clock samples are immutable and replayable; malformed timestamps and probes fail closed', () => {
  const at = 1_797_900_123.625;
  const bus = estateBusAt(at);
  assert.throws(() => { bus.speed = 999; }, TypeError);
  estateBusAt(at + 123456);
  assert.deepEqual(estateBusAt(at), bus);
  for (const value of [NaN, Infinity, -1, '1', null, Number.MAX_VALUE])
    assert.throws(() => estateBusAt(value), /invalid_estate_bus_clock/);
  for (const radius of [NaN, Infinity, -1, 0, '1'])
    assert.throws(() => estateBusSensor(at, radius), /invalid_taxi_radius/);
  assert.throws(() => estateBusSensor(at, 1)(Infinity, 0), /invalid_taxi_probe/);
});

test('B1 follows the trusted leg across the gate in either direction, not the Wuse roads underneath', () => {
  const { trip } = planTaxi({ area: 'abuja-estate', x: 0, z: 0 },
    { area: 'wuse-2', x: -1729.54, z: -1295.53 });
  const length = trip.slice(1).reduce((s, [x, z], i) => s + Math.hypot(x - trip[i][0], z - trip[i][1]), 0);
  assert.equal(onEstateLeg(trip, 0, 'wuse-2'), true);
  assert.equal(onEstateLeg(trip, length, 'wuse-2'), false);
  const inbound = trip.toReversed();
  assert.equal(onEstateLeg(inbound, 0, 'abuja-estate'), false);
  assert.equal(onEstateLeg(inbound, length, 'abuja-estate'), true);
  const { x, z } = estateBusAt(0);
  assert.equal(onEstateLeg([[x, z], [x + 10, z]], 0, 'wuse-2'), false);
});

test('default B1 rejects unsafe spawn and doors; an external traffic provider does not get a second bus', () => {
  const { x, z, yaw } = estateBusAt(0);
  const m = { ride_id: 'doors', car: { x, z, yaw, speed: 0 }, progress: { s: 0 } };
  const hosted = trafficWorld(m, false);
  assert.equal(hosted.sensor(x, z), undefined);
  assert.ok(spawnClear(m.car, hosted.sensor));
  const estate = trafficWorld(m, false, 0);
  assert.equal(spawnClear(m.car, estate.sensor), false);
  for (const exit of [true, false]) {
    assert.equal(accessPose(m.car, exit, hosted.sensor).area, 'abuja-estate');
    assert.throws(() => accessPose(m.car, exit, estate.sensor), /blocked_door/);
  }
});

test('a W201 waits beyond the stall timeout at Estate Close then follows B1 as it departs', () => {
  const bus = estateBusAt(0);
  const point = d => [bus.x + Math.sin(bus.yaw) * d, bus.z + Math.cos(bus.yaw) * d];
  const path = [point(-11), point(15)];
  const [x, z] = path[0];
  const m = { ride_id: 'B1', car: { x, z, speed: 0, steer: 0, yaw: bus.yaw }, progress: { s: 0 } };
  for (let time = 0; time < 25 && !m.progress.arrived; time++) {
    const world = trafficWorld(m, false, time);
    m.progress = simulate(path, m.car, m.progress, 60, world.sensor, time, world.step);
    assert.equal(m.progress.blocked, undefined);
    if (time < 10) {
      assert.equal(m.progress.hold, 'bus_stop');
      assert.equal(m.progress.obstruction.kind, 'bus');
      assert.ok(m.progress.s < 1);
    }
  }
  assert.ok(m.progress.arrived);
});
test('scheduled B1 never overlaps a new Estate pickup; parked blockers still fail closed', () => {
  const plan = planTaxi({area:'abuja-estate',x:-7.606047,z:-3.47727},
    {area:'wuse-2',x:-1729.54,z:-1295.53});
  let conflicts = 0;
  for (let t=0; t<300; t+=0.25) {
    const bus = estateBusSensor(t,spec.width/2);
    const start = clearBusSpawn(plan,()=>false,bus);
    if (!spawnClear(plan.car,bus)) {
      conflicts++;
      assert.ok(start.approach.length < plan.approach.length);
      assert.deepEqual(start.approach.at(-1),plan.approach.at(-1));
    }
    assert.ok(spawnClear(start.car,bus));
    assert.equal(start.trip,plan.trip);
  }
  assert.ok(conflicts>0);
  assert.throws(()=>clearBusSpawn(plan,()=>true,estateBusSensor(0,1)),/blocked_spawn/);
});
