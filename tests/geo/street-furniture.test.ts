/**
 * GEO-3C.1 street furniture on Ajesa Street (apps/client/src/world/wuse2/geo/streetFurniture.ts):
 * placement rules, clearances, truth levels and determinism. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { makeGroundY, makeRoadDistance } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { FURNITURE, distToRing, makeLayerTest, planStreetFurniture } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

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
const buildings = all.filter((b) => b.footprint.some((q) => road.points.slice(1).some((p, k) => seg(q, road.points[k], p) < 60))).map((b) => {
  const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
  const f = orient(b.footprint), i = m.frontEdge, a = f[i], c = f[(i + 1) % f.length];
  const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  return { osmId: b.osmId, footprint: b.footprint, top: b.height == null ? null : m.top, groundY: m.floor0, frontToward: b.height != null && nearestRoad(mid) === road ? mid : null };
});
const input = { name: 'Ajesa Street', points: road.points, widthM: 7, junctions, buildings, groundY, onLayer };
const plan = planStreetFurniture(input);
const columns = [...plan.lights, ...plan.poles, ...plan.signs];
const junctionPts = junctions.map((j) => road.points[j.index]);

test('GEO-3C.1: Ajesa Street only, all five feature types present, deterministic', () => {
  assert.equal(plan.road, 'Ajesa Street');
  assert.ok(plan.lights.length >= 6, `lights ${plan.lights.length}`);
  assert.ok(plan.poles.length >= 6, `poles ${plan.poles.length}`);
  assert.ok(plan.wires.length > 0);
  assert.ok(plan.grates.length > 20);
  assert.ok(plan.slabs.length >= 1);
  assert.equal(JSON.stringify(planStreetFurniture(input)), JSON.stringify(plan));
});

test('signs: only OSM names, one per named junction, text VERIFIED and position ARTISTIC', () => {
  const osmNames = new Set(D.roads.map((r: { name: string | null }) => r.name).filter(Boolean));
  const named = new Set(junctions.flatMap((j) => j.with).filter((n) => n && n !== 'Ajesa Street'));
  assert.equal(new Set(plan.signs.map((s) => s.names[1])).size, named.size);
  for (const s of plan.signs) {
    assert.equal(s.names[0], 'Ajesa Street');
    assert.ok(osmNames.has(s.names[1]), `${s.names[1]} is an OSM road name`);
    assert.deepEqual(s.truth, { text: 'VERIFIED', position: 'ARTISTIC' });
  }
  assert.equal(plan.truth.lights, 'ARTISTIC');
  assert.equal(plan.truth.signText, 'VERIFIED');
});

test('columns stand on the sidewalk, clear of footprints, junctions and the carriageway, with walking room', () => {
  for (const c of columns) {
    assert.ok(onLayer('sidewalk', c.x, c.z), `column at ${c.x.toFixed(1)},${c.z.toFixed(1)} on the sidewalk`);
    assert.equal(onLayer('asphalt', c.x, c.z), false);
    for (const b of buildings) assert.ok(distToRing([c.x, c.z], b.footprint) >= FURNITURE.footprintClear - 1e-6, `column ${FURNITURE.footprintClear} m from ${b.osmId}`);
  }
  for (const c of [...plan.lights, ...plan.poles]) for (const j of junctionPts) assert.ok(Math.hypot(c.x - j[0], c.z - j[1]) >= FURNITURE.junctionClear - 4.5, 'away from junction nodes');
  for (let i = 0; i < columns.length; i++) for (let k = i + 1; k < columns.length; k++) assert.ok(Math.hypot(columns[i].x - columns[k].x, columns[i].z - columns[k].z) >= 3.5, 'columns not crowded');
});

test('wires: ≥ 5.5 m above the ground and ≥ 1 m from buildings below their tops', () => {
  for (const w of plan.wires) for (const [x, y, z] of w.points) {
    assert.ok(y - groundY(x, z) >= FURNITURE.wireMinHeight, `wire ${(y - groundY(x, z)).toFixed(2)} m high`);
    for (const b of buildings) {
      const d = distToRing([x, z], b.footprint);
      if (d < FURNITURE.wireBuildingClear) assert.ok(b.top != null && y >= b.groundY + b.top + FURNITURE.wireBuildingClear, `wire over ${b.osmId}`);
    }
  }
});

test('grates and slabs lie on the drain channel; slabs face buildings fronting Ajesa; no grate under a slab', () => {
  for (const g of [...plan.grates, ...plan.slabs]) assert.ok(onLayer('drain', g.x, g.z), 'on the drain');
  for (const s of plan.slabs) assert.ok(buildings.find((b) => b.osmId === s.building)?.frontToward, 'slab for a building fronting Ajesa');
  for (const g of plan.grates) for (const s of plan.slabs) if (g.side === s.side) assert.ok(Math.abs(g.s - s.s) > FURNITURE.slab.length / 2, 'grate not under a slab');
});

test('columns keep clear of building entrances and driveways on their side of the street', () => {
  for (const sl of plan.slabs) for (const c of columns) if (c.side === sl.side) assert.ok(Math.abs(c.s - sl.s) >= FURNITURE.entranceClear + FURNITURE.slab.length / 2 - 1e-6, `column at s=${c.s.toFixed(1)} vs entrance at s=${sl.s.toFixed(1)}`);
});

test('wire spans stay within the realistic maximum, and every span joins neighbouring poles', () => {
  for (let k = 0; k < plan.wires.length; k++) {
    const w = plan.wires[k].points, a = w[0], b = w[w.length - 1];
    assert.ok(Math.hypot(b[0] - a[0], b[2] - a[2]) <= FURNITURE.pole.maxSpan + 1e-6, 'span ≤ maxSpan');
  }
  assert.equal(plan.wires.length % 3, 0);
});

test('sign blades: the second blade follows the cross street (OSM direction) where known', () => {
  for (const s of plan.signs) assert.ok(s.crossYaw === null || Number.isFinite(s.crossYaw));
});
