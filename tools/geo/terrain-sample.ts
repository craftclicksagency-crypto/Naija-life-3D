/**
 * Ground height (m, game frame) at a world point from the built sections' terrain grids: each tile's own grid inside
 * its square, otherwise the window's (wuse2-benchmark.json). Bilinear, as the game's tiles sample it. These grids come
 * from the 30 m Copernicus surface model (3×3 minimum filter): approximate, and unable to separate a deck from the road
 * below it. Returns null outside every grid.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './wuse2-connectivity.ts';

type XZ = [number, number];
interface Grid { step: number; origin: XZ; size: number; heights: number[] }
const J = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

let cache: { b: { min: XZ; max: XZ }; T: Grid }[] | null = null;
let win: Grid | null = null;
function grids() {
  if (!cache) {
    const index = J('apps/client/public/geo/tiles/index.json').tiles as { bounds: { min: XZ; max: XZ }; base: string }[];
    cache = index.map((t) => ({ b: t.bounds, T: J(`apps/client/public/${t.base}tile.json`).terrain as Grid }));
    win = J('apps/client/src/world/wuse2/geo/wuse2-benchmark.json').terrain as Grid;
  }
  return { tiles: cache, win: win! };
}

export function sampleGrid(T: Grid, x: number, z: number): number | null {
  const u = (x - T.origin[0]) / T.step, v = (z - T.origin[1]) / T.step, rows = T.heights.length / T.size;
  if (u < 0 || v < 0 || u > T.size - 1 || v > rows - 1) return null;
  const i = Math.min(T.size - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v)), fu = u - i, fv = v - j;
  const H = (a: number, b: number) => T.heights[b * T.size + a];
  return (H(i, j) * (1 - fu) + H(i + 1, j) * fu) * (1 - fv) + (H(i, j + 1) * (1 - fu) + H(i + 1, j + 1) * fu) * fv;
}

export function groundAt(x: number, z: number): number | null {
  const { tiles, win: w } = grids();
  const t = tiles.find((g) => x >= g.b.min[0] && x <= g.b.max[0] && z >= g.b.min[1] && z <= g.b.max[1]);
  return sampleGrid(t?.T ?? w, x, z);
}
