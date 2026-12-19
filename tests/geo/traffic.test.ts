/**
 * AI traffic (apps/client/src/gameplay/trafficCore.ts) and traffic signals (trafficSignals.ts).
 * Synthetic roads: free driving, car following without contact, stopping behind a stopped car and at a red
 * light (and going on green), junction priority (never two conflicting cars in a junction at once; the
 * minor road yields), bends, the horn's rules, determinism. The real Wuse II network: cars on its lanes stay
 * on the carriageway, never overlap, and keep moving. Signals: the four mapped heads form one junction with
 * two phases that are never green at the same time; heads control the approach that passes them.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeTrafficCar, stepTraffic, trafficPose, poseAt, routeJunctions, extendTrafficCar, trimTrafficCar, IDM, LATERAL, type TrafficCar, type TrafficEnv, type TrafficObstacle } from '../../apps/client/src/gameplay/trafficCore.ts';
import { groupSignals, aspectAt, controllingHead, mustStop, cycleOf, SIGNAL_TIMING, type SignalFeature } from '../../apps/client/src/gameplay/trafficSignals.ts';
import { buildRoadGraph, type RoadGraph } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { routeBetween } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import { laneOffsets, lanePath } from '../../apps/client/src/gameplay/autoDrive.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

type XZ = [number, number];
const SPEC = { length: 4.5, width: 1.75, wheelBase: 2.7, maxSteer: 0.6 };
test('heading stays continuous across metre markers on a bend', () => {
  const car = makeTrafficCar('bend', SPEC, [[0, 0], [0, 10], [10, 20]], [], 7, 4);
  car.s = 9 - 0.001;
  const before = trafficPose(car);
  car.s = 9 + 0.001;
  const after = trafficPose(car);
  assert.ok(Math.abs(after.yaw - before.yaw) < 0.002);
  assert.ok(after.yaw > 0 && after.yaw < Math.PI / 4);
});
const straight = (len: number, x = 0): XZ[] => Array.from({ length: Math.round(len / 2) + 1 }, (_, i) => [x, i * 2] as XZ);
const run = (cars: TrafficCar[], seconds: number, env: TrafficEnv = { obstacles: [] }, each?: (t: number) => void) => {
  const holders = new Map();
  for (let t = 0; t < seconds; t += 1 / 30) { stepTraffic(cars, 1 / 30, env, holders); each?.(t); }
};
/** Overlap of two oriented boxes (separating axis test). */
function overlap(a: { x: number; z: number; yaw: number }, b: { x: number; z: number; yaw: number }, l = SPEC.length, w = SPEC.width) {
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].map((y) => [Math.sin(y), Math.cos(y)]);
  const corners = (c: { x: number; z: number; yaw: number }) => { const f = [Math.sin(c.yaw), Math.cos(c.yaw)], r = [f[1], -f[0]]; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [c.x + (r[0] * i * w) / 2 + (f[0] * j * l) / 2, c.z + (r[1] * i * w) / 2 + (f[1] * j * l) / 2]); };
  const A = corners(a), B = corners(b);
  return axes.every(([ax, az]) => { const pa = A.map(([x, z]) => x * ax + z * az), pb = B.map(([x, z]) => x * ax + z * az); return Math.max(...pa) > Math.min(...pb) && Math.max(...pb) > Math.min(...pa); });
}

test('free road: accelerates gently to its cruising speed and stays on its lane', () => {
  const c = makeTrafficCar('traffic-1', SPEC, straight(400), [], 9);
  let maxA = 0, last = 0, maxOff = 0;
  run([c], 30, { obstacles: [] }, () => { maxA = Math.max(maxA, (c.v - last) * 30); last = c.v; maxOff = Math.max(maxOff, Math.abs(trafficPose(c).x)); });
  assert.ok(c.v > 8.5 && c.v <= 9.01, `speed ${c.v}`);
  assert.ok(maxA <= IDM.accel + 1e-6, `accel ${maxA}`);
  assert.ok(maxOff < 1e-6, 'on the lane');
});

