/**
 * A taxi behind traffic that is not going anywhere (autoDrive.ts `standstill`): the passenger is not left sitting there. It
 * backs up to let the others out, goes round them when the other lane is empty, and otherwise gives up in good time (the ride is then
 * re-routed once, and refunded: taxiDriver.ts). At a red light it simply waits. On a made-up straight two-way road, 8 m wide.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoDriver, TAXI_PICKUP, TAXI_RIDE, type AutoDriveOptions } from '../../apps/client/src/gameplay/autoDrive.ts';
import { stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';
import fs from 'node:fs';
import { fleetSpec, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';

const F = fleetSpec((JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/vehicles/fleetManifest.json', import.meta.url), 'utf8')) as Record<string, FleetManifestEntry>).w201_1982)!;
const SPEC = { length: F.collision.length, width: F.collision.width, wheelBase: F.wheelBase, ...F.driving };
/** The road runs along +z; right of travel is −x: the taxi's lane is x = −2, the other lane x = 2. */
const LANE = -2, OTHER = 2, END = 220, AT = 100;
const onRoad = (x: number, z: number) => Math.abs(x) <= 4 && z > -20 && z < END + 20;
type Box = { x: number; z: number; w?: number; l?: number };
interface Seen { t: number; car: CarState; nose: number }
function drive(opts: AutoDriveOptions, fps: number, traffic: (s: Seen) => Box[], red?: (t: number) => number | null, limit = 200) {
  const path: [number, number][] = []; for (let z = 0; z <= END; z += 2) path.push([LANE, z]);
  const d = new AutoDriver(path, SPEC, opts), car: CarState = { x: LANE, z: 0, yaw: 0, speed: 0, steer: 0 }, dt = 1 / fps;
  const log = { t: 0, hits: 0, passed: false, backed: 0, stopped: 0, minBehind: Infinity };
  let was = '', boxes: Box[] = [];
  const dist = (x: number, z: number, b: Box) => Math.hypot(Math.max(0, Math.abs(x - b.x) - (b.w ?? 1.9) / 2), Math.max(0, Math.abs(z - b.z) - (b.l ?? 4.5) / 2));
  const free = (x: number, z: number, r = SPEC.width / 2) => boxes.every((b) => dist(x, z, b) >= r);
  for (; log.t < limit; log.t += dt) {
    boxes = traffic({ t: log.t, car, nose: car.z + SPEC.length / 2 });
    const input = d.update(car, dt, {
      onRoad, isFree: free, soft: (x, z) => !free(x, z, SPEC.width / 2 + 0.3),
      stopLine: (f, _h, _s, range) => { const at = red?.(log.t) ?? null; if (at === null) return null; const q = at - f[1]; return q > -1 && q < range ? q : null; },
    });
    stepCar(car, input, dt, SPEC, { drivable: onRoad, resolve: () => false });
    for (const k of [-1, -0.5, 0, 0.5, 1]) { const a = (SPEC.length / 2 - SPEC.width / 2) * k; if (!free(car.x + Math.sin(car.yaw) * a, car.z + Math.cos(car.yaw) * a, SPEC.width / 2 - 0.05)) { log.hits++; break; } }
    if (d.activity === 'passing') log.passed = true;
    if (d.activity === 'backing' && was !== 'backing') log.backed++;
    was = d.activity;
    if (Math.abs(car.speed) < 0.05) log.stopped += dt;
    if (d.status !== 'driving' && Math.abs(car.speed) < 0.05) break;
  }
  return { d, car, log };
}
const each = (f: (opts: AutoDriveOptions, fps: number, at: string) => void) => { for (const [name, o] of [['ride', TAXI_RIDE], ['pickup', TAXI_PICKUP]] as const) for (const fps of [60, 15]) f(o, fps, `${name} at ${fps} fps`); };

test('a car that stands in the lane is passed when the other lane is empty', () => each((o, fps, at) => {
  const { d, log } = drive(o, fps, () => [{ x: LANE, z: AT }]);
  assert.equal(d.status, 'arrived', `${at}: ${d.status} ${d.message}`);
  assert.equal(log.hits, 0, at); assert.ok(log.passed, at); assert.ok(log.stopped < 20, `${at}: stood ${log.stopped.toFixed(1)} s`);
}));

