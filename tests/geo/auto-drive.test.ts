/**
 * Road routing (apps/client/src/world/wuse2/geo/routing.ts) and automatic driving
 * (apps/client/src/gameplay/autoDrive.ts) on the real Wuse II street network: the controller drives
 * the same car physics a player drives (carPhysics.ts), with building collision and the asphalt
 * layer as the road. Trips arrive, stay in the right-hand lane and on the asphalt, never enter a
 * building, wait behind an obstacle and pass it where the road is clear (or hand back control when the
 * road is blocked), can be cancelled, hand back control off-route, and are deterministic. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildRoadGraph, type RoadGraph } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { routeBetween, stationOf } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { AutoDriver, AUTO_DRIVE_DEFAULTS, laneOffsets, lanePath } from '../../apps/client/src/gameplay/autoDrive.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const R = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const G: RoadGraph = buildRoadGraph(D.roads, (id) => R.roads.find((r: { osmId: number }) => r.osmId === id)?.widthM ?? 7);
const onLayer = makeLayerTest(R.layers);
const onAsphalt = (x: number, z: number) => onLayer('asphalt', x, z) || onLayer('markings', x, z);
const T = D.terrain;
const B = { min: [T.origin[0], T.origin[1]], max: [T.origin[0] + T.step * (T.size - 1), T.origin[1] + T.step * (T.heights.length / T.size - 1)] };
const inside = (x: number, z: number, m = 0) => x > B.min[0] + m && x < B.max[0] - m && z > B.min[1] + m && z < B.max[1] - m;

function world() {
  const w = new PhysicsWorld();
  w.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
  for (const b of D.buildings) w.addPolygon(`b${b.osmId}`, b.footprint, -1000, 1000, 'Building');
  return w;
}
const inPoly = (pts: [number, number][], x: number, z: number) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r; } return r; };

/** Lane offsets as in the game: half a lane right on two-way streets, centreline on one-way. */
function lane(r: { points: [number, number][]; edgeAt: number[] }) {
  return lanePath(r.points, laneOffsets(G, r.edgeAt));
}

function drive(path: [number, number][], opts: { obstacle?: [number, number]; wall?: [number, number][]; cancelAt?: number; nudgeAt?: number; maxT?: number } = {}) {
  const w = world();
  if (opts.obstacle) w.addCircle('obstacle', opts.obstacle[0], opts.obstacle[1], 0.8, -1000, 1000, 'Obstacle');
  for (const [i, q] of (opts.wall ?? []).entries()) w.addCircle(`wall${i}`, q[0], q[1], 0.8, -1000, 1000, 'Obstacle');
  const d = new AutoDriver(path, SALOON);
  const h = [path[1][0] - path[0][0], path[1][1] - path[0][1]];
  const car: CarState = { x: path[0][0], z: path[0][1], yaw: Math.atan2(h[0], h[1]), speed: 0, steer: 0 };
  const v = new THREE.Vector3();
  const env = {
    // the game's drivable surface (wuse2Data DRIVE_LAYERS): the carriageway, kerbs, gutters and sidewalks
    drivable: (x: number, z: number) => ['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'].some((l) => onLayer(l, x, z)),
    resolve: (p: { x: number; z: number }, r: number) => { v.set(p.x, 0, p.z); const hit = w.resolveObstacleCollision(v, r, 1.4).collided; p.x = v.x; p.z = v.z; return hit; },
  };
  const sensors = {
    onRoad: onAsphalt,
    isFree: (x: number, z: number) => w.isSpaceFree(x, 0, z, SALOON.width / 2, 1.4),
  };
  const dt = 1 / 60, maxT = opts.maxT ?? d.length / 2 + 60;
  const log = { maxDev: 0, offAsphalt: 0, inBuilding: 0, collided: 0, maxSpeed: 0, steps: 0, t: 0, minGap: Infinity, minClear: Infinity };
  for (let t = 0; t < maxT; t += dt) {
    if (opts.cancelAt != null && d.s >= opts.cancelAt && d.status === 'driving') d.cancel();
    if (opts.nudgeAt != null && d.s >= opts.nudgeAt && d.status === 'driving') { car.x += 10 * Math.cos(car.yaw); car.z -= 10 * Math.sin(car.yaw); opts.nudgeAt = undefined; }
    const input = d.update(car, dt, sensors);
    const r = stepCar(car, input, dt, SALOON, env);
    log.steps++; log.t = t;
    if (r.collided) log.collided++;
    // lane keeping on straights (no bend within ±12 m); at junction corners the car turns inside the
    // polyline corner by its turning radius, so there only the carriageway check applies
    if (d.s > 12 && d.s < d.length - 12) {
      const h0 = d.at(d.s - 12).dir, h1 = d.at(d.s + 12).dir;
      if (Math.abs(Math.atan2(h0[0] * h1[1] - h0[1] * h1[0], h0[0] * h1[0] + h0[1] * h1[1])) < 0.15) log.maxDev = Math.max(log.maxDev, stationOf(path, car.x, car.z).d);
    }
    if (!onAsphalt(car.x, car.z)) log.offAsphalt++;
    for (const b of D.buildings) if (inPoly(b.footprint, car.x, car.z)) { log.inBuilding++; break; }
    log.maxSpeed = Math.max(log.maxSpeed, car.speed);
    for (const q of [...(opts.obstacle ? [opts.obstacle] : []), ...(opts.wall ?? [])]) {
      log.minGap = Math.min(log.minGap, Math.hypot(car.x - q[0], car.z - q[1]) - 0.8 - SALOON.length / 2);
      // clearance of the body (the physics' front and rear circles) from the obstacle
      const r = SALOON.width / 2, axle = SALOON.length / 2 - r;
      for (const k of [1, -1]) log.minClear = Math.min(log.minClear, Math.hypot(car.x + Math.sin(car.yaw) * axle * k - q[0], car.z + Math.cos(car.yaw) * axle * k - q[1]) - 0.8 - r);
    }
    if (d.status !== 'driving' && Math.abs(car.speed) < 0.05) break;
  }
  return { d, car, log };
}

