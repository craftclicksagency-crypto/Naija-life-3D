/**
 * GEO-3B.2 near-detail geometry checks over all 193 benchmark footprints
 * (apps/client/src/world/wuse2/geo/buildingDetail.ts). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { buildNearDetail, emptyDetail, openingsFor } from '../../apps/client/src/world/wuse2/geo/buildingDetail.ts';
import { makeRoadDistance, makeRoadSurfaceTest } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const roads = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const SAMPLE = { house: 1274785907, plaza: 176919880, commercial: 1280251504, retail: 1199776974, unknown: 1279904793 };

// The viewer's road test (shared site function).
const roadDistance = makeRoadDistance(grey.roads);
const onRoadSurface = makeRoadSurfaceTest(roads.layers);
const opt = { groundY: () => 0, roadDistance, onRoadSurface };
const build = (b: KitBuilding) => {
  const before = JSON.stringify(b.footprint);
  const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
  const out = emptyDetail();
  const res = buildNearDetail(b, m, opt, out);
  return { b, m, out, res, before };
};
const all = (grey.buildings as KitBuilding[]).map(build);
const byId = new Map(all.map((x) => [x.b.osmId, x]));
const meshes = (o: ReturnType<typeof build>['out']) => [o.walls, o.metal, o.glass, o.interior, o.trim, o.trimThin, o.roofs];

function inside(p: XZ, f: XZ[]) {
  let r = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [xi, zi] = f[i], [xj, zj] = f[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
}
function distToRing(p: XZ, f: XZ[]) {
  let d = Infinity;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
    const dx = bx - ax, dz = bz - az;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz));
  }
  return d;
}

test('all 193: footprints untouched; openings inside their walls and below the eave', () => {
  assert.equal(all.length, 193);
  for (const { b, m, res, before } of all) {
    assert.equal(JSON.stringify(b.footprint), before, `${b.osmId}: footprint mutated`);
    const f = orient(b.footprint);
    for (const o of res.openings) {
      const [a, c] = [f[o.edge], f[(o.edge + 1) % f.length]];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      assert.ok(o.u0 > 0 && o.u1 < L, `${b.osmId}: opening inside its wall`);
      assert.ok(o.v1 < m.eave - 0.1, `${b.osmId}: opening head below the eave`);
    }
  }
});

test('all 193: storefronts only where OSM tags commercial or retail', () => {
  for (const { b, res } of all) {
    const tagged = b.kind === 'commercial' || b.kind === 'retail';
    const shops = res.openings.filter((o) => o.kind === 'shop' || o.kind === 'glazing' || o.kind === 'entrance');
    if (!tagged) assert.equal(shops.length, 0, `${b.osmId}: untagged building has shopfronts`);
  }
  const kinds = (id: number) => new Set(byId.get(id)!.res.openings.map((o) => o.kind));
  assert.ok(kinds(SAMPLE.commercial).has('shop') && kinds(SAMPLE.commercial).has('entrance'));
  assert.ok(kinds(SAMPLE.retail).has('glazing') && kinds(SAMPLE.retail).has('ribbon'));
  const c = byId.get(SAMPLE.commercial)!;
  assert.deepEqual(openingsFor(c.m, c.b.footprint, c.b.osmId).map((o) => o.shutterV), c.res.openings.map((o) => o.shutterV), 'deterministic shutters');
});

test('all 22 UNKNOWN heights: no near detail and no invented features', () => {
  const unknown = all.filter((x) => x.b.height == null);
  assert.equal(unknown.length, 22);
  for (const { res, out } of unknown) {
    assert.equal(res.openings.length, 0);
    for (const mesh of meshes(out)) assert.equal(mesh.position.length, 0);
  }
});

test('all 193: road and sidewalk clearance (ground level clear, sills 5 cm, overhangs above 2.4 m)', () => {
  let worstAll = 0, checked = 0, overhangs = 0;
  for (const { b, m, out } of all) {
    const f = orient(b.footprint);
    for (const mesh of meshes(out)) {
      for (let k = 0; k < mesh.position.length; k += 3) {
        const p: XZ = [mesh.position[k], mesh.position[k + 2]];
        if (inside(p, f)) continue;
        const d = distToRing(p, f);
        worstAll = Math.max(worstAll, d);
        assert.ok(d <= 1.3, `${b.osmId}: detail ${d.toFixed(2)} m beyond a wall`);
        if (d <= 0.01 || !onRoadSurface(p[0], p[1])) continue;
        checked++;
        const y = mesh.position[k + 1] - m.floor0;
        assert.ok(y >= 0.5, `${b.osmId}: ground-level detail (${y.toFixed(2)} m) on a road or sidewalk at ${p.map((v) => v.toFixed(2))}`);
        if (y < 2.4) assert.ok(d <= 0.061, `${b.osmId}: detail at ${y.toFixed(2)} m projects ${d.toFixed(2)} m over a sidewalk`);
        else overhangs++;
      }
    }
  }
  console.log(`over road surfaces: ${checked} vertices (${overhangs} overhangs above 2.4 m); furthest detail ${worstAll.toFixed(2)} m beyond a wall`);
});

test('all 193: roof envelope and recorded heights kept; positions finite', () => {
  for (const { b, m, out } of all) {
    if (b.height == null) continue;
    let maxY = -Infinity;
    for (const mesh of meshes(out)) for (let k = 1; k < mesh.position.length; k += 3) maxY = Math.max(maxY, mesh.position[k]);
    const limit = b.heightSource.startsWith('osm') ? m.top : b.height;
    assert.ok(maxY <= limit + 1e-6, `${b.osmId}: detail top ${maxY.toFixed(2)} m vs limit ${limit} m`);
    for (const mesh of meshes(out)) for (const v of mesh.position) if (!Number.isFinite(v)) assert.fail(`${b.osmId}: non-finite position`);
  }
});

test('near detail is split: always parts are small, near parts are built on demand', () => {
  let near = 0, always = 0;
  for (const { b, m } of all) {
    if (b.height == null) continue;
    const a = emptyDetail(), n = emptyDetail();
    buildNearDetail(b, m, opt, a, { near: false, always: true });
    buildNearDetail(b, m, opt, n, { near: true, always: false });
    assert.equal(a.walls.position.length + a.metal.position.length + a.glass.position.length + a.interior.position.length, 0, `${b.osmId}: always build has near parts`);
    assert.equal(n.trim.position.length + n.roofs.position.length, 0, `${b.osmId}: near build has always parts`);
    always += (a.trim.index.length + a.roofs.index.length) / 3;
    near += (n.walls.index.length + n.metal.index.length + n.glass.index.length + n.interior.index.length) / 3;
  }
  console.log(`always ${always} triangles, near (all buildings, never resident at once) ${near} triangles`);
  assert.ok(always < 30000, `always parts ${always} triangles`);
});
