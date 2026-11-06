/**
 * How auto drive gets a car onto its route (apps/client/src/gameplay/autoDrivePlan.ts): a car facing
 * the route drives off; a car facing the wrong way takes a legal turnaround (a route that leaves the
 * way it faces) when that is not much longer, otherwise a simulated multi-point turn where the street
 * is wide and clear enough, otherwise the long legal way round, otherwise an instruction. Also pulling
 * over to the kerb at the end. On synthetic streets, then on the real Wuse II network (clipped to its
 * road surface, as the game routes): routing with a heading, and planned trips driven to arrival.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAutoDrive, pullOver, startYaw, type PlanRoute } from '../../apps/client/src/gameplay/autoDrivePlan.ts';
import { outline, TurnDriver } from '../../apps/client/src/gameplay/turnManeuver.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildRoadGraph, shortestRoute, type RoadGraph } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { routeBetween } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import { clipRoads } from '../../apps/client/src/world/wuse2/geo/clipRoads.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { AutoDriver, laneOffsets, lanePath } from '../../apps/client/src/gameplay/autoDrive.ts';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';

type XZ = [number, number];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const line = (a: XZ, b: XZ, step = 2): XZ[] => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / step)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as XZ); };
const len = (p: XZ[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const R = (points: XZ[]): PlanRoute => ({ points, length: len(points) });

/**
 * A street along z (width w); the destination is 80 m behind the car (−z). `aroundBlock` is the length
 * of the legal way round when leaving forward (null: a dead end ahead, no way round).
 */
function scene(w: number, aroundBlock: number | null, blocked: [number, number, number, number][] = []) {
  const env = {
    onRoad: (x: number, z: number) => Math.abs(x) < w / 2 && z > -150 && z < 150,
    isFree: (x: number, z: number) => !blocked.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1),
  };
  const dest: XZ = [w / 4, -80]; // the other lane, 80 m back
  const route = (x: number, z: number, heading?: number) => {
    const fwd = heading !== undefined && Math.cos(heading) > 0; // leaving towards +z
    if (!fwd) return R(line([x, z], dest)); // direct: back down the street
    if (aroundBlock === null) return null;
    // leave forward, go round (modelled as a loop of the given length), come back down the street
    const out = line([x, z], [x, z + aroundBlock / 2 - 40]);
    return { ...R([...out, ...line(out[out.length - 1], dest).slice(1)]), length: aroundBlock + 80 };
  };
  return { env, route, lane: (r: PlanRoute) => r.points };
}

test('a car facing the route just drives it', () => {
  const s = scene(10, 400);
  const car = { x: -2.5, z: 0, yaw: Math.PI }; // already facing −z, toward the destination
  const p = planAutoDrive({ car, spec: SALOON, route: s.route, lane: s.lane, env: s.env });
  assert.equal(p.kind, 'drive');
  assert.equal(p.kind === 'drive' && p.note, '');
});

test('facing away: a short legal turnaround is preferred to turning in the road', () => {
  const s = scene(12, 300);
  const p = planAutoDrive({ car: { x: -3, z: 0, yaw: 0 }, spec: SALOON, route: s.route, lane: s.lane, env: s.env });
  assert.equal(p.kind, 'drive');
  assert.match(p.kind === 'drive' ? p.note : '', /next junction/);
});

test('facing away, the way round is long: a multi-point turn where the street is wide enough', () => {
  const s = scene(9, 2500);
  const p = planAutoDrive({ car: { x: -2.25, z: 0, yaw: 0 }, spec: SALOON, route: s.route, lane: s.lane, env: s.env });
  assert.equal(p.kind, 'turn');
  if (p.kind === 'turn') {
    assert.ok(p.legs <= 5, `${p.legs}`);
    assert.ok(Math.abs(wrap(p.targetYaw - Math.PI)) < 0.2);
    assert.match(p.note, /point turn/);
  }
});

test('facing away on a narrow street: the long legal way round, or an instruction if there is none', () => {
  const longWay = scene(5.5, 2500);
  const p1 = planAutoDrive({ car: { x: -1.3, z: 0, yaw: 0 }, spec: SALOON, route: longWay.route, lane: longWay.lane, env: longWay.env });
  assert.equal(p1.kind, 'drive');
  assert.match(p1.kind === 'drive' ? p1.note : '', /long way round/);
  const deadEnd = scene(5.5, null);
  const p2 = planAutoDrive({ car: { x: -1.3, z: 0, yaw: 0 }, spec: SALOON, route: deadEnd.route, lane: deadEnd.lane, env: deadEnd.env });
  assert.equal(p2.kind, 'refuse');
  assert.match(p2.kind === 'refuse' ? p2.message : '', /turn the car yourself/);
});