test('following: keeps a gap behind a slower car and never touches it when it brakes to a stop', () => {
  const lead = makeTrafficCar('traffic-lead', SPEC, straight(600), [], 6); lead.s = 40; lead.v = 6;
  const follow = makeTrafficCar('traffic-follow', SPEC, straight(600), [], 12); follow.s = 5; follow.v = 10;
  let minGap = Infinity, t0 = 0;
  run([lead, follow], 60, { obstacles: [] }, (t) => {
    if (t > 25 && !t0) { t0 = t; lead.cruise = 0.01; } // the leader stops
    minGap = Math.min(minGap, lead.s - follow.s - SPEC.length);
  });
  assert.ok(minGap > 1.5, `min gap ${minGap}`);
  assert.ok(follow.v < 0.05 && lead.s - follow.s - SPEC.length < IDM.minGap + 1.5, `stopped behind: gap ${lead.s - follow.s - SPEC.length}`);
  assert.equal(follow.reason, 'leader');
});

test('an obstacle in the lane (a parked car, the player): stops short, horn once after a while, then not again for a while', () => {
  const c = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  const parked: TrafficObstacle = { id: 'owned-car', x: 0, z: 80, yaw: 0, length: 4.5, width: 1.8, speed: 0 };
  let honks = 0, firstHonk = -1;
  run([c], 40, { obstacles: [parked] }, (t) => { if (c.honk) { honks++; if (firstHonk < 0) firstHonk = t; } });
  const front = trafficPose(c).z + SPEC.length / 2;
  assert.ok(front < 80 - 2.25 && front > 80 - 2.25 - IDM.minGap - 1.5, `stopped ${80 - 2.25 - front} m short`);
  assert.equal(c.reason, 'obstacle');
  assert.ok(honks >= 1 && honks <= 2, `honks ${honks}`);
  // traffic queued behind traffic never honks
  const a = makeTrafficCar('traffic-a', SPEC, straight(300), [], 9); a.s = 60;
  const b = makeTrafficCar('traffic-b', SPEC, straight(300), [], 9); b.s = 30;
  let queueHonks = 0;
  a.cruise = 0.01;
  run([a, b], 30, { obstacles: [] }, () => { if (b.honk) queueHonks++; });
  assert.equal(queueHonks, 0);
});

test('a red light: stops at the line, waits, goes on green; amber: stops only if it comfortably can', () => {
  const c = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  let green = false, minToLine = Infinity, movedOnGreen = false;
  const line = 100;
  const env: TrafficEnv = { obstacles: [], stopLine: (car, front) => (green ? null : line - front[1] >= -0.01 && line - front[1] < 45 ? line - front[1] : null) };
  run([c], 40, env, (t) => {
    const front = trafficPose(c).z + SPEC.length / 2;
    if (!green) minToLine = Math.min(minToLine, line - front);
    if (t > 30) green = true;
    if (green && c.v > 2) movedOnGreen = true;
  });
  assert.ok(minToLine >= 0, `crossed the line on red by ${-minToLine} m`);
  assert.ok(movedOnGreen && trafficPose(c).z > line, 'went on green');
  assert.equal(mustStop('red', 10, 9), true);
  assert.equal(mustStop('red', -0.2, 0), false, 'already past the line');
  assert.equal(mustStop('amber', 30, 9), true, 'room to stop');
  assert.equal(mustStop('amber', 5, 12), false, 'too close to stop: goes on');
  assert.equal(mustStop('green', 5, 12), false);
});

