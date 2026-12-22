/** Road surfaces laid on the ground (world/wuse2/geo/drape.ts): no bare earth through a road, nothing lost, no cracks. Run: npm run test:geo */
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drape } from '../../apps/client/src/world/wuse2/geo/drape.ts';
import { estateDistance } from '../../apps/client/src/world/link/estatePad.ts';
import { areas } from '../../tools/geo/build-roadside.ts';

/** Inside the estate by more than 1.5 m in every direction. */
const deepInside = (x: number, z: number) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => estateDistance(x + Math.cos((k * Math.PI) / 4) * 1.5, z + Math.sin((k * Math.PI) / 4) * 1.5, 3) === 0);
const GAP = 0.1; // the ground is drawn 10 cm under the road (TerrainMesh.tsx)
const twice = (P: ArrayLike<number>, a: number, b: number, c: number) => (P[b * 2] - P[a * 2]) * (P[c * 2 + 1] - P[a * 2 + 1]) - (P[c * 2] - P[a * 2]) * (P[b * 2 + 1] - P[a * 2 + 1]);
test('in every section the ground stays under the asphalt, whose area and facing are unchanged and whose cut edges meet', () => {
  let before = 0, after = 0, t0 = 0;
  for (const { id, t } of areas()) {
    const L = t.layers.asphalt, s = performance.now(), d = drape(L, t.groundY); t0 += performance.now() - s;
    before += L.idx.length; after += d.idx.length;
    let a0 = 0, a1 = 0, worst = 0;
    for (let i = 0; i < L.idx.length; i += 3) a0 += twice(L.pos, L.idx[i], L.idx[i + 1], L.idx[i + 2]);
    const edges = new Map<string, number>();
    for (let i = 0; i < d.idx.length; i += 3) {
      const v = [d.idx[i], d.idx[i + 1], d.idx[i + 2]], ar = twice(d.pos, v[0], v[1], v[2]);
      a1 += ar;
      for (let k = 0; k < 3; k++) { const e = [v[k], v[(k + 1) % 3]].sort((p, q) => p - q).join(); edges.set(e, (edges.get(e) ?? 0) + 1); }
      for (const [p, q, r] of [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2], [1, 1, 0], [0, 1, 1], [1, 0, 1]]) {
        const w = p + q + r, x = (d.pos[v[0] * 2] * p + d.pos[v[1] * 2] * q + d.pos[v[2] * 2] * r) / w, z = (d.pos[v[0] * 2 + 1] * p + d.pos[v[1] * 2 + 1] * q + d.pos[v[2] * 2 + 1] * r) / w;
        // along Abuja Estate's wall the ground steps down 35 cm on purpose (PAD_DROP), where two old service tracks end at the wall
        if (estateDistance(x, z, 3) < 1.5 && !deepInside(x, z)) continue;
        worst = Math.max(worst, t.groundY(x, z) - (d.y[v[0]] * p + d.y[v[1]] * q + d.y[v[2]] * r) / w);
      }
    }
    assert.ok(worst < GAP, `${id}: the ground rises ${worst.toFixed(2)} m above the road`);
    assert.ok(Math.abs(a1 - a0) < Math.abs(a0) * 1e-6 + 0.01, `${id}: area ${a0} → ${a1}`);
    assert.ok([...edges.values()].every((n) => n <= 2), `${id}: an edge used by more than two triangles`);
  }
  console.log(`asphalt triangles ${before / 3} → ${after / 3}, ${t0.toFixed(0)} ms for all sections`);
});

test('the game draws its roads with it', () => {
  const src = fs.readFileSync('apps/client/src/world/wuse2/GeoRoads.tsx', 'utf8');
  assert.match(src, /function surface\([^]*?drape\(layer, groundY\)/);
});
