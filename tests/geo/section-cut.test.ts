/**
 * No kerb across the road where two map sections join (19 Dec 2026, seen on Constitution Avenue): the upright faces that
 * GeoRoads draws leave out the outline pieces on a section's cut, and only those.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CUT_ORIGIN, CUT_SIZE, onSectionCut } from '../../apps/client/src/world/wuse2/geo/sectionCut.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
type L = { pos: number[]; idx: number[]; rings?: [number, number][][] };
const files = ['apps/client/src/world/wuse2/geo/wuse2-roads.json', ...read('apps/client/public/geo/tiles/index.json').tiles.map((t: { id: string }) => `apps/client/public/geo/tiles/${t.id}/roads.json`)];

/** Is (x, z) on the layer's surface? Triangles sorted into 8 m squares. */
function surface(l: L) {
  const grid = new Map<string, number[]>();
  const p = l.pos;
  for (let i = 0; i < l.idx.length; i += 3) {
    const v = [l.idx[i] * 2, l.idx[i + 1] * 2, l.idx[i + 2] * 2], xs = v.map((k) => p[k]), zs = v.map((k) => p[k + 1]);
    for (let a = Math.floor(Math.min(...xs) / 8); a <= Math.max(...xs) / 8; a++) for (let b = Math.floor(Math.min(...zs) / 8); b <= Math.max(...zs) / 8; b++) (grid.get(`${a},${b}`) ?? grid.set(`${a},${b}`, []).get(`${a},${b}`)!).push(i);
  }
  return (x: number, z: number) => (grid.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []).some((i) => {
    const [a, b, c] = [l.idx[i] * 2, l.idx[i + 1] * 2, l.idx[i + 2] * 2];
    const s = (u: number, v: number) => (p[v] - p[u]) * (z - p[u + 1]) - (p[v + 1] - p[u + 1]) * (x - p[u]);
    const q = [s(a, b), s(b, c), s(c, a)];
    return q.every((k) => k > 1e-6) || q.every((k) => k < -1e-6);
  });
}

test('no upright kerb face lies across a carriageway, and every real kerb face is still drawn', () => {
  let left = 0, kept = 0;
  for (const f of files) {
    const layers = read(f).layers as Record<string, L>;
    const asphalt = surface(layers.asphalt), kerb = surface(layers.edgeKerb);
    for (const ring of layers.edgeKerb.rings ?? []) for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.5) continue;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
      if (onSectionCut(a[0], a[1], b[0], b[1])) { left++; continue; }
      kept++;
      // a face with asphalt close on both sides stands in the road, unless it is the thin tip of a kerb (where carriageways part)
      const tip = [0.005, 0.02].some((d) => kerb(mx + nx * d, mz + nz * d) || kerb(mx - nx * d, mz - nz * d));
      assert.ok(tip || !(asphalt(mx + nx * 0.05, mz + nz * 0.05) && asphalt(mx - nx * 0.05, mz - nz * 0.05)), `${f}: kerb face across the road at ${mx.toFixed(1)}, ${mz.toFixed(1)}`);
    }
  }
  const T = read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json').terrain;
  assert.equal(CUT_SIZE, T.step * (T.size - 1));
  for (const k of [0, 1]) assert.ok(Math.abs(CUT_ORIGIN[k] - T.origin[k]) < 0.006);
  assert.ok(left > 0, 'the cuts are there');
  assert.ok(left < kept * 0.05, `${left} pieces left out of ${left + kept}`);
  assert.equal(onSectionCut(451.01, 1540, 451.01, 1543), true);
  assert.equal(onSectionCut(449, 1540, 451.01, 1543), false, 'a kerb that only reaches the cut is drawn');
});
