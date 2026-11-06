/**
 * Boutique assembled from the reference GLB's modules (apps/client/src/world/wuse2/geo/glbFacade.ts) on
 * OSM 248402647 (building=retail). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { emptySimple } from '../../apps/client/src/world/wuse2/geo/meshOps.ts';
import { assembleGlbFacade, parseGlb } from '../../apps/client/src/world/wuse2/geo/glbFacade.ts';
import { makeRoadDistance, makeRoadSurfaceTest } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

const BOUTIQUE = 248402647;
const raw = fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/models/niger-life-building-001.glb', import.meta.url));
const glb = parseGlb(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const roads = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const onRoadSurface = makeRoadSurfaceTest(roads.layers);
const opt = { groundY: () => 0, roadDistance: makeRoadDistance(grey.roads), onRoadSurface };
const b: KitBuilding = { ...grey.buildings.find((x: KitBuilding) => x.osmId === BOUTIQUE), design: 'boutique', vary: true };
const assemble = (lod: 'near' | 'far' = 'near') => {
  const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
  const out = { walls: emptyMesh(), roofs: emptyMesh(), metal: emptySimple(), glass: emptySimple(), interior: emptySimple() };
  return { m, out, report: assembleGlbFacade(b, m, opt, glb, out, lod) };
};
const f = orient(b.footprint);
const inside = (p: XZ) => { let r = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) { const [xi, zi] = f[i], [xj, zj] = f[j]; if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r; } return r; };
const ringD = (p: XZ) => { let d = Infinity; for (let i = 0; i < f.length; i++) { const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length]; const dx = bx - ax, dz = bz - az; const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz)); } return d; };

test('boutique: on OSM building=retail, height from OSM levels, footprint and top unchanged', () => {
  assert.equal(b.kind, 'retail');
  assert.ok(b.heightSource.startsWith('osm'));
  const before = JSON.stringify(b.footprint);
  const { m, out, report } = assemble();
  assert.equal(JSON.stringify(b.footprint), before);
  assert.equal(m.storeys, 2);
  assert.ok(Math.abs(m.storeyHeight - 3.2) < 1e-9);
  assert.ok(Math.abs(report.storeyScale - 3.2 / 3) < 1e-9);
  for (const mesh of Object.values(out)) for (let k = 1; k < mesh.position.length; k += 3) assert.ok(mesh.position[k] <= m.floor0 + m.top + 1e-6, 'nothing above the parapet top');
  // 23 + 2 modules along each wall pair, within ±15 % of the kit's 3 m.
  assert.deepEqual(report.edges.map((e) => e.ground), [23, 2, 23, 2]);
  for (const e of report.edges) { assert.ok(Math.abs(e.scaleGround - 1) <= 0.15); assert.ok(Math.abs(e.scaleUpper - 1) <= 0.15); }
  assert.ok(report.triangles < 90_000, `boutique triangles ${report.triangles}`);
});

test('boutique: everything above the plinth inside the footprint; steps off road surfaces', () => {
  const { m, out, report } = assemble();
  for (const mesh of Object.values(out)) {
    for (let k = 0; k < mesh.position.length; k += 3) {
      const p: XZ = [mesh.position[k], mesh.position[k + 2]];
      if (inside(p)) continue;
      const d = ringD(p), y = mesh.position[k + 1] - m.floor0;
      if (y > 0.46) assert.ok(d <= 0.02, `module part ${d.toFixed(3)} m outside the footprint at ${y.toFixed(2)} m`);
      else { assert.ok(d <= 0.91, `step ${d.toFixed(2)} m out`); if (d > 0.01) assert.equal(onRoadSurface(p[0], p[1]), false, 'step on a road surface'); }
    }
  }
  assert.ok(report.steps > 0);
});

test('boutique: deterministic, module kit only (no invented signage), low roof props only', () => {
  const a = assemble(), c = assemble();
  assert.equal(JSON.stringify(a.out), JSON.stringify(c.out));
  assert.equal(a.report.modules.street_sign_a, undefined);
  assert.equal(a.report.modules.street_sign_b, undefined);
  for (const tall of ['antenna_big', 'antenna_a', 'antenna_b', 'Roof_door', 'roof_window_glass', 'satelite']) assert.equal(a.report.modules[tall], undefined, `${tall} would rise above the parapet`);
  assert.ok(a.report.props > 0);
});

test('boutique far version: same envelope, much lighter', () => {
  const near = assemble('near'), far = assemble('far');
  assert.ok(far.report.triangles < near.report.triangles * 0.45, `far ${far.report.triangles} vs near ${near.report.triangles}`);
  let maxNear = -Infinity, maxFar = -Infinity;
  for (const mesh of Object.values(near.out)) for (let k = 1; k < mesh.position.length; k += 3) maxNear = Math.max(maxNear, mesh.position[k]);
  for (const mesh of Object.values(far.out)) for (let k = 1; k < mesh.position.length; k += 3) maxFar = Math.max(maxFar, mesh.position[k]);
  assert.ok(Math.abs(maxNear - maxFar) < 0.01, 'same parapet top');
  for (const mesh of Object.values(far.out)) for (let k = 0; k < mesh.position.length; k += 3) {
    const p: XZ = [mesh.position[k], mesh.position[k + 2]];
    if (!inside(p) && mesh.position[k + 1] - far.m.floor0 > 0.46) assert.ok(ringD(p) <= 0.02);
  }
  assert.equal(far.out.glass.index.length, 0);
});