test('a junction: two cars from crossing roads are never in it together; the minor road yields to the major road', () => {
  // a crossing at (0, 100): car A northbound (major), car B eastbound from the west (minor)
  const A = makeTrafficCar('traffic-A', SPEC, straight(220), [{ id: 'j', s: 100, minor: false, entry: 'south' }], 9); A.s = 50; A.v = 9;
  const westToEast: XZ[] = Array.from({ length: 111 }, (_, i) => [-100 + i * 2, 100] as XZ);
  const B = makeTrafficCar('traffic-B', SPEC, westToEast, [{ id: 'j', s: 100, minor: true, entry: 'west' }], 9); B.s = 60; B.v = 9;
  let together = 0, bFirst = false;
  const inBox = (c: TrafficCar) => { const p = trafficPose(c); return Math.abs(p.x) < 4 && Math.abs(p.z - 100) < 4; };
  run([A, B], 40, { obstacles: [] }, () => { if (inBox(A) && inBox(B)) together++; if (inBox(B) && A.s < 100) bFirst = true; });
  assert.equal(together, 0, 'never both in the junction');
  assert.equal(bFirst, false, 'the minor road waited for the major road');
  assert.ok(A.s > 150 && B.s > 150, `both went through (${A.s.toFixed(0)}, ${B.s.toFixed(0)})`);
  // no contact at any time
  const A2 = makeTrafficCar('traffic-A', SPEC, straight(220), [{ id: 'j', s: 100, minor: false, entry: 'south' }], 9); A2.s = 70; A2.v = 9;
  const B2 = makeTrafficCar('traffic-B', SPEC, westToEast, [{ id: 'j', s: 100, minor: false, entry: 'west' }], 9); B2.s = 70; B2.v = 9;
  let touch = 0;
  run([A2, B2], 40, { obstacles: [] }, () => { const a = trafficPose(A2), b = trafficPose(B2); if (overlap(a, b)) touch++; });
  assert.equal(touch, 0, 'equal roads: first come, no contact');
});

test('bends: slows so the cornering stays within its lateral limit; steers into the bend', () => {
  // a 90° bend of radius 20 m to the right (yaw decreasing: from heading +z to heading -x)
  const pts: XZ[] = [...straight(100)];
  for (let a = 0; a <= Math.PI / 2; a += 0.05) pts.push([-20 + 20 * Math.cos(a), 100 + 20 * Math.sin(a)]);
  for (let i = 1; i <= 50; i++) pts.push([-20 - i * 2, 120]);
  const c = makeTrafficCar('traffic-1', SPEC, pts, [], 13); c.s = 10; c.v = 12;
  let worst = 0, steerSign = 0;
  run([c], 30, { obstacles: [] }, () => { const k = 1 / 20, p = trafficPose(c); if (p.z > 104 && p.x > -18) { worst = Math.max(worst, c.v * c.v * k); steerSign = Math.sign(p.steer); } });
  assert.ok(worst <= LATERAL * 1.25, `lateral ${worst.toFixed(2)} m/s²`);
  assert.ok(steerSign !== 0);
});

test('paths extend seamlessly and are trimmed behind the car; stepping is deterministic', () => {
  const c = makeTrafficCar('traffic-1', SPEC, straight(100), [], 9);
  run([c], 8);
  const before = poseAt(c, c.s);
  extendTrafficCar(c, straight(200).map(([x, z]) => [x, z + 100] as XZ), [{ id: 'k', s: 50, minor: false, entry: 'x' }]);
  assert.ok(Math.abs(poseAt(c, c.s).z - before.z) < 1e-9, 'no jump on extension');
  assert.ok(c.junctions.some((j) => j.id === 'k' && Math.abs(j.s - (100 + 50)) < 1.5));
  run([c], 15);
  const z = trafficPose(c).z;
  trimTrafficCar(c);
  assert.ok(Math.abs(trafficPose(c).z - z) < 1e-9, 'no jump on trimming');
  const mk = () => [makeTrafficCar('traffic-a', SPEC, straight(300), [], 9), makeTrafficCar('traffic-b', SPEC, straight(300), [], 11)];
  const [a1, b1] = mk(), [a2, b2] = mk();
  a1.s = a2.s = 40;
  run([a1, b1], 20); run([a2, b2], 20);
  assert.equal(a1.s, a2.s); assert.equal(b1.s, b2.s);
});

