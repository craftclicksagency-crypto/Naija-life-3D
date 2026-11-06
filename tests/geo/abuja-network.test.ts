/**
 * The connected Abuja road network (apps/client/src/world/link/abujaNetwork.ts): Wuse II's OSM
 * streets + the fictional Estate Link + Abuja Estate's main street, joined at real nodes. Routes
 * exist in both directions; auto drive and scripted manual driving cross the link both ways on the
 * same car physics, staying on the carriageway and clear of buildings. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildAbujaNetwork, areaOf, estateStreetLine, surfaceOf, LINK_ROAD_ID, ESTATE_STREET_ID } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { D0, G, T, abujaToEstate, estateToAbuja, onLinkRoad } from '../../apps/client/src/world/link/abujaLink.ts';
import { streetPoint, worldToStreet, SECTION, leftRoadEdge } from '../../apps/client/src/world/streetlife/layout.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { stationOf } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import { AutoDriver } from '../../apps/client/src/gameplay/autoDrive.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';

const S = JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/streets/wuse-2.json', import.meta.url), 'utf8'));
const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const R = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const TER = D.terrain;
const BOUNDS = { min: [TER.origin[0], TER.origin[1]] as [number, number], max: [TER.origin[0] + TER.step * (TER.size - 1), TER.origin[1] + TER.step * (TER.heights.length / TER.size - 1)] as [number, number] };
const net = buildAbujaNetwork(S.roads, [BOUNDS]);
const onLayer = makeLayerTest(R.layers);
/** Carriageway in the Abuja frame: Wuse II asphalt, the link, the estate street's asphalt. */
const onCarriageway = (X: number, Z: number) => {
  if (onLayer('asphalt', X, Z) || onLayer('markings', X, Z) || onLinkRoad(X, Z)) return true;
  const [x, z] = abujaToEstate(X, Z), st = worldToStreet(x, z);
  return st.s > -40 && st.s < 146 && st.u >= leftRoadEdge(st.s) - 0.3 && st.u <= SECTION.road[1] + 0.3;
};
const drivable = (X: number, Z: number) => onCarriageway(X, Z) || ['edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'].some((l) => onLayer(l, X, Z));

// places: Wuse II spawn and a Wuse II bank; Abuja Estate spawn sidewalk and the restaurant front
const wuseSpawn: [number, number] = [-1802.25, -1020.27];
const wema = S.pois.find((p: { name: string }) => p.name === 'Wema Bank');
const est = (s: number, u: number): [number, number] => { const p = streetPoint(s, u); return estateToAbuja(p.x, p.z); };
const estateSpawn = est(3.5, -7.6), restaurant = est(24, 4.5);

test('the network joins at real nodes: the link starts at the OSM end of Dokolo Close and ends on the estate street', () => {
  const n = net.graph.nodes;
  const at = (p: [number, number]) => n.find((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 1e-6);
  assert.ok(at(D0)!.edges.length >= 2, 'D0 joins Dokolo Close and the link');
  assert.ok(at(G)!.edges.length >= 2, 'G joins the link and the estate street');
  assert.ok(net.graph.edges.some((e) => e.osmId === LINK_ROAD_ID) && net.graph.edges.some((e) => e.osmId === ESTATE_STREET_ID));
  assert.deepEqual(estateStreetLine()[0], G);
  assert.equal(areaOf(wuseSpawn[0], wuseSpawn[1], BOUNDS), 'wuse-2');
  assert.equal(areaOf(estateSpawn[0], estateSpawn[1], BOUNDS), 'abuja-estate');
  assert.equal(areaOf(T[0] - 1, T[1] - 1, BOUNDS) !== null, true);
});

test('routes exist in both directions (walk and drive) across the link', () => {
  for (const mode of ['walk', 'drive'] as const) {
    const there = net.route(wuseSpawn[0], wuseSpawn[1], restaurant[0], restaurant[1], mode)!;
    const back = net.route(estateSpawn[0], estateSpawn[1], wema.x, wema.z, mode)!;
    assert.ok(there && back, `${mode} routes`);
    assert.ok(there.streets.includes('Estate Link Road') && back.streets.includes('Estate Link Road'), `${mode} uses the link`);
    assert.ok(there.length > 250 && there.length < 900, `${mode} length ${there.length.toFixed(0)}`);
  }
});

function world() {
  const w = new PhysicsWorld();
  w.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
  for (const b of D.buildings) w.addPolygon(`b${b.osmId}`, b.footprint, -1000, 1000, 'Building');
  return w;
}
const inPoly = (pts: [number, number][], x: number, z: number) => { let r = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r; } return r; };

