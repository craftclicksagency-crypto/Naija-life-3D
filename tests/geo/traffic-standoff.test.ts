/**
 * Traffic that waits for each other for ever (19 Dec 2026): a taxi trip ended on Adetokunbo Ademola Crescent at Kolda
 * Street, where a motorcade turned across the carriageway. Four faults kept such jams standing: a car that backed up
 * kept its claim on the junction, the car behind it on a bend was not taken for its queue, a car stopped beside the car
 * it was passing never backed up, and new cars could be put down in the middle of a junction. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clearOfJunctions } from '../../apps/client/src/gameplay/trafficRoutes.ts';
import { makeTrafficCar, stepTraffic, trafficPose, type TrafficCar, type TrafficEnv, type TrafficObstacle } from '../../apps/client/src/gameplay/trafficCore.ts';

type XZ = [number, number];
const SPEC = { length: 5, width: 2.2, wheelBase: 2.9, maxSteer: 0.6 };
const line = (a: XZ, b: XZ): XZ[] => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as XZ); };
const run = (cars: TrafficCar[], seconds: number, env: TrafficEnv, each?: (t: number) => void) => {
  const holders = new Map();
  for (let t = 0; t < seconds; t += 1 / 30) { stepTraffic(cars, 1 / 30, env, holders); each?.(t); }
};
const corners = (o: { x: number; z: number; yaw: number }, l = SPEC.length, w = SPEC.width) => { const f = [Math.sin(o.yaw), Math.cos(o.yaw)]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [o.x + (f[1] * i * w) / 2 + (f[0] * j * l) / 2, o.z - (f[0] * i * w) / 2 + (f[1] * j * l) / 2]); };
const overlap = (a: { x: number; z: number; yaw: number }, b: { x: number; z: number; yaw: number }) => {
  const A = corners(a), B = corners(b);
  return [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every((y) => { const on = (c: number[][]) => c.map((p) => p[0] * Math.sin(y) + p[1] * Math.cos(y)), p = on(A), q = on(B); return Math.max(...p) > Math.min(...q) && Math.max(...q) > Math.min(...p); });
};
/** Up one carriageway, across the middle, and down the other: the way the motorcade went. */
const uTurn = (): XZ[] => [...line([0, 0], [0, 100]), ...line([2, 104], [11, 104]), ...line([14, 100], [14, -200])];
const turnJunctions = () => [{ id: 'near', s: 103, minor: false, entry: 'up' }, { id: 'far', s: 116, minor: true, entry: 'across' }];

test('a motorcade turns across a car that stands in the junction: room is made and everyone drives on, untouched', () => {
  // the car has come to stand in the far junction, on its way across to the near one
  const other = makeTrafficCar('traffic_9', SPEC, [...line([16, 103], [0, 103]), ...line([0, 105], [0, 300])], [{ id: 'far', s: 2, minor: false, entry: 'down' }, { id: 'near', s: 15, minor: true, entry: 'over' }], 8);
  const convoy = [0, 1, 2, 3].map((i) => { const c = makeTrafficCar(`traffic_${i}`, SPEC, uTurn(), turnJunctions(), i ? 8.4 : 7, 4); c.s = 70 - i * 11; c.group = 'motorcade'; return c; });
  const cars = [...convoy, other];
  let touched = 0;
  run(cars, 180, { obstacles: [] }, () => { for (let i = 0; i < cars.length; i++) for (let j = 0; j < i; j++) if (overlap(trafficPose(cars[i]), trafficPose(cars[j]))) touched++; });
  assert.equal(touched, 0, 'they never touch');
  assert.ok(trafficPose(other).z > 200, `the other car went on (${trafficPose(other).z.toFixed(0)})`);
  for (const c of convoy) assert.ok(c.s > 160, `${c.id} went on (${c.s.toFixed(0)})`);
});

test('a car that backs up gives up every junction it has not left', () => {
  const c = makeTrafficCar('traffic_1', SPEC, uTurn(), turnJunctions(), 7);
  c.s = 107; // its tail has passed the near junction, its body is still in it
  c.backing = { to: 105, wait: 6, patience: 10 };
  const holders = new Map([['near', new Set([c])], ['far', new Set([c])]]);
  c.holds.add('near'); c.holds.add('far');
  stepTraffic([c], 1 / 30, { obstacles: [] }, holders);
  assert.equal(c.holds.size, 0);
  assert.equal(holders.get('near')!.size + holders.get('far')!.size, 0);
});

test('a car turned across the way of a standing taxi backs up, with the one behind it on the bend waiting for something else', () => {
  const lead = makeTrafficCar('traffic_1', SPEC, uTurn(), [], 7), next = makeTrafficCar('traffic_2', SPEC, uTurn(), [], 7);
  lead.s = 109; next.s = 101.5;
  const taxi: TrafficObstacle = { id: 'taxi', x: 14, z: 101, yaw: Math.PI, length: 4.43, width: 1.68, speed: 0 };
  // the one behind stands at its own stop line: it does not wait for the car in front of it
  const env: TrafficEnv = { obstacles: [taxi], drivable: () => false, stopLine: (c) => (c === next ? 0 : null) };
  let back = 0;
  const s0 = { v: 0 };
  run([lead, next], 30, env, () => { s0.v = Math.max(s0.v, lead.s); back = Math.max(back, s0.v - lead.s); });
  assert.ok(back > 1.9, `the car across the way backed up ${back.toFixed(1)} m`);
});

test('stopped beside the car it was passing: backs out the way it came, then both get on', () => {
  const c = makeTrafficCar('traffic_1', SPEC, line([0, 0], [0, 300]), [], 8);
  const taxi: TrafficObstacle = { id: 'taxi', x: 0, z: 80, yaw: 0, length: 4.43, width: 1.68, speed: 0 };
  let moved = false, backed = false, touched = 0;
  run([c], 120, { obstacles: [taxi], drivable: (x) => Math.abs(x) < 6 }, () => {
    const p = trafficPose(c);
    if (!moved && c.pass && p.x > 1.5) { moved = true; taxi.x = 1.2; taxi.z = p.z + 6.4; taxi.yaw = 0.5; } // it pulls out, into the passing car's way
    if (c.backing) backed = true;
    if (moved && backed && !c.backing && taxi.z < 400) { taxi.z += 5 / 30; taxi.speed = 5; } // with room it drives on
    if (overlap(p, taxi)) touched++;
  });
  assert.ok(moved, 'it was passing');
  assert.ok(backed, 'it backed up');
  assert.equal(touched, 0, 'without touching');
  assert.ok(trafficPose(c).z > 150, `and drove on (${trafficPose(c).z.toFixed(0)})`);
});

test('a new car is never put down in a junction', () => {
  const g = { nodes: [{ x: 0, z: 0, edges: [0, 1, 2] }, { x: 50, z: 0, edges: [0, 1] }], edges: [] } as never;
  assert.equal(clearOfJunctions(g, 5, 5), false);
  assert.equal(clearOfJunctions(g, 0, 13), true);
  assert.equal(clearOfJunctions(g, 50, 0), true, 'two roads joining end to end are no junction');
  const src = fs.readFileSync(new URL('../../apps/client/src/gameplay/traffic.ts', import.meta.url), 'utf8');
  assert.equal(src.split('clearOfJunctions(net.graph').length - 1, 2, 'both places that make cars ask');
});
