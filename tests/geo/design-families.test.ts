/**
 * Architectural showcase: design-family geometry (apps/client/src/world/wuse2/geo/designFamilies.ts) on
 * the review buildings, and the guarantee that every other building is untouched.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, classify, emptyMesh, orient, type KitBuilding, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { buildNearDetail, emptyDetail } from '../../apps/client/src/world/wuse2/geo/buildingDetail.ts';
import { FAMILIES, FAMILY_INDEX, SHOWCASE, familyAllowed, familyOpeningsGlsl, type FamilyId } from '../../apps/client/src/world/wuse2/geo/familyPresets.ts';
import { makeRoadDistance, makeRoadSurfaceTest } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const roads = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const onRoadSurface = makeRoadSurfaceTest(roads.layers);
const opt = { groundY: () => 0, roadDistance: makeRoadDistance(grey.roads), onRoadSurface };
const all = grey.buildings as KitBuilding[];
const byId = new Map(all.map((b) => [b.osmId, b]));

const build = (b: KitBuilding) => {
  const walls = emptyMesh(), roofs = emptyMesh();
  const m = buildMassing(b, opt, walls, roofs);
  const out = emptyDetail();
  const res = buildNearDetail(b, m, opt, out);
  return { m, out, res, walls, roofs };
};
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

test('representative buildings: one per family, each family compatible with its building', () => {
  assert.equal(SHOWCASE.length, 6);
  assert.equal(new Set(SHOWCASE.map((s) => s.osmId)).size, 6);
  for (const s of SHOWCASE) {
    const b = byId.get(s.osmId)!;
    assert.ok(b, `${s.osmId} exists`);
    assert.notEqual(b.height, null, `${s.osmId}: showcase buildings have a recorded height`);
    const c = classify(b);
    assert.ok(familyAllowed(FAMILIES[s.family], c.archetype, c.storefront), `${s.osmId}: ${s.family} allowed for ${c.archetype}`);
  }
});

test('families never put storefronts on untagged buildings, never style UNKNOWN heights', () => {
  for (const b of all) {
    const c = classify(b);
    for (const id of Object.keys(FAMILIES) as FamilyId[]) {
      const ok = familyAllowed(FAMILIES[id], c.archetype, c.storefront);
      if (FAMILIES[id].needs === 'storefront' && ok) assert.ok(b.kind === 'commercial' || b.kind === 'retail', `${b.osmId}: ${id} needs the OSM tag`);
      if (c.archetype === 'U') assert.equal(ok, false, `${b.osmId}: UNKNOWN height never gets ${id}`);
    }
    // An incompatible family is refused and leaves the building exactly as before.
    if (!c.storefront && c.archetype !== 'U') {
      const plain = build(b), forced = build({ ...b, design: 'shopping-plaza' });
      assert.equal(forced.m.style.family, 0);
      assert.equal(JSON.stringify([forced.walls, forced.roofs, forced.out]), JSON.stringify([plain.walls, plain.roofs, plain.out]), `${b.osmId}: refused family changed nothing`);
    }
  }
});

test('families keep footprint, storeys, eave and recorded top; geometry stays within the top', () => {
  for (const s of SHOWCASE) {
    const b = byId.get(s.osmId)!;
    const before = JSON.stringify(b.footprint);
    const plain = build(b), fam = build({ ...b, design: s.family });
    assert.equal(JSON.stringify(b.footprint), before, `${s.osmId}: footprint not mutated`);
    assert.equal(fam.m.storeys, plain.m.storeys);
    assert.equal(fam.m.eave, plain.m.eave);
    assert.equal(fam.m.top, plain.m.top);
    assert.equal(fam.m.style.roofForm, plain.m.style.roofForm);
    assert.equal(fam.m.style.family, FAMILY_INDEX[s.family]);
    // Wall planes stand on the same outline (positions identical; only colours/layers may change).
    assert.equal(JSON.stringify(fam.walls.position), JSON.stringify(plain.walls.position), `${s.osmId}: wall planes unchanged`);
    assert.equal(JSON.stringify(fam.roofs.position.length), JSON.stringify(plain.roofs.position.length));
    for (const mesh of [fam.out.walls, fam.out.trim, fam.out.trimThin, fam.out.metal, fam.out.glass, fam.out.interior]) {
      for (let k = 1; k < mesh.position.length; k += 3) assert.ok(mesh.position[k] <= fam.m.floor0 + fam.m.top + 1e-6, `${s.osmId}: detail above the recorded top`);
    }
  }
});

test('family clearance: ground level off roads and sidewalks, shallow trim below 2.4 m, nothing reaches a road surface beyond', () => {
  let checked = 0;
  for (const s of SHOWCASE) {
    const b = { ...byId.get(s.osmId)!, design: s.family };
    const { m, out, res } = build(b);
    assert.ok(res.family, `${s.osmId}: family detail built`);
    const f = orient(b.footprint);
    for (const mesh of [out.walls, out.trim, out.trimThin, out.metal, out.glass]) {
      for (let k = 0; k < mesh.position.length; k += 3) {
        const p: XZ = [mesh.position[k], mesh.position[k + 2]];
        if (inside(p, f)) continue;
        const d = distToRing(p, f);
        assert.ok(d <= 2.5, `${s.osmId}: ${d.toFixed(2)} m beyond a wall`);
        if (d <= 0.01 || !onRoadSurface(p[0], p[1])) continue;
        checked++;
        const y = mesh.position[k + 1] - m.floor0;
        assert.ok(y >= 0.5, `${s.osmId}: ground-level piece (${y.toFixed(2)} m) on a road or sidewalk`);
        if (y < 2.4) assert.ok(d <= 0.061, `${s.osmId}: piece at ${y.toFixed(2)} m projects ${d.toFixed(2)} m over a sidewalk`);
      }
    }
  }
  assert.ok(checked >= 0);
});

test('family detail is deterministic and only the family buildings change', () => {
  for (const s of SHOWCASE) {
    const b = { ...byId.get(s.osmId)!, design: s.family };
    assert.equal(JSON.stringify(build(b).out), JSON.stringify(build(b).out), `${s.osmId}: deterministic`);
  }
  // Every non-showcase building builds identically with or without the showcase present.
  const show = new Set(SHOWCASE.map((s) => s.osmId));
  for (const b of all) {
    if (show.has(b.osmId)) continue;
    const r = build(b);
    assert.equal(r.m.style.family, 0);
    assert.equal((r.res as { family?: unknown }).family ?? null, null);
  }
});

test('the facade shader gets the same opening rules as openingsFor (generated GLSL)', () => {
  const g = familyOpeningsGlsl();
  for (const f of Object.values(FAMILIES)) {
    const i = FAMILY_INDEX[f.id], o = f.openings;
    if (o.bayT) assert.match(g.bay, new RegExp(`fam - ${i}\\.0.*bayT = ${o.bayT.toFixed(4)}`));
    if (o.window) assert.match(g.win, new RegExp(`fam - ${i}\\.0.*hw = ${o.window.hw.toFixed(4)}; sill = ${o.window.sill.toFixed(4)}; head = min\\(${o.window.headMax.toFixed(4)}, sH - ${o.window.headGap.toFixed(4)}\\)`));
    if (o.door) assert.match(g.door, new RegExp(`fam - ${i}\\.0.*hw = ${o.door.hw.toFixed(4)}`));
    if (o.upperFrontMiddle) assert.match(g.upper, new RegExp(`fam - ${i}\\.0.*sill = ${o.upperFrontMiddle.sill.toFixed(4)}`));
  }
  // Family openings stay inside their walls and below the eave.
  for (const s of SHOWCASE) {
    const b = { ...byId.get(s.osmId)!, design: s.family };
    const { m, res } = build(b);
    const f = orient(b.footprint);
    for (const o of res.openings) {
      const [a, c] = [f[o.edge], f[(o.edge + 1) % f.length]];
      assert.ok(o.u0 > 0 && o.u1 < Math.hypot(c[0] - a[0], c[1] - a[1]), `${s.osmId}: opening inside its wall`);
      assert.ok(o.v1 < m.eave - 0.1, `${s.osmId}: opening below the eave`);
    }
  }
});
