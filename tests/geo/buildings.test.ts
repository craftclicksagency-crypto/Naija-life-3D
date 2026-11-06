/**
 * GEO-3B.2 building style system checks (apps/client/src/world/wuse2/geo/buildingKit.ts), run over all
 * 193 benchmark footprints although the viewer only styles the sample so far. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMassing, classify, emptyMesh, offsetRing, orient, type KitBuilding, type MeshArrays, type XZ } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';

const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const buildings: KitBuilding[] = grey.buildings;
const flat = () => 0;
const opts = { groundY: flat, roadDistance: () => 10 };

function inside(p: XZ, f: XZ[]) {
  let r = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [xi, zi] = f[i], [xj, zj] = f[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
}
function distToRing(p: XZ, f: XZ[]) {
  let best = Infinity;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
    const dx = bx - ax, dz = bz - az;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz));
  }
  return best;
}

test('storefronts only on buildings explicitly tagged commercial or retail', () => {
  for (const b of buildings) {
    const c = classify(b);
    assert.equal(c.storefront, b.kind === 'commercial' || b.kind === 'retail', `${b.osmId}`);
  }
  // An untagged large, low building is not assumed to be a business.
  const big = buildings.find((b) => b.kind == null && b.height != null && b.height < 9 && area(b.footprint) > 450)!;
  assert.ok(big, 'fixture: an untagged footprint over 450 m²');
  assert.equal(classify(big).archetype, 'H');
  assert.equal(classify(big).storefront, false);
});

function area(f: XZ[]) {
  let a = 0;
  for (let i = 0; i < f.length; i++) { const [x1, z1] = f[i], [x2, z2] = f[(i + 1) % f.length]; a += x1 * z2 - x2 * z1; }
  return Math.abs(a / 2);
}

test('the 22 buildings without a height stay UNKNOWN with a placeholder volume', () => {
  const unknown = buildings.filter((b) => b.height == null);
  assert.equal(unknown.length, 22);
  for (const b of unknown) {
    const m = buildMassing(b, opts, emptyMesh(), emptyMesh());
    assert.equal(m.classification.archetype, 'U');
    assert.equal(m.classification.heightPlaceholder, true);
    assert.equal(m.style.roofForm, 'placeholder');
    assert.equal(m.recordedHeight, null);
    assert.match(m.storeysBasis, /PLACEHOLDER/);
  }
});

test('archetype counts (rules applied in the order U, O, R, P, C, H)', () => {
  const n: Record<string, number> = {};
  for (const b of buildings) n[classify(b).archetype] = (n[classify(b).archetype] ?? 0) + 1;
  assert.deepEqual(n, { P: 45, O: 3, H: 101, R: 4, C: 18, U: 22 });
});

test('walls stand exactly on every footprint vertex; footprints are not modified', () => {
  for (const b of buildings) {
    const before = JSON.stringify(b.footprint);
    const walls = emptyMesh();
    buildMassing(b, opts, walls, emptyMesh());
    assert.equal(JSON.stringify(b.footprint), before, `${b.osmId}: footprint mutated`);
    const pts = new Set<string>();
    for (let k = 0; k < walls.position.length; k += 3) pts.add(`${walls.position[k].toFixed(6)},${walls.position[k + 2].toFixed(6)}`);
    for (const [x, z] of b.footprint) assert.ok(pts.has(`${x.toFixed(6)},${z.toFixed(6)}`), `${b.osmId}: no wall at vertex ${x},${z}`);
  }
});

test('Open Buildings heights: the roof never rises above the recorded height', () => {
  for (const b of buildings) {
    if (b.height == null || b.heightSource.startsWith('osm')) continue;
    const roofs = emptyMesh();
    const m = buildMassing(b, opts, emptyMesh(), roofs);
    assert.ok(m.top <= b.height + 1e-6, `${b.osmId}: top ${m.top} > ${b.height}`);
    for (let k = 1; k < roofs.position.length; k += 3) assert.ok(roofs.position[k] <= b.height + 1e-6, `${b.osmId}: roof vertex above height`);
  }
});

test('roofs stay over the footprint plus the eaves overhang', () => {
  // 0.7 m overhang; at a square corner the mitred eave is 0.7 × √2 ≈ 0.99 m from the corner.
  let worst = 0;
  for (const b of buildings) {
    const roofs = emptyMesh();
    buildMassing(b, opts, emptyMesh(), roofs);
    const f = orient(b.footprint);
    for (let k = 0; k < roofs.position.length; k += 3) {
      const p: XZ = [roofs.position[k], roofs.position[k + 2]];
      const d = inside(p, f) ? 0 : distToRing(p, f);
      worst = Math.max(worst, d);
      assert.ok(d <= 1.2, `${b.osmId}: roof vertex ${p} is ${d.toFixed(2)} m outside`);
    }
  }
  console.log(`worst roof overhang beyond a wall: ${worst.toFixed(2)} m`);
  // offsetRing keeps rectilinear corners square: a 10 m square grows to 11.4 m.
  const sq = offsetRing([[0, 0], [10, 0], [10, 10], [0, 10]], 0.7);
  assert.ok(Math.abs(sq[1][0] - sq[0][0] - 11.4) < 1e-9);
});

test('every triangle faces along its stored normal (consistent winding)', () => {
  const check = (m: MeshArrays, id: number) => {
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, c] = [m.index[t], m.index[t + 1], m.index[t + 2]].map((i) => [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const i = m.index[t] * 3;
      const d = n[0] * m.normal[i] + n[1] * m.normal[i + 1] + n[2] * m.normal[i + 2];
      assert.ok(d >= -1e-9, `${id}: triangle ${t / 3} faces away from its normal`);
    }
  };
  for (const b of buildings) {
    const walls = emptyMesh(), roofs = emptyMesh();
    buildMassing(b, opts, walls, roofs);
    check(walls, b.osmId);
    check(roofs, b.osmId);
  }
});

test('geometry budget: all 193 buildings under 12k triangles; variation is deterministic', () => {
  const w = emptyMesh(), r = emptyMesh();
  const styles = buildings.map((b) => JSON.stringify(buildMassing(b, opts, w, r).style));
  assert.ok((w.index.length + r.index.length) / 3 < 12000);
  const again = buildings.map((b) => JSON.stringify(buildMassing(b, opts, emptyMesh(), emptyMesh()).style));
  assert.deepEqual(again, styles);
});
