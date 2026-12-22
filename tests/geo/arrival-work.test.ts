/**
 * Arriving in Wuse II (Android performance, Phase 01): the lookups and preparation made faster give the same answers as
 * the plain method, and the preparation really is found again on arrival.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { atOnce, inSlices, type Job } from '../../apps/client/src/engine/timeSlice.ts';
import { layerGrid } from '../../apps/client/src/world/wuse2/geo/layerGrid.ts';
import { flatRings, packLayers } from '../../apps/client/src/world/wuse2/geo/roadLayers.ts';
import { ringsWithin } from '../../apps/client/src/world/wuse2/geo/ringIndex.ts';
import { makeRoadSurfaceTest, surfaceLayersOnly } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { distToRing, makeLayerTest, type XZ } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL('../../apps/client/' + p, import.meta.url), 'utf8'));
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const entry = read('public/geo/tiles/index.json').tiles.find((t: { id: string }) => t.id === 'wuse2-s1');
const layers = read('public' + entry.base + entry.files.roads).layers as Record<string, { pos: number[]; idx: number[]; height: number; rings?: XZ[][] }>;
const buildings = read('src/world/wuse2/geo/wuse2-benchmark.json').buildings as { footprint: XZ[] }[];

/** Every triangle tried: the plain way. */
const onAny = (L: { pos: number[]; idx: number[] }, x: number, z: number) => {
  for (let t = 0; t < L.idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [L.pos[L.idx[t + k] * 2], L.pos[L.idx[t + k] * 2 + 1]]);
    const s = (p: number[], q: number[]) => (x - q[0]) * (p[1] - q[1]) - (p[0] - q[0]) * (z - q[1]);
    const d = [s(a, b), s(b, c), s(c, a)];
    if (!(d.some((v) => v < 0) && d.some((v) => v > 0))) return true;
  }
  return false;
};

test('the layer grid finds the same surface as trying every triangle, inside, outside and on corners', () => {
  const onLayer = makeLayerTest(layers), onRoad = makeRoadSurfaceTest(layers), packed = makeRoadSurfaceTest(surfaceLayersOnly(layers));
  let hits = 0;
  for (const [name, L] of Object.entries(layers)) {
    const pts = Array.from({ length: 40 }, () => [entry.bounds.min[0] - 20 + rnd() * 640, entry.bounds.min[1] - 20 + rnd() * 640]);
    for (let i = 0; i < 40; i++) { // in and beside the layer's own triangles
      const t = Math.floor(rnd() * L.idx.length / 3) * 3, c = [0, 1].map((k) => [0, 1, 2].reduce((s, v) => s + L.pos[L.idx[t + v] * 2 + k], 0) / 3);
      pts.push(c, [c[0] + rnd() - 0.5, c[1] + rnd() - 0.5]);
    }
    for (const [x, z] of pts) { const want = onAny(L, x, z); assert.equal(onLayer(name, x, z), want, `${name} ${x} ${z}`); if (want) hits++; assert.equal(packed(x, z), onRoad(x, z)); }
  }
  assert.ok(hits > 200, `only ${hits} points on a surface`);
  assert.equal(onLayer('no such layer', 0, 0), false);
  assert.equal(layerGrid({ pos: [], idx: [] }).covers(0, 0), false);
});

test('the outline index answers as measuring every outline does, also for outlines added later', () => {
  const rings = buildings.slice(0, 60).map((b) => b.footprint), near = ringsWithin(rings);
  near(0, 0, 1);
  rings.push(...buildings.slice(60).map((b) => b.footprint));
  let hits = 0;
  for (let i = 0; i < 3000; i++) {
    const f = rings[Math.floor(rnd() * rings.length)], c = f[Math.floor(rnd() * f.length)], x = c[0] + (rnd() - 0.5) * 12, z = c[1] + (rnd() - 0.5) * 12;
    for (const m of [0, 0.6, 0.7, 5]) {
      const want = rings.some((r) => distToRing([x, z], r) < m); if (want) hits++;
      assert.equal(near(x, z, m), want);
      assert.equal(near(x, z, m, true), rings.some((r) => distToRing([x, z], r) <= m));
    }
  }
  assert.ok(hits > 500);
});

test('layers handed over by the tile worker hold the same numbers', () => {
  const { layers: packed, buffers } = packLayers(layers);
  for (const [k, l] of Object.entries(layers)) {
    assert.deepEqual([...(packed[k].pos as Float64Array)], l.pos);
    assert.deepEqual([...(packed[k].idx as Uint32Array)], l.idx);
    assert.equal(packed[k].height, l.height);
    const r = packed[k].ringPoints;
    assert.deepEqual(r && (l.rings ?? []).map((_, i) => Array.from({ length: r.start[i + 1] - r.start[i] }, (_v, j) => [r.xz[(r.start[i] + j) * 2], r.xz[(r.start[i] + j) * 2 + 1]])), l.rings);
  }
  assert.equal(new Set(buffers).size, buffers.length);
  assert.deepEqual([...flatRings([]).start], [0]);
});

test('a sliced job gives the same result as one run at once, lets frames through, and can be abandoned', async () => {
  function* job(ms: number): Job<number> { let n = 0; for (let i = 0; i < 12; i++) { const t = performance.now(); while (performance.now() - t < ms); n += i; yield; } return n; }
  assert.equal(atOnce(job(0)), 66);
  let others = 0; const timer = setInterval(() => others++, 1);
  assert.equal(await inSlices(job(6)), 66);
  clearInterval(timer);
  assert.ok(others >= 3, `other work ran ${others} times`);
  assert.equal(await inSlices(job(6), () => true), null);
});

test('Wuse II is recognised by its own terrain, never by typed-in corner numbers', () => {
  // the check used to compare with (-2040, -1620), which the data does not have: everything prepared on the way to the
  // gate was thrown away and built again on arrival, all at once
  for (const f of ['GeoBuildings.tsx', 'TerrainMesh.tsx']) {
    const src = readFileSync(new URL('../../apps/client/src/world/wuse2/' + f, import.meta.url), 'utf8');
    assert.match(src, /=== WUSE2_TERRAIN/, f);
    assert.doesNotMatch(src, /origin\[\d\] ===/, f);
  }
});