function sim(path: [number, number][], control: (car: CarState, t: number) => { throttle: number; steer: number } | 'auto', maxT = 200) {
  const w = world(), v = new THREE.Vector3();
  const env = { drivable, resolve: (p: { x: number; z: number }, r: number) => { v.set(p.x, 0, p.z); const hit = w.resolveObstacleCollision(v, r, 1.4).collided; p.x = v.x; p.z = v.z; return hit; } };
  const h = [path[1][0] - path[0][0], path[1][1] - path[0][1]];
  const car: CarState = { x: path[0][0], z: path[0][1], yaw: Math.atan2(h[0], h[1]), speed: 0, steer: 0 };
  const d = new AutoDriver(path, SALOON);
  const log = { off: 0, inBuilding: 0, collided: 0, crossedGate: false, t: 0, blocked: 0 };
  for (let t = 0; t < maxT; t += 1 / 60) {
    const c = control(car, t);
    const input = c === 'auto' ? d.update(car, 1 / 60, { onRoad: onCarriageway, isFree: (x, z) => w.isSpaceFree(x, 0, z, SALOON.width / 2, 1.4) }) : c;
    const r = stepCar(car, input, 1 / 60, SALOON, env);
    if (r.collided) log.collided++;
    if (r.blocked) log.blocked++;
    if (!onCarriageway(car.x, car.z)) log.off++;
    for (const b of D.buildings) if (inPoly(b.footprint, car.x, car.z)) { log.inBuilding++; break; }
    if (Math.hypot(car.x - T[0], car.z - T[1]) < 3) log.crossedGate = true;
    log.t = t;
    if (c === 'auto' && d.status !== 'driving' && Math.abs(car.speed) < 0.05) break;
  }
  return { car, d, log };
}

test('auto drive crosses the link both ways: arrives, stays on the carriageway, never in a building', () => {
  for (const [a, b] of [[wuseSpawn, restaurant], [estateSpawn, [wema.x, wema.z]]] as const) {
    const r = net.route(a[0], a[1], b[0], b[1], 'drive')!;
    const path = net.lanePath(r);
    const { d, log } = sim(path, () => 'auto', 260);
    assert.equal(d.status, 'arrived', `${d.status}: ${d.message} at s=${d.s.toFixed(0)}/${d.length.toFixed(0)}`);
    assert.ok(log.crossedGate, 'passed the gate');
    assert.equal(log.off, 0, 'stayed on the carriageway');
    assert.equal(log.inBuilding, 0);
    assert.equal(log.collided, 0);
  }
});

test('manual driving (scripted player input) on the link: drives through, a hard turn is stopped at the edge, never off into the walls', () => {
  // straight along the link from the Wuse II side to the estate: steer by the lane like a player would
  const r = net.route(D0[0] + (T[0] - D0[0]) * 0.1, D0[1] + (T[1] - D0[1]) * 0.1, G[0], G[1], 'drive')!;
  const path = net.lanePath(r);
  const steerTo = (car: CarState) => { const st = stationOf(path, car.x, car.z); const q = path[Math.min(path.length - 1, Math.round(st.s / 2) + 4)]; const a = Math.atan2(q[0] - car.x, q[1] - car.z) - car.yaw; return Math.max(-1, Math.min(1, -Math.atan2(Math.sin(a), Math.cos(a)) * 2)); };
  const run = sim(path, (car) => ({ throttle: Math.hypot(car.x - G[0], car.z - G[1]) < 8 ? -1 : 0.6, steer: steerTo(car) }), 60);
  assert.ok(Math.hypot(run.car.x - G[0], run.car.z - G[1]) < 12, 'reached the estate street');
  assert.ok(run.log.crossedGate && run.log.inBuilding === 0 && run.log.collided === 0);
  // full right lock at speed: the car is stopped at the edge of the drivable surface, not driven through the wall
  const hard = sim(path, (car, t) => ({ throttle: 0.8, steer: t > 2 ? 1 : steerTo(car) }), 8);
  assert.ok(hard.log.blocked > 0, 'blocked at the edge');
  assert.ok(Math.abs(hard.car.speed) < 0.5);
});

test('routes stay where the game has roads: the Wuse II surface, the link and the estate street (never the OSM ways beyond the data)', () => {
  const surf = surfaceOf(BOUNDS);
  const inSurface = (X: number, Z: number) => X >= surf.min[0] && X <= surf.max[0] && Z >= surf.min[1] && Z <= surf.max[1];
  const ok = (X: number, Z: number) => inSurface(X, Z) || areaOf(X, Z, BOUNDS) === 'abuja-estate' || !!onLinkRoad(X, Z) || Math.hypot(X - D0[0], Z - D0[1]) < 16;
  for (const e of net.graph.edges) for (const [X, Z] of e.points) assert.ok(ok(X, Z), `network point (${X.toFixed(1)}, ${Z.toFixed(1)}) on road ${e.name}`);
  // the far ends of the old network are gone; places in Wuse II and the estate are still joined both ways
  const pois = (S.pois as { name: string; x: number; z: number }[]).filter((p) => inSurface(p.x, p.z));
  let routes = 0;
  for (const p of pois.slice(0, 8)) for (const to of [estateSpawn, wuseSpawn]) {
    const r = net.route(p.x, p.z, to[0], to[1], 'drive');
    if (!r) continue;
    routes++;
    for (const [X, Z] of r.points) assert.ok(ok(X, Z), `route point (${X.toFixed(1)}, ${Z.toFixed(1)})`);
  }
  assert.ok(routes >= 8, `routes ${routes}`);
});