// ---- the real Wuse II network
const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const R = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const G: RoadGraph = buildRoadGraph(D.roads, (id) => R.roads.find((r: { osmId: number }) => r.osmId === id)?.widthM ?? 7);
const onLayer = makeLayerTest(R.layers);
const drivable = (x: number, z: number) => ['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'].some((l) => onLayer(l, x, z));

test('real network: cars on Wuse II lanes stay on the carriageway, never overlap, and keep moving', () => {
  // routes between through-road nodes, inside the surface (deterministic choice)
  const T = D.terrain, x0 = T.origin[0] + 30, z0 = T.origin[1] + 30, x1 = T.origin[0] + T.step * (T.size - 1) - 30, z1 = T.origin[1] + T.step * (T.heights.length / T.size - 1) - 30;
  const nodes = G.nodes.filter((n) => n.x > x0 && n.x < x1 && n.z > z0 && n.z < z1 && n.edges.some((e) => G.edges[e].highway !== 'service' && G.edges[e].widthM >= 6));
  const cars: TrafficCar[] = [];
  for (let i = 0; cars.length < 8 && i < 200; i++) {
    const a = nodes[(i * 37) % nodes.length], b = nodes[(i * 91 + 13) % nodes.length];
    if (Math.hypot(a.x - b.x, a.z - b.z) < 150) continue;
    const r = routeBetween(G, a.x, a.z, b.x, b.z, 'drive');
    if (!r || r.length < 120) continue;
    const lane = lanePath(r.points, laneOffsets(G, r.edgeAt));
    const car = makeTrafficCar(`traffic-${cars.length}`, SPEC, lane, routeJunctions(G, r, lane), 8.5);
    // not on top of another
    if (cars.some((o) => overlap(trafficPose(o), trafficPose(car)) || Math.hypot(trafficPose(o).x - trafficPose(car).x, trafficPose(o).z - trafficPose(car).z) < 12)) continue;
    cars.push(car);
  }
  assert.ok(cars.length >= 6, `cars ${cars.length}`);
  assert.ok(cars.some((c) => c.junctions.length > 0), 'routes pass junctions');
  let samples = 0, off = 0, touch = 0;
  const start = cars.map((c) => c.s);
  run(cars, 90, { obstacles: [] }, (t) => {
    if (Math.round(t * 30) % 6) return;
    for (const c of cars) { const p = trafficPose(c); samples++; if (!drivable(p.x, p.z)) off++; }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (overlap(trafficPose(cars[i]), trafficPose(cars[j]), SPEC.length - 0.2, SPEC.width - 0.1)) touch++;
  });
  assert.ok(off / samples < 0.01, `off the carriageway ${(100 * off / samples).toFixed(2)} % of samples`);
  assert.equal(touch, 0, 'no two cars overlap');
  const moved = cars.filter((c, i) => c.s - start[i] > 100).length;
  assert.ok(moved >= cars.length - 1, `moved ${moved}/${cars.length}`);
});

// ---- signals (the mapped OSM signal heads)
const east = JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/features/wuse2-e1.json', import.meta.url), 'utf8'));
const feats: SignalFeature[] = east.features.filter((f: { kind: string }) => f.kind === 'signals');

