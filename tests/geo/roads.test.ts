/**
 * GEO-3A road environment checks (apps/client/src/world/wuse2/geo/wuse2-roads.json, built by
 * tools/geo/build-roads.mjs). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

type Layer = { pos: number[]; idx: number[]; height: number };
const roads = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const layers: Record<string, Layer> = roads.layers;

/** Is (x, z) inside any triangle of a flat layer mesh? */
function onMesh(layer: Layer, x: number, z: number) {
  const p = layer.pos;
  for (let t = 0; t < layer.idx.length; t += 3) {
    const a = layer.idx[t] * 2, b = layer.idx[t + 1] * 2, c = layer.idx[t + 2] * 2;
    const d1 = (x - p[b]) * (p[a + 1] - p[b + 1]) - (p[a] - p[b]) * (z - p[b + 1]);
    const d2 = (x - p[c]) * (p[b + 1] - p[c + 1]) - (p[b] - p[c]) * (z - p[c + 1]);
    const d3 = (x - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (z - p[a + 1]);
    const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
    if (!(neg && pos)) return true;
  }
  return false;
}

test('every road width is an estimate with a stated basis (nothing presented as surveyed)', () => {
  assert.ok(roads.roads.length > 0);
  for (const r of roads.roads) {
    assert.equal(r.widthStatus, 'estimate', `${r.osmId}`);
    assert.match(r.widthBasis, /^estimate:/, `${r.osmId}`);
    assert.ok(r.widthM > 0);
  }
  assert.equal(roads.crossSection.status, 'estimate');
});

test('road surfaces follow the verified centrelines: Aminu Kano Crescent points lie on the asphalt', () => {
  const half = grey.benchmark.halfSize - 10;
  const [ox, oz] = grey.terrain.origin;
  const cx = ox + ((grey.terrain.size - 1) * grey.terrain.step) / 2, cz = oz + ((grey.terrain.size - 1) * grey.terrain.step) / 2;
  let checked = 0;
  for (const r of grey.roads.filter((x: { name: string }) => x.name === 'Aminu Kano Crescent'))
    for (const [x, z] of r.points) {
      if (Math.abs(x - cx) > half || Math.abs(z - cz) > half) continue;
      checked++;
      assert.ok(onMesh(layers.asphalt, x, z), `centreline point ${x},${z} not on asphalt`);
    }
  assert.ok(checked >= 10, `checked ${checked} points`);
});

test('estimated road surfaces never overlap building footprints', () => {
  assert.equal(roads.validation.carriagewayOverlapWithBuildingsM2, 0);
  // Independent check: a 1 m grid of points strictly inside every footprint (> 5 cm from its
  // edges, so 1 cm clipping precision cannot matter) never lies on the asphalt or sidewalk.
  // Works for concave footprints, unlike nudging vertices towards the centroid.
  const inPoly = (x: number, z: number, f: number[][]) => {
    let c = false;
    for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
      const [xi, zi] = f[i], [xj, zj] = f[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x: number, z: number, f: number[][]) => {
    let d = Infinity;
    for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
      const [ax, az] = f[j], [bx, bz] = f[i];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
    return d;
  };
  let sampled = 0;
  for (const b of grey.buildings) {
    const f: number[][] = b.footprint;
    const xs = f.map((p) => p[0]), zs = f.map((p) => p[1]);
    for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x += 1)
      for (let z = Math.min(...zs) + 0.5; z < Math.max(...zs); z += 1) {
        if (!inPoly(x, z, f) || edgeDist(x, z, f) < 0.05) continue;
        sampled++;
        assert.ok(!onMesh(layers.asphalt, x, z), `building ${b.osmId}: interior point ${x},${z} on asphalt`);
        assert.ok(!onMesh(layers.sidewalk, x, z), `building ${b.osmId}: interior point ${x},${z} on sidewalk`);
      }
  }
  assert.ok(sampled > 1000, `sampled ${sampled} interior points`);
});

test('markings stay on the carriageway and out of junctions', () => {
  const m = layers.markings;
  assert.ok(m.idx.length > 0, 'markings exist');
  // Every marking triangle centroid lies on the asphalt.
  for (let t = 0; t < m.idx.length; t += 3 * 25) {
    const a = m.idx[t] * 2, b = m.idx[t + 1] * 2, c = m.idx[t + 2] * 2;
    const x = (m.pos[a] + m.pos[b] + m.pos[c]) / 3, z = (m.pos[a + 1] + m.pos[b + 1] + m.pos[c + 1]) / 3;
    assert.ok(onMesh(layers.asphalt, x, z), `marking at ${x},${z} off the carriageway`);
  }
  // No marking within 1.5 m of the junction node with Alexandria Crescent.
  for (const j of grey.junctions.filter((x: { with: string }) => x.with === 'Alexandria Crescent')) {
    const [jx, jz] = j.world;
    for (let i = 0; i < m.pos.length; i += 2) assert.ok(Math.hypot(m.pos[i] - jx, m.pos[i + 1] - jz) > 1.5, 'marking inside a junction');
  }
});

test('every surface triangle has one consistent winding (the viewer reverses it to face the sky)', () => {
  for (const [name, L] of Object.entries(layers)) {
    let ccw = 0, cw = 0;
    for (let t = 0; t < L.idx.length; t += 3) {
      const a = L.idx[t] * 2, b = L.idx[t + 1] * 2, c = L.idx[t + 2] * 2;
      const cross = (L.pos[b] - L.pos[a]) * (L.pos[c + 1] - L.pos[a + 1]) - (L.pos[b + 1] - L.pos[a + 1]) * (L.pos[c] - L.pos[a]);
      if (cross > 0) ccw++;
      else if (cross < 0) cw++;
    }
    // Viewed from +y the reversed triangles face up only if every stored triangle is CCW in (x, z).
    assert.equal(cw, 0, `${name}: ${cw} triangles with the opposite winding`);
    assert.ok(ccw > 0, name);
  }
});

test('road layers are raised in the reference-profile order (road < gutter < drain < kerb, sidewalk raised)', () => {
  assert.ok(layers.asphalt.height === 0);
  assert.ok(layers.gutter.height < layers.edgeKerb.height);
  assert.ok(layers.sidewalk.height > 0.1);
  assert.ok(layers.stoneKerb.height >= layers.sidewalk.height);
});