test('it does not pull out while somebody comes the other way', () => each((o, fps, at) => {
  // a stream of cars in the other lane for 25 s, then it is empty
  const { d, log } = drive(o, fps, ({ t }) => [{ x: LANE, z: AT }, ...(t < 25 ? [0, 1, 2, 3, 4, 5].map((i) => ({ x: OTHER, z: END - ((t * 8 + i * 40) % 240) })) : [])]);
  assert.equal(log.hits, 0, at); assert.equal(d.status, 'arrived', `${at}: ${d.status} ${d.message}`); assert.ok(log.t > 25, at);
}));

test('a truck that waits for the taxi gets room: the taxi backs up and the truck goes', () => each((o, fps, at) => {
  // across both lanes; it needs 5 m before its side to swing out
  let gone = 0;
  const { d, log } = drive(o, fps, ({ t, nose }) => { if (!gone && t > 12 && nose < AT - 1.25 - 5 && nose > AT - 20) gone = t; return gone && t > gone + 2 ? [] : [{ x: 0, z: AT, w: 8, l: 2.5 }]; });
  assert.equal(d.status, 'arrived', `${at}: ${d.status} ${d.message}`);
  assert.equal(log.hits, 0, at); assert.ok(log.backed >= 1, `${at}: backed up ${log.backed} times`); assert.ok(log.stopped < 25, `${at}: stood ${log.stopped.toFixed(1)} s`);
}));

test('when nothing helps it gives up in good time, and never backs into the car behind', () => each((o, fps, at) => {
  const wall: Box = { x: 0, z: AT, w: 8, l: 2.5 };
  const open = drive(o, fps, () => [wall]);
  assert.equal(open.d.status, 'blocked', at); assert.equal(open.log.hits, 0, at); assert.ok(open.log.t < 65, `${at}: ${open.log.t.toFixed(1)} s`);
  // a car closes up behind it once it has stopped
  const shut = drive(o, fps, ({ t }) => [wall, ...(t > 16 ? [{ x: LANE, z: AT - 1.25 - 3 - SPEC.length - 1.5 - 2.25 }] : [])]);
  assert.equal(shut.d.status, 'blocked', at); assert.equal(shut.log.hits, 0, at);
}));

test('a jam before a light that keeps changing does not hold it for ever', () => each((o, fps, at) => {
  // red for 20 s, green for 15 s, and nobody moves at green
  const { d, log } = drive(o, fps, () => [{ x: 0, z: AT, w: 8, l: 2.5 }], (t) => (t % 35 < 20 ? AT + 30 : null), 400);
  assert.equal(d.status, 'blocked', at); assert.equal(log.hits, 0, at); assert.ok(log.t < 150, `${at}: ${log.t.toFixed(0)} s`);
}));

test('on a bend it backs up along its lane, not straight off it', () => each((o, fps, at) => {
  for (const side of [1, -1]) {
    // a bend of 20 m radius, blocked 40 m along it
    const path: [number, number][] = []; for (let a = 0; a <= 3; a += 0.1) path.push([side * 20 * (1 - Math.cos(a)), 20 * Math.sin(a)]);
    const d = new AutoDriver(path, SPEC, o), car: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 }, wall = d.at(40).p;
    const off = () => Math.abs(Math.hypot(car.x - side * 20, car.z) - 20), free = (x: number, z: number) => Math.hypot(x - wall[0], z - wall[1]) > 2 + SPEC.width / 2;
    let most = 0, backed = 0, from = 0;
    for (let t = 0; t < 80 && d.status === 'driving'; t += 1 / fps) {
      const was = d.activity;
      stepCar(car, d.update(car, 1 / fps, { onRoad: () => true, isFree: free, soft: () => true }), 1 / fps, SPEC, { drivable: () => true, resolve: () => false });
      if (d.activity === 'backing') { if (was !== 'backing') { backed++; from = d.s; } most = Math.max(most, off()); }
      else if (was === 'backing') assert.ok(from - d.s > 4, `${at}: backed up ${(from - d.s).toFixed(1)} m`);
    }
    assert.equal(backed, 2, at); assert.ok(most < 0.9, `${at}: ${most.toFixed(2)} m off its lane`);
  }
}));

test('in a queue at a red light it just waits, then drives on', () => each((o, fps, at) => {
  const { d, log } = drive(o, fps, ({ t }) => (t < 90 ? [0, 1, 2].map((i) => ({ x: LANE, z: AT - i * 7 })) : []), (t) => (t < 90 ? AT + 4 : null));
  assert.equal(d.status, 'arrived', `${at}: ${d.status} ${d.message}`); assert.equal(log.hits + log.backed, 0, at); assert.ok(!log.passed && log.t > 90, at);
}));
