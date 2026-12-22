/**
 * Which triangle of a road layer covers a point: the layer's triangles bucketed on a 5 m grid, in flat number
 * arrays (no text keys or per-triangle arrays, which took long enough on a phone to stop the game while a
 * section loaded). Built once per layer and shared by every test that reads it. Pure, no three.js.
 */
export interface GridLayer { pos: ArrayLike<number>; idx: ArrayLike<number> }
const G = 5;
export interface LayerGrid { covers(x: number, z: number): boolean }

const cache = new WeakMap<GridLayer, LayerGrid>();
/** The layer's grid (built on first use). The layer must not be changed afterwards. */
export function layerGrid(L: GridLayer): LayerGrid {
  let g = cache.get(L);
  if (!g) cache.set(L, (g = build(L)));
  return g;
}

function build({ pos, idx }: GridLayer): LayerGrid {
  const n = Math.floor(idx.length / 3);
  if (!n) return { covers: () => false };
  // the cells each triangle touches
  const box = new Int32Array(n * 4);
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
  for (let t = 0; t < n; t++) {
    const a = idx[t * 3] * 2, b = idx[t * 3 + 1] * 2, c = idx[t * 3 + 2] * 2;
    const x0 = Math.floor(Math.min(pos[a], pos[b], pos[c]) / G), x1 = Math.floor(Math.max(pos[a], pos[b], pos[c]) / G);
    const z0 = Math.floor(Math.min(pos[a + 1], pos[b + 1], pos[c + 1]) / G), z1 = Math.floor(Math.max(pos[a + 1], pos[b + 1], pos[c + 1]) / G);
    box[t * 4] = x0; box[t * 4 + 1] = x1; box[t * 4 + 2] = z0; box[t * 4 + 3] = z1;
    if (x0 < i0) i0 = x0; if (x1 > i1) i1 = x1; if (z0 < j0) j0 = z0; if (z1 > j1) j1 = z1;
  }
  const cols = i1 - i0 + 1, rows = j1 - j0 + 1;
  // count, then fill: start[c]..start[c + 1] are the triangles of cell c
  const start = new Uint32Array(cols * rows + 1);
  for (let t = 0; t < n; t++) for (let i = box[t * 4]; i <= box[t * 4 + 1]; i++) for (let j = box[t * 4 + 2]; j <= box[t * 4 + 3]; j++) start[(j - j0) * cols + i - i0 + 1]++;
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
  const next = start.slice(0, cols * rows), tris = new Uint32Array(start[cols * rows]);
  for (let t = 0; t < n; t++) for (let i = box[t * 4]; i <= box[t * 4 + 1]; i++) for (let j = box[t * 4 + 2]; j <= box[t * 4 + 3]; j++) tris[next[(j - j0) * cols + i - i0]++] = t * 3;
  return {
    covers(x, z) {
      const i = Math.floor(x / G) - i0, j = Math.floor(z / G) - j0;
      if (!(i >= 0 && i < cols && j >= 0 && j < rows)) return false;
      const cell = j * cols + i;
      for (let k = start[cell]; k < start[cell + 1]; k++) {
        const t = tris[k], a = idx[t] * 2, b = idx[t + 1] * 2, c = idx[t + 2] * 2;
        const ax = pos[a], az = pos[a + 1], bx = pos[b], bz = pos[b + 1], cx = pos[c], cz = pos[c + 1];
        const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz), d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz), d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
        if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
      }
      return false;
    },
  };
}
