/**
 * Wuse II district environment (apps/client/src/world/wuse2/geo/district.ts, compounds.ts, commercial.ts):
 * coverage, the approved Ajesa plans kept exactly, clearances of furniture, vegetation, compound
 * walls and gates, forecourts and parked vehicles, truth levels, determinism, and footprints and
 * heights left untouched. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { buildMassing, classify, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { makeGroundY, makeRoadDistance } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { distToRing, makeLayerTest, planStreetFurniture, FURNITURE } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { SPECIES, planVegetation, vegInputFrom, wireAbove } from '../../apps/client/src/world/wuse2/geo/vegetation.ts';
import { AJESA_ID, districtStats, planDistrictEnv } from '../../apps/client/src/world/wuse2/geo/district.ts';
import { VEHICLES } from '../../apps/client/src/world/wuse2/geo/commercial.ts';
import { pointSegDist } from '../../apps/client/src/world/wuse2/geo/compounds.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const RJ = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const hashBuildings = () => crypto.createHash('sha256').update(JSON.stringify(D.buildings.map((b: KitBuilding) => [b.osmId, b.footprint, b.height]))).digest('hex');
const before = hashBuildings();
const groundY = makeGroundY(D.terrain), onLayer = makeLayerTest(RJ.layers);
const t = D.terrain;
const bounds = { min: [t.origin[0], t.origin[1]] as XZ, max: [t.origin[0] + t.step * (t.size - 1), t.origin[1] + t.step * (t.heights.length / t.size - 1)] as XZ };
const input = { roads: D.roads, roadMeta: RJ.roads, buildings: D.buildings, groundY, roadDistance: makeRoadDistance(D.roads), onLayer, bounds };
const env = planDistrictEnv(input);
const stats = districtStats(env);
const ROAD = ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'];
const onRoad = (x: number, z: number) => ROAD.some((l) => onLayer(l, x, z));
const fps = D.buildings as KitBuilding[];
const allF = [env.ajesa.furniture, ...env.streets.map((s) => s.furniture)];
const allV = [env.ajesa.veg, ...env.streets.map((s) => s.veg)];

test('coverage: every kerbed street furnished and planted; compounds, frontages and vehicles present', () => {
  assert.ok(stats.streets >= 15, `streets ${stats.streets}`);
  assert.ok(stats.lights >= 80 && stats.poles >= 40 && stats.signs >= 8 && stats.grates >= 300, JSON.stringify(stats));
  assert.ok(stats.trees >= 150 && stats.hedges >= 100, `trees ${stats.trees}, hedges ${stats.hedges}`);
  assert.ok(stats.compounds >= 60 && stats.gates >= 40, `compounds ${stats.compounds}, gates ${stats.gates}`);
  assert.ok(stats.forecourts >= 30 && stats.parkingBays >= 50, `forecourts ${stats.forecourts}, bays ${stats.parkingBays}`);
  assert.ok(stats.vehicles >= 40 && stats.vehicles <= 160, `vehicles ${stats.vehicles}`);
  for (const sp of Object.keys(SPECIES)) assert.ok((stats.treesBySpecies as Record<string, number>)[sp] > 5, `${sp} planted`);
});

test('the approved Ajesa Street plans are kept exactly', () => {
  const road = D.roads.find((r: { osmId: number }) => r.osmId === AJESA_ID);
  const seg = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
  const nearestRoad = (p: XZ) => { let best = { d: Infinity, r: road }; for (const r of D.roads) for (let k = 1; k < r.points.length; k++) { const d = seg(p, r.points[k - 1], r.points[k]); if (d < best.d) best = { d, r }; } return best.r; };
  const junctions = road.points.map((p: XZ, i: number) => { const others = D.roads.filter((r: { points: XZ[] }) => r !== road && r.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5)); return { index: i, with: others.map((r: { name: string | null }) => r.name), withDirs: others.map((r: { points: XZ[] }) => { const k = r.points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5); const o = r.points[k + 1] ?? r.points[k - 1]; if (!o) return null; const L = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1; return [(o[0] - p[0]) / L, (o[1] - p[1]) / L] as XZ; }) }; }).filter((j: { with: unknown[] }) => j.with.length);
  const opt = { groundY, roadDistance: makeRoadDistance(D.roads) };
  const near = fps.filter((b) => b.footprint.some((q) => road.points.slice(1).some((p: XZ, k: number) => seg(q, road.points[k], p) < 60))).map((b) => {
    const m = buildMassing(b, opt, emptyMesh(), emptyMesh()); const f = orient(b.footprint), i = m.frontEdge, a = f[i], c = f[(i + 1) % f.length]; const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    return { osmId: b.osmId, footprint: b.footprint, top: b.height == null ? null : m.top, groundY: m.floor0, frontToward: b.height != null && nearestRoad(mid) === road ? mid : null, archetype: classify(b).archetype };
  });
  const furniture = planStreetFurniture({ name: 'Ajesa Street', points: road.points, widthM: 7, junctions, buildings: near, groundY, onLayer });
  const veg = planVegetation(vegInputFrom({ name: 'Ajesa Street', points: road.points, widthM: 7, junctionIndices: junctions.map((j: { index: number }) => j.index), near, furniture, groundY, onLayer }));
  assert.equal(JSON.stringify(env.ajesa.furniture), JSON.stringify(furniture));
  assert.equal(JSON.stringify(env.ajesa.veg), JSON.stringify(veg));
  assert.equal(env.ajesa.veg.trees.length, 26);
});

test('furniture: columns on the sidewalk, clear of footprints and of each other across streets; wires high and clear', () => {
  const cols = allF.flatMap((f) => [...f.lights, ...f.poles, ...f.signs]);
  for (const c of cols) {
    assert.ok(onLayer('sidewalk', c.x, c.z), `column on the sidewalk at ${c.x.toFixed(1)},${c.z.toFixed(1)}`);
    assert.equal(onLayer('asphalt', c.x, c.z), false);
    for (const b of fps) assert.ok(distToRing([c.x, c.z], b.footprint) >= FURNITURE.footprintClear - 1e-6);
  }
  for (let i = 0; i < cols.length; i++) for (let k = i + 1; k < cols.length; k++) assert.ok(Math.hypot(cols[i].x - cols[k].x, cols[i].z - cols[k].z) >= 3.5, 'columns not crowded');
  for (const f of allF) for (const w of f.wires) for (const [x, y, z] of w.points) assert.ok(y - groundY(x, z) >= FURNITURE.wireMinHeight);
  for (const f of allF) for (const g of [...f.grates, ...f.slabs]) assert.ok(onLayer('drain', g.x, g.z), 'grate/slab on the drain');
});

test('signs: OSM names only (VERIFIED), each name pair once per junction', () => {
  const names = new Set(D.roads.map((r: { name: string | null }) => r.name).filter(Boolean));
  const signs = allF.flatMap((f) => f.signs);
  for (const s of signs) { for (const n of s.names) assert.ok(names.has(n), `${n} is an OSM name`); assert.deepEqual(s.truth, { text: 'VERIFIED', position: 'ARTISTIC' }); }
  for (let i = 0; i < signs.length; i++) for (let k = i + 1; k < signs.length; k++) {
    const same = [...signs[i].names].sort().join('|') === [...signs[k].names].sort().join('|');
    if (same) assert.ok(Math.hypot(signs[i].x - signs[k].x, signs[i].z - signs[k].z) >= 60, `${signs[i].names.join(' / ')} signed once`);
  }
});

test('vegetation: trunks off roads, crowns clear of buildings, out of paving, walls and wires', () => {
  const walls = env.compounds.flatMap((c) => c.walls);
  const paved = [...env.frontages.map((f) => f.paved), ...env.compounds.filter((c) => c.apron).map((c) => c.apron!)];
  const wires = allF.flatMap((f) => f.wires.map((w) => w.points));
  for (const [k, v] of allV.entries()) for (const tr of v.trees) {
    for (const l of ROAD) assert.equal(onLayer(l, tr.x, tr.z), false, `tree not on ${l}`);
    for (const b of fps) assert.ok(distToRing([tr.x, tr.z], b.footprint) >= tr.crown + 0.5 - 1e-6, `crown clear of ${b.osmId}`);
    const w = wireAbove([tr.x, tr.z], tr.crown + 1.0, wires);
    if (w != null) assert.ok(!SPECIES[tr.species].big, `no large ${tr.species} under wires`);
    if (k === 0) continue; // Ajesa: approved plan, made before walls and paving existed
    assert.ok(walls.every(([a, b]) => pointSegDist([tr.x, tr.z], a, b) >= 0.8 - 1e-6), 'trunk clear of walls');
    assert.ok(paved.every((f) => distToRing([tr.x, tr.z], f) >= 0.3 - 1e-6), 'no tree in paving');
  }
});

test('compounds: walls off roads and sidewalks, clear of other buildings; gates reach the road; ARTISTIC', () => {
  for (const c of env.compounds) {
    assert.equal(c.truth, 'ARTISTIC');
    for (const [a, b] of c.walls) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let u = 0; u <= L; u += 0.5) {
        const p: XZ = [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L];
        assert.equal(onRoad(p[0], p[1]) || onLayer('sidewalk', p[0], p[1]), false, `wall of ${c.osmId} off roads and sidewalks`);
        for (const bd of fps) { const d = distToRing(p, bd.footprint); assert.ok(bd.osmId === c.osmId ? d >= 0.6 : d >= 0.45, `wall of ${c.osmId} clear of ${bd.osmId} (${d.toFixed(2)})`); }
      }
    }
    if (c.gate && c.apron) {
      let reaches = false;
      for (let u = 0; u <= 1; u += 0.25) {
        const e: XZ = [c.apron[3][0] + (c.apron[2][0] - c.apron[3][0]) * u, c.apron[3][1] + (c.apron[2][1] - c.apron[3][1]) * u];
        for (let d = -0.4; d <= 1; d += 0.1) { const q: XZ = [e[0] + c.gate.out[0] * d, e[1] + c.gate.out[1] * d]; if (onRoad(q[0], q[1]) || onLayer('sidewalk', q[0], q[1])) reaches = true; }
      }
      assert.ok(reaches, `apron of ${c.osmId} reaches the road or sidewalk`);
    }
  }
});

test('vehicles and forecourts: off roads, sidewalks and buildings, not overlapping; ARTISTIC', () => {
  for (const v of env.vehicles) {
    const S = VEHICLES[v.type], f: XZ = [Math.sin(v.yaw), Math.cos(v.yaw)], r: XZ = [f[1], -f[0]];
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, 0]]) {
      const p: XZ = [v.x + r[0] * a * S.w + f[0] * b * S.l, v.z + r[1] * a * S.w + f[1] * b * S.l];
      assert.equal(onRoad(p[0], p[1]) || onLayer('sidewalk', p[0], p[1]), false, `vehicle off the road at ${p[0].toFixed(1)},${p[1].toFixed(1)}`);
      for (const bd of fps) assert.ok(distToRing(p, bd.footprint) >= 0.3, `vehicle clear of ${bd.osmId}`);
      for (const [wa, wb] of env.compounds.flatMap((c) => c.walls)) assert.ok(pointSegDist(p, wa, wb) >= 0.3, 'vehicle clear of walls');
    }
    for (const tr of allV.flatMap((x) => x.trees)) assert.ok(Math.hypot(tr.x - v.x, tr.z - v.z) >= 1.2, 'vehicle clear of tree trunks');
    for (const c of allF.flatMap((f) => [...f.lights, ...f.poles, ...f.signs])) assert.ok(Math.hypot(c.x - v.x, c.z - v.z) >= 1.5, 'vehicle clear of columns');
    assert.equal(v.truth, 'ARTISTIC');
  }
  for (let i = 0; i < env.vehicles.length; i++) for (let k = i + 1; k < env.vehicles.length; k++) assert.ok(Math.hypot(env.vehicles[i].x - env.vehicles[k].x, env.vehicles[i].z - env.vehicles[k].z) >= 2.2, 'vehicles not overlapping');
  for (const f of env.frontages) {
    const [a, b, c, d] = f.paved;
    for (const u of [0.1, 0.5, 0.9]) for (const w of [0.1, 0.5, 0.9]) {
      const p: XZ = [a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * w, a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * w];
      assert.equal(onLayer('asphalt', p[0], p[1]), false, 'forecourt off the asphalt');
      for (const bd of fps) if (bd.osmId !== f.osmId) assert.ok(distToRing(p, bd.footprint) > 0, 'forecourt not inside another building');
    }
    void c;
  }
});

test('the shipped plan (wuse2-district-plan.json) equals a fresh plan', () => {
  const shipped = fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-district-plan.json', import.meta.url), 'utf8');
  assert.equal(shipped, JSON.stringify({ ...env, ms: null }), 'stale: run node tools/geo/build-district-plan.ts');
});

test('deterministic, and footprints and heights untouched', () => {
  const strip = (e: typeof env) => JSON.stringify({ ...e, ms: null });
  assert.equal(strip(planDistrictEnv(input)), strip(env));
  assert.equal(hashBuildings(), before);
  assert.equal(D.buildings.length, 193);
});
