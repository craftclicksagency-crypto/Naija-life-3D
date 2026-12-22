/**
 * The taxi's fast ride (autoDrive.ts TAXI_RIDE) on the real Wuse II streets with the taxi's own handling: much quicker
 * than before, and still on the road, clear of buildings, stopping for what is ahead. At 60 and at 15 frames a second.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildRoadGraph, type RoadGraph } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { routeBetween } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { AutoDriver, TAXI_PICKUP, TAXI_RIDE, laneOffsets, lanePath, type AutoDriveOptions } from '../../apps/client/src/gameplay/autoDrive.ts';
import { stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';
import { fleetSpec, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/' + p, import.meta.url), 'utf8'));
const D = read('wuse2-benchmark.json'), R = read('wuse2-roads.json'), F = fleetSpec((JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/vehicles/fleetManifest.json', import.meta.url), 'utf8')) as Record<string, FleetManifestEntry>).w201_1982)!;
const SPEC = { length: F.collision.length, width: F.collision.width, wheelBase: F.wheelBase, ...F.driving };
const OLD: AutoDriveOptions = { cruise: 7.5, junction: 3, lateralAccel: 1.3, stopGap: 3, sensorRange: 25, blockedTimeout: 12, maxDeviation: 5, passAfter: 3 };
const G: RoadGraph = buildRoadGraph(D.roads, (id) => R.roads.find((r: { osmId: number }) => r.osmId === id)?.widthM ?? 7);
const onLayer = makeLayerTest(R.layers), onRoad = (x: number, z: number) => onLayer('asphalt', x, z) || onLayer('markings', x, z);
const drivable = (x: number, z: number) => onRoad(x, z) || ['edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'].some((l) => onLayer(l, x, z));
const W = new PhysicsWorld();
W.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
for (const b of D.buildings) W.addPolygon(`b${b.osmId}`, b.footprint, -1000, 1000, 'Building');
const T = D.terrain, box = [T.origin[0] + 40, T.origin[1] + 40, T.origin[0] + T.step * (T.size - 1) - 40, T.origin[1] + T.step * (T.heights.length / T.size - 1) - 40];
const js = G.nodes.filter((n) => n.junction && n.x > box[0] && n.z > box[1] && n.x < box[2] && n.z < box[3]);
const lanes: [number, number][][] = [];
for (let i = 0; lanes.length < 12 && i < js.length * 4; i++) {
  const a = js[(i * 7) % js.length], b = js[(i * 13 + 29) % js.length];
  if (Math.hypot(a.x - b.x, a.z - b.z) < 250) continue;
  const r = routeBetween(G, a.x, a.z, b.x, b.z, 'drive');
  if (r) lanes.push(lanePath(r.points, laneOffsets(G, r.edgeAt)));
}

function ride(path: [number, number][], opts: AutoDriveOptions, o: { fps?: number; mover?: (t: number) => [number, number]; red?: { at: number; until: number } } = {}) {
  const d = new AutoDriver(path, SPEC, opts), v = new THREE.Vector3(), dt = 1 / (o.fps ?? 60);
  const car: CarState = { x: path[0][0], z: path[0][1], yaw: Math.atan2(path[1][0] - path[0][0], path[1][1] - path[0][1]), speed: 0, steer: 0 };
  const log = { t: 0, top: 0, hits: 0, off: 0, offFast: 0, gap: Infinity, side: Infinity, ranRed: false };
  const line = o.red && d.at(o.red.at);
  const env = { drivable, resolve: (p: { x: number; z: number }, r: number) => { v.set(p.x, 0, p.z); const hit = W.resolveObstacleCollision(v, r, 1.4).collided; p.x = v.x; p.z = v.z; return hit; } };
  for (; log.t < d.length + 120; log.t += dt) {
    const m = o.mover?.(log.t);
    const near = (x: number, z: number) => !!m && Math.hypot(x - m[0], z - m[1]) < 1 + SPEC.width / 2;
    const isRed = !!o.red && log.t < o.red.until;
    const input = d.update(car, dt, {
      onRoad: drivable, soft: near, isFree: (x, z) => !near(x, z) && W.isSpaceFree(x, 0, z, SPEC.width / 2, 1.4),
      stopLine: (f, _h, _s, range) => { if (!isRed || !line) return null; const q = (line.p[0] - f[0]) * line.dir[0] + (line.p[1] - f[1]) * line.dir[1]; return q > -1 && q < range ? q : null; },
    });
    if (stepCar(car, input, dt, SPEC, env).collided) log.hits++;
    if (isRed && d.s + SPEC.length / 2 > o.red!.at + 0.5) log.ranRed = true;
    if (m) {
      // the obstacle (1 m round) from the car: metres before its nose while it is in its way, and from its body anywhere
      const dx = m[0] - car.x, dz = m[1] - car.z, along = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw), across = Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw));
      if (along > 0 && across < 1 + SPEC.width / 2) log.gap = Math.min(log.gap, along - 1 - SPEC.length / 2);
      log.side = Math.min(log.side, Math.hypot(Math.max(0, Math.abs(along) - SPEC.length / 2), Math.max(0, across - SPEC.width / 2)) - 1);
    }
    if (!onRoad(car.x, car.z)) { log.off += dt; if (car.speed > 5) log.offFast++; }
    if (car.speed > log.top) log.top = car.speed;
    if (d.status !== 'driving' && Math.abs(car.speed) < 0.05) break;
  }
  return { d, log };
}

test('a ride is at least twice as quick as before, and every trip arrives on the road without a scrape', () => {
  assert.ok(lanes.length >= 10, `${lanes.length} trips`);
  let before = 0, now = 0, top = 0, metres = 0, compared = 0, kerbs = 0;
  for (const [i, path] of lanes.entries()) {
    const was = ride(path, OLD);
    for (const fps of [60, 15]) {
      const { d, log } = ride(path, TAXI_RIDE, { fps });
      const at = `trip ${i} at ${fps} fps, ${d.s.toFixed(0)}/${d.length.toFixed(0)} m, top ${log.top.toFixed(1)} m/s`;
      assert.equal(d.status, 'arrived', `${at}: ${d.status} ${d.message}`);
      assert.equal(log.hits, 0, `${at}: no collision`);
      // one corner on these trips is too tight for this car: at the old speed it got stuck there; now it rounds it over the
      // kerb at walking pace
      assert.equal(log.offFast, 0, `${at}: never off the carriageway at speed`);
      assert.ok(log.off < 1, `${at}: ${log.off.toFixed(2)} s over a kerb`);
      if (fps === 60 && log.off) kerbs++;
      assert.ok(log.top <= TAXI_RIDE.cruise + 0.3, at);
      if (fps === 60) { if (was.d.status === 'arrived') { now += log.t; before += was.log.t; compared++; } top = Math.max(top, log.top); }
    }
    metres += was.d.length;
  }
  assert.ok(kerbs <= 1 && compared >= 10, `${kerbs} trips over a kerb, ${compared} compared`);
  console.log(`${compared} of ${lanes.length} trips compared, ${(metres / 1000).toFixed(1)} km: ${before.toFixed(0)} s before, ${now.toFixed(0)} s now; top ${(top * 3.6).toFixed(0)} km/h`);
  assert.ok(now < before / 2, `${before.toFixed(0)} s before, ${now.toFixed(0)} s now`);
  assert.ok(top > 18, `reaches ${top.toFixed(1)} m/s on open road`);
});

test('the pickup drive arrives too', () => {
  for (const path of lanes.slice(0, 6)) { const { d, log } = ride(path, TAXI_PICKUP, { fps: 30 }); assert.equal(d.status, 'arrived', d.message); assert.equal(log.hits + log.offFast, 0); assert.ok(log.off < 1); }
});

test('at full speed it stops behind a car standing in its lane, and never runs a red light', () => {
  let tried = 0;
  for (const path of lanes) {
    const probe = ride(path, TAXI_RIDE).d;
    // the end of the longest straight: where it is quickest
    let run = 0, best = 0, s1 = 0;
    for (let s = 10; s < probe.length - 60; s += 2) { const a = probe.at(s).dir, b = probe.at(s + 6).dir; if (Math.abs(a[0] * b[1] - a[1] * b[0]) > 0.04) run = 0; else if ((run += 2) > best) { best = run; s1 = s; } }
    if (best < 110) continue;
    tried++;
    const stop = probe.at(s1).p;
    for (const fps of [60, 15]) {
      // a queue that clears after a while
      const q = ride(path, TAXI_RIDE, { fps, mover: (t) => (t < 45 ? stop : [1e6, 1e6]) });
      assert.equal(q.log.hits, 0); assert.ok(q.log.gap > 0.8, `gap ${q.log.gap.toFixed(2)} m at ${fps} fps`); assert.ok(q.log.side > 0.2, `it goes round it without touching: ${q.log.side.toFixed(2)} m at ${fps} fps`); assert.equal(q.d.status, 'arrived', q.d.message);
      const red = ride(path, TAXI_RIDE, { fps, red: { at: s1, until: 45 } });
      assert.ok(!red.log.ranRed, `waits at the line at ${fps} fps`); assert.equal(red.d.status, 'arrived', red.d.message);
    }
    if (tried >= 4) break;
  }
  assert.ok(tried >= 2, `${tried} straights`);
});
