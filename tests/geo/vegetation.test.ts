/**
 * GEO-3C.2 vegetation on Ajesa Street (apps/client/src/world/wuse2/geo/vegetation.ts): placement rules,
 * clearances (roads, sidewalk, buildings, furniture, wires, junction sight lines, entrances),
 * truth level and determinism. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, classify, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { makeGroundY, makeRoadDistance } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest, planStreetFurniture } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { SPECIES, VEG, planVegetation, ringDistance, vegInputFrom, wireAbove } from '../../apps/client/src/world/wuse2/geo/vegetation.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const RJ = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const groundY = makeGroundY(D.terrain);
const onLayer = makeLayerTest(RJ.layers);
const road = D.roads.find((r: { name: string }) => r.name === 'Ajesa Street') as { name: string; points: XZ[] };
const seg = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
const nearestRoad = (p: XZ) => { let best = { d: Infinity, r: road }; for (const r of D.roads) for (let k = 1; k < r.points.length; k++) { const d = seg(p, r.points[k - 1], r.points[k]); if (d < best.d) best = { d, r }; } return best.r; };
const junctions = road.points.map((p, i) => ({ index: i, with: D.roads.filter((r: { points: XZ[] }) => r !== road && r.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5)).map((r: { name: string | null }) => r.name) })).filter((j) => j.with.length);
const opt = { groundY, roadDistance: makeRoadDistance(D.roads) };
const all = D.buildings as KitBuilding[];
const near = all.filter((b) => b.footprint.some((q) => road.points.slice(1).some((p, k) => seg(q, road.points[k], p) < 60))).map((b) => {
  const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
  const f = orient(b.footprint), i = m.frontEdge, a = f[i], c = f[(i + 1) % f.length];
  const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  return { osmId: b.osmId, footprint: b.footprint, top: b.height == null ? null : m.top, groundY: m.floor0, frontToward: b.height != null && nearestRoad(mid) === road ? mid : null, archetype: classify(b).archetype };
});
const furniture = planStreetFurniture({ name: 'Ajesa Street', points: road.points, widthM: 7, junctions, buildings: near, groundY, onLayer });
const input = vegInputFrom({ name: 'Ajesa Street', points: road.points, widthM: 7, junctionIndices: junctions.map((j) => j.index), near, furniture, groundY, onLayer });
const plan = planVegetation(input);
const ROAD = ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'];
const cum = [0];
for (let k = 1; k < road.points.length; k++) cum.push(cum[k - 1] + Math.hypot(road.points[k][0] - road.points[k - 1][0], road.points[k][1] - road.points[k - 1][1]));
const junctionPts = junctions.map((j) => road.points[j.index]);
const tall = [...plan.trees.map((t) => ({ x: t.x, z: t.z, h: t.height })), ...plan.shrubs.map((s) => ({ x: s.x, z: s.z, h: s.height + (s.kind === 'topiary' ? 0.45 : 0) }))];

test('GEO-3C.2: Ajesa Street only, every placement ARTISTIC, deterministic across runs', () => {
  assert.equal(plan.road, 'Ajesa Street');
  assert.equal(plan.truth, 'ARTISTIC');
  assert.ok(plan.trees.length >= 15, `trees ${plan.trees.length}`);
  assert.ok(plan.hedges.length >= 3, `hedges ${plan.hedges.length}`);
  assert.ok(plan.shrubs.length >= 3, `shrubs ${plan.shrubs.length}`);
  assert.equal(JSON.stringify(planVegetation(input)), JSON.stringify(plan));
  // Every species is present, sizes inside each species' range.
  for (const sp of Object.keys(SPECIES)) assert.ok(plan.trees.some((t) => t.species === sp), `${sp} present`);
  for (const t of plan.trees) {
    const r = SPECIES[t.species];
    assert.ok(t.height >= r.height[0] - 1e-9 && t.height <= r.height[1] + 1e-9 && t.crown >= r.crown[0] - 1e-9 && t.crown <= r.crown[1] + 1e-9, `${t.species} size`);
  }
});

test('natural distribution: irregular spacing, both sides, no uniform rows', () => {
  for (const side of [1, -1]) {
    const s = plan.trees.filter((t) => t.side === side).map((t) => t.s).sort((a, b) => a - b);
    assert.ok(s.length >= 4, `side ${side}: ${s.length} trees`);
    const gaps = s.slice(1).map((v, i) => v - s[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
    assert.ok(sd / mean > 0.15, `side ${side} spacing varies (cv ${(sd / mean).toFixed(2)})`);
  }
  assert.ok(new Set(plan.trees.map((t) => t.species)).size >= 4);
  assert.ok(new Set(plan.trees.map((t) => t.yaw.toFixed(5))).size === plan.trees.length, 'rotations differ');
});

test('trunks off the carriageway, kerbs, gutter and drain; sidewalk pits leave walking width', () => {
  for (const t of plan.trees) {
    for (const l of ROAD) assert.equal(onLayer(l, t.x, t.z), false, `${t.species} at ${t.x.toFixed(1)},${t.z.toFixed(1)} not on ${l}`);
    if (t.zone === 'frontage') assert.equal(onLayer('sidewalk', t.x, t.z), false, 'frontage tree not on the sidewalk');
  }
  for (const s of plan.shrubs) for (const l of [...ROAD, 'sidewalk']) assert.equal(onLayer(l, s.x, s.z), false, `${s.kind} not on ${l}`);
  for (const h of plan.hedges) for (const p of [h.a, h.b]) for (const l of [...ROAD, 'sidewalk']) assert.equal(onLayer(l, p[0], p[2]), false, `hedge end not on ${l}`);
});

test('no foliage through walls or roofs: crowns, shrubs and hedges clear of every footprint', () => {
  for (const b of near) {
    for (const t of plan.trees) assert.ok(ringDistance([t.x, t.z], b.footprint) >= t.crown + VEG.crownWallClear - 1e-6, `${t.species} crown clear of ${b.osmId}`);
    for (const s of plan.shrubs) assert.ok(ringDistance([s.x, s.z], b.footprint) >= s.radius, `shrub clear of ${b.osmId}`);
    for (const h of plan.hedges) for (let u = 0; u <= 1; u += 0.1) {
      const x = h.a[0] + (h.b[0] - h.a[0]) * u, z = h.a[2] + (h.b[2] - h.a[2]) * u;
      assert.ok(ringDistance([x, z], b.footprint) >= h.width / 2, `hedge clear of ${b.osmId}`);
    }
  }
});

test('clear of streetlights, poles and signs; no large trees under the overhead wires', () => {
  for (const t of plan.trees) {
    for (const c of input.columns) assert.ok(Math.hypot(c.x - t.x, c.z - t.z) >= VEG.columnClear, `${t.species} ${VEG.columnClear} m from a ${c.kind}`);
    const w = wireAbove([t.x, t.z], t.crown + 1.0, input.wires);
    if (w != null) {
      assert.ok(t.y + t.height <= w - VEG.wireClear + 0.2, `${t.species} top ${(t.y + t.height).toFixed(1)} below wires ${w.toFixed(1)}`);
      assert.ok(!SPECIES[t.species].big, `no large ${t.species} under the wires`);
    }
    for (const h of input.lightHeads) if (Math.hypot(h.x - t.x, h.z - t.z) < t.crown + 1.2) assert.ok(t.y + t.height <= h.y - 1.5 + 0.2, 'crown below the streetlight head');
  }
});

test('junction sight lines and entrances kept clear', () => {
  for (const it of tall) if (it.h > 0.8) for (const j of junctionPts) assert.ok(Math.hypot(it.x - j[0], it.z - j[1]) >= VEG.junctionClear - 9, `${it.h.toFixed(1)} m planting away from the junction`);
  for (const t of plan.trees) for (const e of input.entrances) if (e.side === t.side) assert.ok(Math.abs(e.s - t.s) >= VEG.entranceClear - 1e-6, 'tree clear of an entrance');
  // stations of junction nodes along the street: no tree within junctionClear (measured along the street)
  const js = junctions.map((j) => cum[j.index]);
  for (const t of plan.trees) for (const s of js) assert.ok(Math.abs(t.s - s) >= VEG.junctionClear - 1.01, `tree at s=${t.s.toFixed(0)} away from junction s=${s.toFixed(0)}`);
});