test('a parked car beside: no turn that touches it (turn elsewhere, or the way round)', () => {
  const s = scene(9, 2500, [[0.6, -3, 4.5, 8]]); // a car-sized block in the other lane, alongside
  const p = planAutoDrive({ car: { x: -2.25, z: 0, yaw: 0 }, spec: SALOON, route: s.route, lane: s.lane, env: s.env });
  assert.notEqual(p.kind, 'turn');
});

test('pulling over: the end of the lane eases toward the kerb, never onto it or into a parked car', () => {
  const w = 10, env = { onRoad: (x: number) => Math.abs(x) < w / 2, isFree: () => true };
  const lane = line([2.5, 0], [2.5, -60]); // heading −z: right of travel (−dz, dx) is +x
  const out = pullOver(lane, SALOON, env);
  const end = out[out.length - 1], yaw = startYaw(out.slice(-4));
  assert.ok(Math.hypot(end[0] - lane[lane.length - 1][0], end[1] - lane[lane.length - 1][1]) > 0.5, 'moved toward the kerb');
  for (const [x, z] of outline(SALOON, end[0], end[1], yaw, 0.2)) assert.ok(env.onRoad(x, z));
  // the first stretch is untouched
  assert.deepEqual(out.slice(0, 10), lane.slice(0, 10));
  // a parked car at the kerb where it would stop: it stops in the lane instead
  const kerbSide = Math.sign(end[0] - lane[lane.length - 1][0]);
  const blocked = { onRoad: env.onRoad, isFree: (x: number, z: number) => !(x * kerbSide > 3.6 && z < -50) };
  const out2 = pullOver(lane, SALOON, blocked);
  const end2 = out2[out2.length - 1];
  for (const [x, z] of outline(SALOON, end2[0], end2[1], yaw, 0.2)) assert.ok(blocked.isFree(x, z));
});

// ---- the real Wuse II network (clipped to the road surface, as the game routes)
const WD = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-benchmark.json', 'utf8'));
const WR = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-roads.json', 'utf8'));
const onLayer = makeLayerTest(WR.layers);
const onAsphalt = (x: number, z: number) => onLayer('asphalt', x, z) || onLayer('markings', x, z);
const drivable = (x: number, z: number) => ['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'].some((l) => onLayer(l, x, z));
const surface = (() => { const p = WR.layers.asphalt.pos as number[]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return { min: [x0, z0] as XZ, max: [x1, z1] as XZ }; })();
const G: RoadGraph = buildRoadGraph(clipRoads(WD.roads, [surface]), (id) => WR.roads.find((r: { osmId: number }) => r.osmId === id)?.widthM ?? 7);
const inPoly = (pts: XZ[], x: number, z: number) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r; } return r; };
const inBuilding = (x: number, z: number) => WD.buildings.some((b: { footprint: XZ[] }) => inPoly(b.footprint, x, z));
/** A point halfway along a polyline and the heading there. */
function halfway(p: XZ[]) {
  const L = len(p);
  let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (acc + l >= L / 2) { const t = (L / 2 - acc) / l; return { p: [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t] as XZ, yaw: Math.atan2(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) }; }
    acc += l;
  }
  return { p: p[0], yaw: 0 };
}
/** Largest turn between consecutive 3 m+ steps of a polyline (a U-turn is ~π). */
function maxTurn(p: XZ[]) {
  const q: XZ[] = [p[0]];
  for (const x of p) if (Math.hypot(x[0] - q[q.length - 1][0], x[1] - q[q.length - 1][1]) >= 3) q.push(x);
  let m = 0;
  for (let i = 2; i < q.length; i++) m = Math.max(m, Math.abs(wrap(Math.atan2(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) - Math.atan2(q[i - 1][0] - q[i - 2][0], q[i - 1][1] - q[i - 2][1]))));
  return m;
}
const twoWay = G.edges.filter((e) => !e.oneway && e.length > 60 && e.highway !== 'service');

