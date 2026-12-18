/**
 * H02 (18 Dec 2026): the road to New Dawn Community. The FICTIONAL access lane (world/link/newDawnLane.ts) joins the real
 * Herbert Macaulay Way at one shared node, is never mixed into the OpenStreetMap road lists, and the round trip from Aminu
 * Kano Crescent exists in the game's network with the one-way rules obeyed. Its surface patch fits the tile as built.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyse } from '../../tools/geo/wuse2-connectivity.ts';
import { planTurn } from '../../apps/client/src/gameplay/turnManeuver.ts';
import { SALOON } from '../../apps/client/src/gameplay/carPhysics.ts';
import { LANE_END, LANE_HEAD_OPENING, LANE_HEAD_R, LANE_ID, LANE_JOINS_OSM_WAY, LANE_JUNCTION, LANE_LINE, LANE_NAME, LANE_TILE, LANE_WIDTH, withLane, type LanePatch } from '../../apps/client/src/world/link/newDawnLane.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

type XZ = [number, number];
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const A = analyse();
const { net, g } = A;
const patch = read('apps/client/public/geo/fictional/new-dawn-lane.json') as LanePatch & { evidence: string; note: string };
const road = read(`apps/client/public/geo/tiles/${LANE_TILE}/roads.json`);
const AKC: XZ = [-1832.57, -1122.63]; // Aminu Kano Crescent (the H01 plan's reference point)

test('the lane is fictional, labelled so, and in no OpenStreetMap road list', () => {
  assert.equal(patch.evidence, 'ARTISTIC');
  assert.match(patch.note, /FICTIONAL/);
  assert.ok(LANE_ID < 0);
  const streets = read('apps/client/public/geo/streets/wuse-2.json').roads as { osmId: number; name: string | null }[];
  assert.ok(!streets.some((r) => r.osmId === LANE_ID || r.name === LANE_NAME));
  for (const t of read('apps/client/public/geo/tiles/index.json').tiles) assert.ok(!read(`apps/client/public${t.base}tile.json`).roads.some((r: { osmId: number; name: string | null }) => r.osmId < 0 || r.name === LANE_NAME), t.id);
});

test('it joins Herbert Macaulay Way at one node, and nothing else', () => {
  const edges = g.edges.filter((e) => e.osmId === LANE_ID);
  assert.equal(edges.length, 1);
  const ends = [edges[0].from, edges[0].to].map((n) => g.nodes[n]);
  const j = ends.find((n) => n.edges.length > 1)!, end = ends.find((n) => n.edges.length === 1)!;
  assert.ok(Math.hypot(j.x - LANE_JUNCTION[0], j.z - LANE_JUNCTION[1]) < 0.02);
  assert.ok(Math.hypot(end.x - LANE_END[0], end.z - LANE_END[1]) < 0.02);
  assert.deepEqual([...new Set(j.edges.map((e) => g.edges[e].osmId))].sort(), [LANE_ID, LANE_JOINS_OSM_WAY].sort());
  for (const e of j.edges) if (e !== edges[0].id) assert.ok(g.edges[e].oneway, 'the carriageway stays one-way: right in, right out');
});

test('the round trip: Aminu Kano Crescent to the plot and back, one-way rules obeyed', () => {
  const there = net.route(AKC[0], AKC[1], LANE_END[0], LANE_END[1], 'drive', undefined, { a: 'wuse-2', b: 'wuse-2' });
  const back = net.route(LANE_END[0], LANE_END[1], AKC[0], AKC[1], 'drive', undefined, { a: 'wuse-2', b: 'wuse-2' });
  assert.ok(there && back, 'both ways');
  assert.equal(there!.streets.at(-1), LANE_NAME);
  assert.equal(back!.streets[0], LANE_NAME);
  assert.ok(there!.length > 3900 && there!.length < 4200, `in ${there!.length.toFixed(0)} m`);
  assert.ok(back!.length > 4900 && back!.length < 5250, `out ${back!.length.toFixed(0)} m`);
  assert.ok(back!.streets.includes('Samuel Ademulegun Avenue'), 'the legal way back north');
});

test('the surface patch fits the tile as built; the lane is asphalt from the carriageway to the plot, with no kerb across its mouth', () => {
  const merged = withLane(road.layers, patch);
  assert.ok(merged, 'stale patch: run node tools/geo/build-access-lane.mjs');
  const on = makeLayerTest(merged!), was = makeLayerTest(road.layers);
  const [a, b] = LANE_LINE, L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  for (let s = 0; s < L - 0.1; s += 0.5) for (const v of [-LANE_WIDTH / 2 + 0.2, -1.5, 0.01, 1.5, LANE_WIDTH / 2 - 0.2]) {
    const x = a[0] + d[0] * s - d[1] * v, z = a[1] + d[1] * s + d[0] * v;
    assert.ok(on('asphalt', x, z), `asphalt at s ${s}, v ${v}`);
    for (const k of ['edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk']) assert.ok(!on(k, x, z), `${k} at s ${s}, v ${v}`);
  }
  // away from the mouth nothing of the OSM-derived surfaces changed
  for (let x = -560; x <= -300; x += 2.3) for (let z = 1230; z <= 1390; z += 2.3) {
    if (Math.hypot(x - a[0], z - a[1]) < 25 || Math.hypot(x - (a[0] + b[0]) / 2, z - (a[1] + b[1]) / 2) < 32) continue;
    for (const k of Object.keys(road.layers)) assert.equal(on(k, x, z), was(k, x, z), `${k} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test('a car parked at the end of the lane can turn round on the asphalt and leave', () => {
  const merged = withLane(road.layers, patch)!, on = makeLayerTest(merged);
  const [a, b] = LANE_LINE, inYaw = Math.atan2(b[0] - a[0], b[1] - a[1]), outYaw = Math.atan2(a[0] - b[0], a[1] - b[1]);
  const env = { onRoad: (x: number, z: number) => on('asphalt', x, z) || on('markings', x, z), isFree: () => true };
  // where auto drive really stopped in the game (18 Dec 2026), and the same place nearer to and past the end
  for (const [x, z] of [[-443.33, 1339.31], [-441.6, 1338.2], [-445, 1340.4]]) {
    const plan = planTurn({ x, z, yaw: inYaw, speed: 0, steer: 0 }, SALOON, outYaw, env);
    assert.ok(plan.ok && plan.legs <= 3, `from ${x}, ${z}: ${plan.legs} legs ${plan.reason}`);
  }
});

test('the turning circle is open to the community and kerbed everywhere else', () => {
  const merged = withLane(road.layers, patch)!, on = makeLayerTest(merged), [cx, cz] = LANE_END;
  let kerbed = 0;
  for (let i = 0; i < 360; i++) {
    const t = (i * Math.PI) / 180, p = (r: number): XZ => [cx + r * Math.cos(t), cz + r * Math.sin(t)], z = p(LANE_HEAD_R)[1];
    assert.ok(on('asphalt', ...p(LANE_HEAD_R - 0.2)), `asphalt at ${i}°`);
    const opening = Math.cos(t) < 0 && z > LANE_HEAD_OPENING[0] + 0.3 && z < LANE_HEAD_OPENING[1] - 0.3;
    if (opening) for (const r of [0.05, 0.1, 0.3, 0.6, 1, 2]) for (const k of ['edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk']) assert.ok(!on(k, p(LANE_HEAD_R)[0] - r, z), `${k} ${r} m west of the opening at ${i}°`); // due west, the way the street runs
    else if (on('edgeKerb', ...p(LANE_HEAD_R + 0.08))) kerbed++;
  }
  assert.ok(kerbed > 230, `${kerbed} of 360 degrees kerbed (the rest: the opening and the lane itself)`);
  // the kerb's drawn face follows its outline: no outline may cross the opening
  for (const ring of merged.edgeKerb.rings as XZ[][]) ring.forEach((q, i) => { const r = ring[(i + 1) % ring.length], x = (q[0] + r[0]) / 2, z = (q[1] + r[1]) / 2; assert.ok(!(x < cx - 7 && x > cx - 12 && Math.abs(z - cz) < LANE_WIDTH / 2 - 0.3), 'no kerb face across the opening'); });
});

test('a patch made for another build of the tile is refused, not misapplied', () => {
  const other = { ...road.layers, asphalt: { ...road.layers.asphalt, idx: road.layers.asphalt.idx.slice(3) } };
  assert.equal(withLane(other, patch), null);
});