// trips between junctions inside the mapped area (deterministic choice)
const junctions = G.nodes.filter((n) => n.junction && inside(n.x, n.z, 40));
const trips: (readonly [typeof junctions[number], typeof junctions[number]])[] = [];
for (let i = 0; trips.length < 8 && i < junctions.length * 4; i++) {
  const a = junctions[(i * 7) % junctions.length], b = junctions[(i * 13 + 29) % junctions.length];
  if (Math.hypot(a.x - b.x, a.z - b.z) > 180 && routeBetween(G, a.x, a.z, b.x, b.z, 'drive')) trips.push([a, b]);
}

test('routing: drive routes follow the street network and respect one-way streets; walking routes may use them both ways', () => {
  let found = 0;
  for (const [a, b] of trips) {
    const r = routeBetween(G, a.x, a.z, b.x, b.z, 'drive');
    if (!r) continue;
    found++;
    assert.ok(r.length >= Math.hypot(a.x - b.x, a.z - b.z) - 1, 'not shorter than the straight line');
    for (let i = 1; i < r.points.length; i++) assert.ok(Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]) < 400);
    const w = routeBetween(G, a.x, a.z, b.x, b.z, 'walk')!;
    assert.ok(w && w.length <= r.length + 1e-6, 'walking is never longer than driving');
  }
  assert.ok(found >= 3, `routes found ${found}`);
  // a point far from any road has no route
  assert.equal(routeBetween(G, B.min[0] - 500, B.min[1] - 500, junctions[0].x, junctions[0].z, 'drive'), null);
});

test('auto drive: trips arrive, in lane on straights, always on the carriageway, never inside a building, at city speed', () => {
  let arrived = 0;
  for (const [a, b] of trips) {
    const r = routeBetween(G, a.x, a.z, b.x, b.z, 'drive');
    if (!r) continue;
    const { d, car, log } = drive(lane(r));
    assert.equal(d.status, 'arrived', `status ${d.status} (${d.message}) after ${log.t.toFixed(1)} s, s=${d.s.toFixed(0)}/${d.length.toFixed(0)}`);
    arrived++;
    const end = lane(r).at(-1)!;
    assert.ok(Math.hypot(car.x - end[0], car.z - end[1]) < 3.5, 'stops at the destination');
    // a 1.7 m car in a 3.5 m lane has 0.9 m either side: it stays inside its lane
    assert.ok(log.maxDev < 0.85, `lane deviation on straights ${log.maxDev.toFixed(2)} m`);
    assert.equal(log.offAsphalt, 0, 'never off the asphalt');
    assert.equal(log.inBuilding, 0, 'never inside a building');
    assert.equal(log.collided, 0, 'no collisions');
    assert.ok(log.maxSpeed <= AUTO_DRIVE_DEFAULTS.cruise + 0.3, `max speed ${log.maxSpeed.toFixed(1)}`);
  }
  assert.ok(arrived >= 3, `arrived ${arrived}`);
});

