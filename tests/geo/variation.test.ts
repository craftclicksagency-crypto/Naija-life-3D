/**
 * Seeded district variation (apps/client/src/world/wuse2/geo/variation.ts) applied to all 193 benchmark
 * footprints: deterministic, varied, muted palettes, and never changing the footprint, recorded
 * height or UNKNOWN status; gables only on plain rectangles. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, classify, emptyMesh, gableEnds, hexRgb, orient, planDistrict, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { buildNearDetail, emptyDetail } from '../../apps/client/src/world/wuse2/geo/buildingDetail.ts';
import { FRAMES, ROOFS, WALLS, variationFor } from '../../apps/client/src/world/wuse2/geo/variation.ts';
import { makeRoadDistance, makeRoadSurfaceTest } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const roads = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const onRoadSurface = makeRoadSurfaceTest(roads.layers);
const opt = { groundY: () => 0, roadDistance: makeRoadDistance(grey.roads), onRoadSurface };
const all = grey.buildings as KitBuilding[];
const build = (b: KitBuilding) => {
  const walls = emptyMesh(), roofs = emptyMesh();
  const m = buildMassing(b, opt, walls, roofs);
  const out = emptyDetail();
  const res = buildNearDetail(b, m, opt, out);
  return { m, walls, roofs, out, res };
};
const plan = planDistrict(all);
const varied = all.map((b) => ({ b, plain: build(b), v: build({ ...b, vary: true, look: plan.get(b.osmId) }) }));

test('district plan: 171 buildings styled, 22 UNKNOWN heights left out, deterministic', () => {
  assert.equal(plan.size, 171);
  assert.equal(all.filter((b) => b.height == null).length, 22);
  for (const b of all) assert.equal(plan.has(b.osmId), b.height != null, `${b.osmId}`);
  assert.equal(JSON.stringify([...planDistrict(all)]), JSON.stringify([...plan]));
});

test('district plan: neighbours differ, luxury is rare and spread out, offices differ', () => {
  const cen = (b: KitBuilding): XZ => [b.footprint.reduce((a, q) => a + q[0], 0) / b.footprint.length, b.footprint.reduce((a, q) => a + q[1], 0) / b.footprint.length];
  const styled = all.filter((b) => plan.has(b.osmId));
  let pairs = 0, sameWall = 0, sameRoof = 0;
  for (let i = 0; i < styled.length; i++) for (let j = i + 1; j < styled.length; j++) {
    const [a, c] = [cen(styled[i]), cen(styled[j])];
    if (Math.hypot(a[0] - c[0], a[1] - c[1]) >= 40) continue;
    pairs++;
    const va = plan.get(styled[i].osmId)!, vc = plan.get(styled[j].osmId)!;
    if (va.wall.name === vc.wall.name) sameWall++;
    if (va.roof.name === vc.roof.name && va.roofStyle === vc.roofStyle) sameRoof++;
  }
  assert.ok(sameWall / pairs < 0.08, `neighbours sharing a wall colour: ${sameWall}/${pairs}`);
  assert.ok(sameRoof / pairs < 0.08, `neighbours sharing roof colour and style: ${sameRoof}/${pairs}`);
  const houses = styled.filter((b) => classify(b).archetype === 'H');
  const lux = styled.filter((b) => plan.get(b.osmId)!.family === 'luxury-villa');
  assert.ok(lux.length >= 1 && lux.length <= Math.round(houses.length * 0.06), `luxury ${lux.length} of ${houses.length} houses`);
  for (let i = 0; i < lux.length; i++) for (let j = i + 1; j < lux.length; j++) { const [a, c] = [cen(lux[i]), cen(lux[j])]; assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1]) >= 90); }
  const offices = styled.filter((b) => classify(b).archetype === 'O').map((b) => plan.get(b.osmId)!.family);
  assert.equal(new Set(offices).size, offices.length, `office presets ${offices.join(", ")}`);
});

test('variation is deterministic per OSM id and differs between buildings', () => {
  for (const b of all.slice(0, 40)) assert.deepEqual(variationFor(b.osmId, 'H', false, 1), variationFor(b.osmId, 'H', false, 1));
  const combos = new Set(varied.map(({ v }) => `${v.m.style.wall}|${v.m.style.roof}|${v.m.style.roofForm}|${v.m.style.trim}`));
  assert.ok(combos.size > 120, `only ${combos.size} distinct looks across 193 buildings`);
  const again = all.map((b) => JSON.stringify(build({ ...b, vary: true, look: plan.get(b.osmId) }).walls.tint.slice(0, 3)));
  assert.deepEqual(again, varied.map(({ v }) => JSON.stringify(v.walls.tint.slice(0, 3))));
});

test('palettes are muted (no saturated brights)', () => {
  const sat = (hex: string) => { const [r, g, b] = hexRgb(hex); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
  for (const [w] of WALLS) assert.ok(sat(w.hex) < 0.4, `wall ${w.name}`);
  for (const [r] of ROOFS) assert.ok(sat(r.hex) < 0.65, `roof ${r.name}`);
  for (const [f] of FRAMES) assert.ok(sat(f.hex) < 0.75, `frame ${f.name}`);
});

test('variation keeps footprints, recorded heights, storefront rule and UNKNOWN placeholders', () => {
  for (const { b, plain, v } of varied) {
    const c = classify(b);
    assert.equal(v.m.classification.storefront, plain.m.classification.storefront);
    if (c.heightPlaceholder) {
      assert.equal(JSON.stringify([v.walls, v.roofs, v.out]), JSON.stringify([plain.walls, plain.roofs, plain.out]), `${b.osmId}: UNKNOWN unchanged`);
      continue;
    }
    if (b.heightSource.startsWith('osm')) {
      assert.equal(v.m.storeys, plain.m.storeys, `${b.osmId}: OSM levels kept`);
      assert.equal(v.m.eave, plain.m.eave);
    } else assert.ok(v.m.top <= b.height! + 1e-6, `${b.osmId}: top ${v.m.top} above recorded ${b.height}`);
    for (const mesh of [v.walls, v.roofs, v.out.walls, v.out.trim, v.out.trimThin, v.out.roofs, v.out.metal, v.out.glass]) {
      for (let k = 1; k < mesh.position.length; k += 3) assert.ok(mesh.position[k] <= v.m.floor0 + v.m.top + 1e-6, `${b.osmId}: geometry above the top`);
    }
  }
});

test('gable roofs only on plain rectangles; roof styles stay within the archetype rules', () => {
  let gables = 0;
  for (const { b, v } of varied) {
    if (v.m.style.roofForm === 'gable') { gables++; assert.ok(gableEnds(b.footprint), `${b.osmId}: gable on a non-rectangle`); }
    const a = v.m.classification.archetype;
    if (a === 'O' || a === 'R' || a === 'U') assert.notEqual(v.m.style.roofForm, 'gable');
  }
  assert.ok(gables > 5, `gables: ${gables}`);
});

test('varied buildings keep the clearance rule (families included)', () => {
  const inside = (p: XZ, f: XZ[]) => { let r = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) { const [xi, zi] = f[i], [xj, zj] = f[j]; if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r; } return r; };
  const ringD = (p: XZ, f: XZ[]) => { let d = Infinity; for (let i = 0; i < f.length; i++) { const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length]; const dx = bx - ax, dz = bz - az; const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz)); } return d; };
  for (const { b, v } of varied) {
    const f = orient(b.footprint);
    for (const mesh of [v.out.walls, v.out.trim, v.out.trimThin, v.out.metal, v.out.glass]) {
      for (let k = 0; k < mesh.position.length; k += 3) {
        const p: XZ = [mesh.position[k], mesh.position[k + 2]];
        if (inside(p, f)) continue;
        const d = ringD(p, f);
        assert.ok(d <= 2.5, `${b.osmId}: ${d.toFixed(2)} m beyond a wall`);
        if (d <= 0.01 || !onRoadSurface(p[0], p[1])) continue;
        const y = mesh.position[k + 1] - v.m.floor0;
        assert.ok(y >= 0.5, `${b.osmId}: ground-level piece on a road or sidewalk`);
        if (y < 2.4) assert.ok(d <= 0.061, `${b.osmId}: ${d.toFixed(2)} m over a sidewalk at ${y.toFixed(2)} m`);
      }
    }
  }
});