test('signals: the four mapped heads form one junction with two phases, never green together', () => {
  const js = groupSignals(feats);
  assert.equal(js.length, 1);
  const j = js[0];
  assert.equal(j.heads.length, 4);
  assert.deepEqual(j.phases, ['Aminu Kano Crescent', 'Kashim Ibrahim Way']);
  const cyc = cycleOf(2);
  assert.equal(cyc, 2 * (SIGNAL_TIMING.green + SIGNAL_TIMING.amber + SIGNAL_TIMING.allRed));
  const seen = { green: 0, amber: 0, red: 0 };
  for (let t = 0; t < cyc * 2; t += 0.25) {
    const a = aspectAt(j, j.phases[0], t), b = aspectAt(j, j.phases[1], t);
    assert.ok(a === 'red' || b === 'red', `t ${t}: ${a} / ${b}`);
    seen[a]++;
  }
  // each road: green 18 s, amber 3 s, red the rest, per cycle
  assert.equal(seen.green * 0.25 / 2, SIGNAL_TIMING.green);
  assert.equal(seen.amber * 0.25 / 2, SIGNAL_TIMING.amber);
});

test('signals: a head controls the traffic passing it into the junction, not traffic leaving or crossing', () => {
  const j = groupSignals(feats)[0];
  for (const h of j.heads) {
    // heading into the junction past this head (along its road)
    const into = [j.centre[0] - h.x, j.centre[1] - h.z], L = Math.hypot(into[0], into[1]);
    const along = Math.sign(h.dir[0] * into[0] + h.dir[1] * into[1]) || 1;
    const hx = h.dir[0] * along, hz = h.dir[1] * along;
    const c = controllingHead(j, h.x - hx * 25, h.z - hz * 25, hx, hz);
    assert.ok(c && c.head.id === h.id && Math.abs(c.d - 25) < 0.5, `${h.id} controls its approach (${c?.head.id}, ${c?.d})`);
    assert.equal(controllingHead(j, h.x + hx * 5, h.z + hz * 5, hx, hz)?.head.id === h.id, false, 'past the head: no longer');
    assert.equal(controllingHead(j, h.x - hx * 25, h.z - hz * 25, -hx, -hz)?.head.id === h.id, false, 'leaving the junction: not controlled');
    void L;
  }
});

test('a car parked in the lane: passes it on the left where the road is wide enough, clear of it; waits where it is not', () => {
  const parked: TrafficObstacle = { id: 'owned-car', x: 0.2, z: 80, yaw: 0, length: 4.6, width: 1.8, speed: 0 };
  const wide = (x: number) => Math.abs(x) < 5.5;
  const c = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  let minClear = Infinity, maxOff = 0;
  run([c], 60, { obstacles: [parked], drivable: wide }, () => {
    const p = trafficPose(c);
    // clearance between the two bodies (side by side while passing)
    if (Math.abs(p.z - 80) < (4.6 + SPEC.length) / 2) minClear = Math.min(minClear, Math.abs(p.x - 0.2) - (1.8 + SPEC.width) / 2);
    maxOff = Math.max(maxOff, Math.abs(p.x));
    assert.ok(!overlap(p, parked, SPEC.length, SPEC.width), 'never into the parked car');
  });
  assert.ok(trafficPose(c).z > 150, `went past it (z ${trafficPose(c).z.toFixed(0)})`);
  assert.ok(minClear >= 0.4, `clearance ${minClear.toFixed(2)} m`);
  assert.ok(Math.abs(trafficPose(c).x) < 0.05, 'back in its lane');
  assert.ok(maxOff < 4, `pulled out ${maxOff.toFixed(2)} m`);
  // a narrow street: no room to go round, it waits
  const n = makeTrafficCar('traffic-2', SPEC, straight(300), [], 9);
  run([n], 40, { obstacles: [parked], drivable: (x) => Math.abs(x) < 1.6 });
  assert.ok(trafficPose(n).z < 80 - 2.3 - SPEC.length / 2, 'waited behind it');
});