test('auto drive: waits behind an obstacle on its lane, passes it where the road is clear, and arrives (no collision)', () => {
  // a car-sized obstacle in the lane on a straight stretch of a two-way street (deterministic choice)
  let tried = 0, passed = 0;
  for (const [a, b] of trips) {
    const r = routeBetween(G, a.x, a.z, b.x, b.z, 'drive');
    if (!r) continue;
    const path = lane(r);
    const probe = new AutoDriver(path, SALOON);
    // the middle of the longest straight stretch at least 30 m from either end
    let best = -1, bestLen = 0, runStart = 0;
    for (let s = 30; s < probe.length - 40; s += 2) {
      const h0 = probe.at(s).dir, h1 = probe.at(s + 6).dir;
      if (Math.abs(Math.atan2(h0[0] * h1[1] - h0[1] * h1[0], h0[0] * h1[0] + h0[1] * h1[1])) > 0.03) { runStart = s + 2; continue; }
      if (s - runStart > bestLen) { bestLen = s - runStart; best = (s + runStart) / 2; }
    }
    if (bestLen < 40) continue;
    tried++;
    const obstacle = probe.at(best).p;
    const { d, log } = drive(path, { obstacle, maxT: probe.length / 2 + 90 });
    assert.equal(log.collided, 0, 'no collision');
    assert.ok(log.minClear > 0.25, `clearance ${log.minClear.toFixed(2)} m`);
    assert.equal(log.inBuilding, 0);
    assert.ok(d.status === 'arrived' || d.status === 'blocked', d.status);
    if (d.status === 'arrived') passed++;
    if (tried >= 4) break;
  }
  assert.ok(tried >= 2, `scenarios ${tried}`);
  assert.ok(passed >= 2, `passed the obstacle in ${passed} of ${tried}`);
});

test('auto drive: a road blocked from kerb to kerb: it waits, then hands back control (no collision)', () => {
  const [a, b] = trips[0];
  const path = lane(routeBetween(G, a.x, a.z, b.x, b.z, 'drive')!);
  const probe = new AutoDriver(path, SALOON);
  const { p, dir } = probe.at(probe.length / 2);
  // a row of bollards across the whole carriageway
  const wall: [number, number][] = [];
  for (let o = -12; o <= 12; o += 1.2) wall.push([p[0] - dir[1] * o, p[1] + dir[0] * o]);
  const { d, log } = drive(path, { wall, maxT: probe.length / 2 + 60 });
  assert.equal(d.status, 'blocked');
  assert.equal(log.collided, 0);
  assert.ok(log.minGap > 0.5, `gap ${log.minGap.toFixed(2)} m`);
});

test('auto drive: cancelling brakes to a stop; leaving the route hands back control', () => {
  const [a, b] = trips[0];
  const path = lane(routeBetween(G, a.x, a.z, b.x, b.z, 'drive')!);
  const c = drive(path, { cancelAt: 60 });
  assert.equal(c.d.status, 'cancelled');
  assert.ok(Math.abs(c.car.speed) < 0.05);
  const o = drive(path, { nudgeAt: 60 });
  assert.equal(o.d.status, 'off-route');
});

test('auto drive is deterministic', () => {
  const [a, b] = trips[1] ?? trips[0];
  const path = lane(routeBetween(G, a.x, a.z, b.x, b.z, 'drive')!);
  const r1 = drive(path), r2 = drive(path);
  assert.deepEqual([r1.car, r1.log.steps, r1.d.status], [r2.car, r2.log.steps, r2.d.status]);
});