test('routing with a heading (real streets): leaves the way the car faces, never U-turns; none only where the way ahead is a dead end', () => {
  let n = 0, legal = 0, deadEnds = 0;
  for (let i = 0; i < twoWay.length && n < 40; i++) {
    const e = twoWay[i], half = halfway(e.points);
    const t = twoWay[(i * 7 + 3) % twoWay.length], dest = t.points[Math.floor(t.points.length / 2)];
    if (t.id === e.id) continue;
    for (const yaw of [half.yaw, half.yaw + Math.PI]) {
      const plain = routeBetween(G, half.p[0], half.p[1], dest[0], dest[1], 'drive');
      if (!plain || plain.points.length < 2) continue;
      const r = routeBetween(G, half.p[0], half.p[1], dest[0], dest[1], 'drive', 60, yaw);
      n++;
      if (!r) {
        // no legal way: the street ahead must really be cut off from the destination without turning back
        const ahead = Math.abs(wrap(half.yaw - yaw)) < 1 ? e.to : e.from;
        const cut = { nodes: G.nodes, edges: G.edges.map((x) => (x.id === e.id ? { ...x, length: Infinity } : x)) };
        assert.ok(!shortestRoute(cut, ahead, t.from) && !shortestRoute(cut, ahead, t.to), `no legal route although one exists (edge ${e.id})`);
        deadEnds++;
        continue;
      }
      if (r.points.length < 2) { n--; continue; }
      legal++;
      assert.ok(Math.abs(wrap(startYaw(r.points, 6) - yaw)) < Math.PI / 2, `leaves the way it faces (edge ${e.id})`);
      assert.ok(maxTurn(r.points) < 2.9, `no U-turn (max turn ${maxTurn(r.points).toFixed(2)})`);
      assert.ok(r.length >= plain.length - 1e-6, 'never shorter than the unconstrained route');
    }
  }
  assert.ok(n >= 20, `cases ${n}`);
  assert.equal(legal + deadEnds, n);
  assert.ok(legal >= n * 0.6, `legal ${legal} of ${n}`);
});

test('real streets: a car facing away from its destination is planned, then driven there (turn included) on the road and clear of buildings', () => {
  const w = new PhysicsWorld();
  w.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
  for (const b of WD.buildings) w.addPolygon(`b${b.osmId}`, b.footprint, -1000, 1000, 'Building');
  const v = new THREE.Vector3();
  const env = { drivable, resolve: (p: { x: number; z: number }, r: number) => { v.set(p.x, 0, p.z); const hit = w.resolveObstacleCollision(v, r, 1.4).collided; p.x = v.x; p.z = v.z; return hit; } };
  const kinds: Record<string, number> = {};
  let driven = 0;
  for (let i = 0; i < twoWay.length && driven < 8; i++) {
    const e = twoWay[i], half = halfway(e.points);
    const t = twoWay[(i * 5 + 2) % twoWay.length];
    if (t.id === e.id) continue;
    const dest = halfway(t.points).p;
    if (!onAsphalt(dest[0], dest[1])) continue;
    for (const yaw of [half.yaw, half.yaw + Math.PI]) {
      if (driven >= 8) break;
      const car = { x: half.p[0] - Math.cos(yaw) * e.widthM / 4, z: half.p[1] + Math.sin(yaw) * e.widthM / 4, yaw }; // its right-hand lane
      if (!onAsphalt(car.x, car.z)) continue;
      const plan = planAutoDrive({
        car, spec: SALOON,
        route: (x, z, h) => routeBetween(G, x, z, dest[0], dest[1], 'drive', 60, h),
        lane: (r) => lanePath(r.points, laneOffsets(G, (r as { edgeAt: number[] }).edgeAt)),
        env: { onRoad: drivable, isFree: (x, z) => !inBuilding(x, z) },
      });
      kinds[plan.kind] = (kinds[plan.kind] ?? 0) + 1;
      if (plan.kind === 'refuse') continue;
      const c: CarState = { x: car.x, z: car.z, yaw: car.yaw, speed: 0, steer: 0 };
      if (plan.kind === 'turn') {
        const td = new TurnDriver(SALOON, plan.targetYaw, plan.side, { onRoad: drivable, isFree: (x, z) => !inBuilding(x, z) });
        for (let s = 0; s < 60 && td.status === 'turning'; s += 1 / 60) {
          stepCar(c, td.update(c, 1 / 60), 1 / 60, SALOON, env);
          for (const [x, z] of outline(SALOON, c.x, c.z, c.yaw)) { assert.ok(drivable(x, z), 'the turn stays on the road'); assert.ok(!inBuilding(x, z)); }
        }
        assert.equal(td.status, 'done', 'the turn completes');
      }
      const d = new AutoDriver(plan.lane, SALOON);
      for (let s = 0; s < d.length / 2 + 60 && !(d.status !== 'driving' && Math.abs(c.speed) < 0.05); s += 1 / 60) {
        stepCar(c, d.update(c, 1 / 60, { onRoad: onAsphalt, isFree: (x, z) => w.isSpaceFree(x, 0, z, SALOON.width / 2, 1.4) }), 1 / 60, SALOON, env);
        assert.ok(!inBuilding(c.x, c.z));
      }
      assert.equal(d.status, 'arrived', `${plan.kind} (${'note' in plan ? plan.note : ''}): ${d.status} ${d.message} s=${d.s.toFixed(0)}/${d.length.toFixed(0)}`);
      driven++;
    }
  }
  assert.ok(driven >= 6, `driven ${driven} (${JSON.stringify(kinds)})`);
});