test('passing waits for an oncoming car on that side, then goes', () => {
  const parked: TrafficObstacle = { id: 'owned-car', x: 0, z: 80, yaw: 0, length: 4.6, width: 1.8, speed: 0 };
  const c = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  // an oncoming traffic car in the other lane (3 m to the left), driving toward it
  const back: XZ[] = Array.from({ length: 121 }, (_, i) => [3, 240 - i * 2] as XZ);
  const o = makeTrafficCar('traffic-2', SPEC, back, [], 8); o.s = 20; o.v = 8;
  let passedBeforeOncoming = false, touch = 0;
  run([c, o], 60, { obstacles: [parked], drivable: (x) => Math.abs(x) < 5.5 }, () => {
    const a = trafficPose(c), b = trafficPose(o);
    if (c.pass && b.z > a.z + 2) passedBeforeOncoming = true;
    if (overlap(a, b)) touch++;
  });
  assert.equal(passedBeforeOncoming, false, 'did not pull out while the oncoming car was coming');
  assert.equal(touch, 0);
  assert.ok(trafficPose(c).z > 150, 'passed once it had gone by');
});

test('a car holding a junction but stuck before it gives the junction up', () => {
  // A (major road) holds the junction at s 100, but a parked car blocks it before the junction on a narrow road
  const A = makeTrafficCar('traffic-A', SPEC, straight(220), [{ id: 'j', s: 100, minor: false, entry: 'south' }], 9); A.s = 60;
  const block: TrafficObstacle = { id: 'van', x: 0, z: 90, yaw: 0, length: 4.6, width: 1.8, speed: 0 };
  const westToEast: XZ[] = Array.from({ length: 111 }, (_, i) => [-100 + i * 2, 100] as XZ);
  const B = makeTrafficCar('traffic-B', SPEC, westToEast, [{ id: 'j', s: 100, minor: true, entry: 'west' }], 9); B.s = 40;
  run([A, B], 50, { obstacles: [block], drivable: (x, z) => Math.abs(x) < 1.6 || Math.abs(z - 100) < 3.5 });
  assert.ok(trafficPose(B).x > 20, `the crossing car went through (x ${trafficPose(B).x.toFixed(0)})`);
});

test('a traffic car stopped at the end of its route is a parked car to the others: they go round it', () => {
  // car A's route ends at z 80 (it stops there for good); car B on a longer route comes up behind it
  const A = makeTrafficCar('traffic-A', SPEC, straight(82), [], 8); A.s = 60;
  const B = makeTrafficCar('traffic-B', SPEC, straight(300), [], 9);
  let touch = 0;
  run([A, B], 60, { obstacles: [], drivable: (x) => Math.abs(x) < 5.5 }, () => { if (overlap(trafficPose(A), trafficPose(B))) touch++; });
  assert.equal(A.reason, 'end');
  assert.equal(touch, 0);
  assert.ok(trafficPose(B).z > 150, `B went past it (z ${trafficPose(B).z.toFixed(0)})`);
});

test('traffic queues behind a stopped bus and resumes once it moves away', () => {
  const bus: TrafficObstacle = { id: 'estate_public_bus', keepLane: true, x: 0, z: 80,
    yaw: 0, length: 10.5, width: 2.56, speed: 0 };
  const car = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  run([car], 35, { obstacles: [bus], drivable: x => Math.abs(x) < 5.5 }, () => {
    const pose = trafficPose(car);
    assert.equal(car.pass, null);
    assert.ok(!overlap(pose, bus, SPEC.length, SPEC.width));
  });
  assert.ok(trafficPose(car).z < 80 - (bus.length + SPEC.length) / 2);
  run([car], 18);
  assert.ok(trafficPose(car).z > 100);
});

test('a standoff: two stopped cars in each other\'s way get out of it (one backs up), without touching', () => {
  // two lanes that merge at a shallow angle; the cars have stopped nose by nose, each in the other's lane
  const merge = (side: number): XZ[] => [...Array.from({ length: 30 }, (_, i) => [side * (30 - i) * 0.35, i * 2] as XZ), ...Array.from({ length: 100 }, (_, i) => [0, 60 + i * 2] as XZ)];
  const a = makeTrafficCar('traffic_a', SPEC, merge(1), [], 8), b = makeTrafficCar('traffic_b', SPEC, merge(-1), [], 8);
  // as far into the merge as they go without touching
  for (a.s = b.s = 20; !overlap(trafficPose(a), trafficPose(b), SPEC.length, SPEC.width + 0.2); a.s = b.s += 0.1);
  a.s = b.s -= 0.1;
  const s0 = a.s;
  let touched = false, backed = 0;
  run([a, b], 90, { obstacles: [] }, () => { if (overlap(trafficPose(a), trafficPose(b))) touched = true; backed = Math.max(backed, s0 - Math.min(a.s, b.s)); });
  assert.equal(touched, false, 'they never touch');
  assert.ok(backed > 1.9 && backed < 8.6, `one backs up a little: ${backed.toFixed(1)} m`);
  assert.ok(a.s > s0 + 80 && b.s > s0 + 80, `both drive on: ${(a.s - s0).toFixed(0)} m and ${(b.s - s0).toFixed(0)} m`);
});

test('a queue is not a standoff: cars waiting behind a stopped one do not back up', () => {
  const lead = makeTrafficCar('traffic_1', SPEC, straight(300), [], 0.001), next = makeTrafficCar('traffic_2', SPEC, straight(300), [], 8);
  lead.s = 60; next.s = 40;
  let back = 0, last = next.s;
  run([lead, next], 60, { obstacles: [] }, () => { back = Math.max(back, last - next.s); last = next.s; });
  assert.equal(back, 0);
  assert.equal(next.backing, null);
});

test('a standing car across its way that waits for it: backs up to let it by, then drives on; not for a parked car or a person', () => {
  // the player's car, stopped at a crossing with its front in the lane; it goes as soon as there is room ahead of it
  const c = makeTrafficCar('traffic-1', SPEC, straight(300), [], 9);
  const mine: TrafficObstacle = { id: 'owned-car', x: -2, z: 80, yaw: Math.PI / 2, length: 4.5, width: 1.8, speed: 0 };
  let went = 0, backs = 0, was = false, met = false;
  run([c], 60, { obstacles: [mine], drivable: (x) => Math.abs(x) < 1.6 }, (t) => {
    const p = trafficPose(c);
    if (c.stoppedFor > 1) met = true;
    if (!went && met && 80 - p.z - SPEC.length / 2 > 6) went = t; // more room than it stops with
    if (went) { mine.speed = 5; mine.x += 5 / 30; }
    if (c.backing && !was) backs++;
    was = !!c.backing;
    assert.ok(!overlap(p, mine), 'never into it');
  });
  assert.ok(went > 0 && went < 40, `let it by at ${went.toFixed(0)} s`);
  assert.equal(backs, 1, 'backed up once');
  assert.ok(trafficPose(c).z > 150, 'and drove on');
  // one that stays: it backs up a few times only, then waits
  const d = makeTrafficCar('traffic-2', SPEC, straight(300), [], 9);
  let n = 0; was = false;
  run([d], 240, { obstacles: [{ ...mine, x: -2, speed: 0 }], drivable: (x) => Math.abs(x) < 1.6 }, () => { if (d.backing && !was) n++; was = !!d.backing; });
  assert.ok(n >= 1 && n <= 3, `backed up ${n} times for a car that stays`);
  for (const [name, o] of [['parked along the lane', { ...mine, x: 0, yaw: 0, speed: 0 }], ['a person', { ...mine, x: 0, speed: 0, length: 0.8, width: 0.8 }]] as const) {
    const e = makeTrafficCar('traffic-3', SPEC, straight(300), [], 9);
    run([e], 40, { obstacles: [o], drivable: (x) => Math.abs(x) < 1.6 }, () => assert.ok(!e.backing, `${name}: waits, does not back up`));
  }
});
