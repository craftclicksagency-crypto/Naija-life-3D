/**
 * Abuja build plan stage A1 (owner, 22 Dec 2026): tap anywhere in the Federal Capital Territory and go there, on its real
 * OpenStreetMap roads and ground, before any of its buildings exist.
 *
 * The FCT's roads and terrain are packed by tools/geo/build-fct.mjs into blocks of 8 × 8 sections (public/geo/fct). Here
 * a 600 m FCT SECTION is made from them on the same grid as Wuse II's built sections, as the same TileGrey + TileRoads a
 * built section has, so the tile streaming, ground, physics, driving, network, map and HUD take it as they take any
 * section (tileData.ts deriveTile). A section that is already built (the Wuse II window, any index tile) is never made.
 *
 * What a section has: the terrain (Copernicus DEM, 30 m) and the OSM roads as asphalt with a dashed centre line on
 * two-way roads. No kerbs, pavements, buildings, trees or street furniture yet ("roads only"). Road widths are estimated
 * from the OSM class and lanes (the rule of tools/geo/build-roads.mjs), never surveyed.
 * Pure apart from fetch; the building runs in the tile worker.
 */
import type { TileGrey, TileIndexEntry, TileRoads } from './tileData';
import type { Wuse2Road } from '../wuse2Data';
import type { RoadLayer } from '../geo/roadLayers';

type XZ = [number, number];
export interface FctIndex {
  origin: XZ; tileM: number; blockTiles: number; step: number; per: number; refElevation: number; heightUnit: number;
  classes: string[];
  /** The FCT boundary, outer ways as flat world x, z (metres). */
  boundary: number[][];
  /** Blocks that hold data ("bx_bz" → number of road runs). */
  blocks: Record<string, number>;
  datasets: { id: string; name: string; licence: string; attribution: string }[];
}
interface FctBlockRoads { names: string[]; roads: [number, number, number, number, number, number[]][] }

let indexP: Promise<FctIndex | null> | null = null;
let index: FctIndex | null = null;
/** The FCT data index (null when the game ships without it). */
export const fctIndex = () => (indexP ??= fetch('/geo/fct/index.json')
  .then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? (r.json() as Promise<FctIndex>) : null))
  .then((j) => (index = j))
  .catch(() => null));
/** The index if already loaded (synchronous callers: the map, the area test). */
export const fctIndexNow = () => index;

const blockOf = (I: FctIndex, ox: number, oz: number) => `${Math.floor(ox / I.blockTiles)}_${Math.floor(oz / I.blockTiles)}`;
/** Inside the FCT boundary (even-odd over its outer ways). */
export function insideFct(I: FctIndex, x: number, z: number) {
  let c = false;
  for (const l of I.boundary) for (let i = 2; i < l.length; i += 2) {
    const ax = l[i - 2], az = l[i - 1], bx = l[i], bz = l[i + 1];
    if ((az > z) !== (bz > z) && x < ax + ((z - az) / (bz - az)) * (bx - ax)) c = !c;
  }
  return c;
}
/** Section offset of a world point on the shared 600 m grid. */
export const sectionAt = (I: FctIndex, x: number, z: number): XZ => [Math.floor((x - I.origin[0]) / I.tileM), Math.floor((z - I.origin[1]) / I.tileM)];
/** May the player go to this point as FCT ground (inside the FCT and its data is in the game)? */
export function fctGround(x: number, z: number) {
  const I = index;
  if (!I) return false;
  const [ox, oz] = sectionAt(I, x, z);
  return I.blocks[blockOf(I, ox, oz)] !== undefined && insideFct(I, x, z);
}

/**
 * The FCT sections within `within` metres of a point, as index entries, leaving out the sections already built
 * (`built`: the index tiles; the Wuse II window is offset [0, 0]).
 */
export function fctEntriesNear(I: FctIndex, built: TileIndexEntry[], x: number, z: number, within: number): TileIndexEntry[] {
  const have = new Set(built.map((e) => `${e.offset[0]},${e.offset[1]}`));
  have.add('0,0');
  const isBuilt = (ox: number, oz: number) => have.has(`${ox},${oz}`);
  const out: TileIndexEntry[] = [];
  const [cx, cz] = sectionAt(I, x, z), r = Math.ceil(within / I.tileM) + 1;
  for (let ox = cx - r; ox <= cx + r; ox++) for (let oz = cz - r; oz <= cz + r; oz++) {
    if (isBuilt(ox, oz) || I.blocks[blockOf(I, ox, oz)] === undefined) continue;
    const min: XZ = [I.origin[0] + ox * I.tileM, I.origin[1] + oz * I.tileM], max: XZ = [min[0] + I.tileM, min[1] + I.tileM];
    const dx = Math.max(min[0] - x, 0, x - max[0]), dz = Math.max(min[1] - z, 0, z - max[1]);
    if (Math.hypot(dx, dz) >= within) continue;
    // a side next to a built section reaches 5 m into it (its surfaces stop 5 m short of an outer edge), as a tile next
    // to the Wuse II window does; next to another FCT section the two meet on the edge
    const side = (dx2: number, dz2: number) => (isBuilt(ox + dx2, oz + dz2) ? 'window' as const : 'tile' as const);
    out.push({
      id: `fct${ox}_${oz}`, name: 'Abuja (roads only)', districtId: 'wuse-2', offset: [ox, oz], bounds: { min, max },
      base: '/geo/fct/', files: { grey: '', roads: '', imagery: '' },
      sides: { w: side(-1, 0), e: side(1, 0), n: side(0, -1), s: side(0, 1) },
      roadsOnly: true, fct: true,
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ building a section
const blockCache = new Map<string, Promise<{ h: Int16Array; r: FctBlockRoads }>>();
function loadBlock(k: string) {
  let p = blockCache.get(k);
  if (!p) {
    p = Promise.all([
      fetch(`/geo/fct/h/${k}.bin`).then((r) => { if (!r.ok) throw new Error(`fct h ${k}: ${r.status}`); return r.arrayBuffer(); }),
      fetch(`/geo/fct/r/${k}.json`).then((r) => { if (!r.ok) throw new Error(`fct r ${k}: ${r.status}`); return r.json() as Promise<FctBlockRoads>; }),
    ]).then(([h, r]) => ({ h: new Int16Array(h), r }));
    p.catch(() => blockCache.delete(k));
    blockCache.set(k, p);
    // a few blocks are enough (a section needs its own; the player moves slowly across 4.8 km)
    if (blockCache.size > 6) blockCache.delete(blockCache.keys().next().value!);
  }
  return p;
}

/** Carriageway width estimate by OSM class and lanes (tools/geo/build-roads.mjs widthEstimate). Never surveyed. */
export function widthEstimate(highway: string, lanes: number | null) {
  if (highway.endsWith('_link')) return 4.5;
  const h = highway.replace('_link', '');
  if (h === 'motorway' || h === 'trunk') return (lanes || 3) * 3.65;
  if (h === 'primary' || h === 'secondary' || h === 'tertiary') return (lanes || 2) * 3.5;
  if (h === 'residential') return 7;
  if (h === 'unclassified') return 6;
  if (h === 'living_street') return 5;
  if (h === 'pedestrian') return 4;
  return 4;
}

type Poly = XZ[];
/** Sutherland–Hodgman: a convex polygon clipped to an axis-aligned box. */
function clipBox(p: Poly, x0: number, z0: number, x1: number, z1: number): Poly {
  const edge = (pts: Poly, inside: (q: XZ) => boolean, cut: (a: XZ, b: XZ) => XZ) => {
    const out: Poly = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cut(a, b));
    }
    return out;
  };
  const atX = (X: number) => (a: XZ, b: XZ): XZ => { const t = (X - a[0]) / (b[0] - a[0]); return [X, a[1] + (b[1] - a[1]) * t]; };
  const atZ = (Z: number) => (a: XZ, b: XZ): XZ => { const t = (Z - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, Z]; };
  let q = p;
  q = edge(q, (v) => v[0] >= x0, atX(x0)); if (q.length < 3) return [];
  q = edge(q, (v) => v[0] <= x1, atX(x1)); if (q.length < 3) return [];
  q = edge(q, (v) => v[1] >= z0, atZ(z0)); if (q.length < 3) return [];
  q = edge(q, (v) => v[1] <= z1, atZ(z1));
  return q.length < 3 ? [] : q;
}
class LayerBuilder {
  pos: number[] = []; idx: number[] = [];
  /** A convex polygon, fanned, wound counter-clockwise in (x, z) as the road surfaces expect. */
  add(p: Poly) {
    if (p.length < 3) return;
    let a = 0;
    for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0; }
    if (Math.abs(a) < 1e-4) return;
    const q = a > 0 ? p : [...p].reverse();
    const b = this.pos.length / 2;
    for (const [x, z] of q) this.pos.push(Math.round(x * 100) / 100, Math.round(z * 100) / 100);
    for (let i = 1; i < q.length - 1; i++) this.idx.push(b, b + i, b + i + 1);
  }
  layer(height: number): RoadLayer { return { pos: this.pos, idx: this.idx, height, rings: [] }; }
}
const PIECE_M = 4;
const DISC = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2), Math.sin((i / 12) * Math.PI * 2)] as XZ);

/** Liang–Barsky: the part of segment ab inside the box, as [t0, t1], or null. */
function clipSeg(a: XZ, b: XZ, x0: number, z0: number, x1: number, z1: number): [number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dz, a[1] - z0], [dz, z1 - a[1]]] as [number, number][]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

let nextId = 9e14;
/** A FCT section's files, made from its block (in the tile worker). */
export async function buildFctTile(e: TileIndexEntry): Promise<{ grey: TileGrey; roads: TileRoads }> {
  const I = await fctIndex();
  if (!I) throw new Error('no FCT data');
  const [ox, oz] = e.offset;
  const bx = Math.floor(ox / I.blockTiles), bz = Math.floor(oz / I.blockTiles);
  const blk = await loadBlock(`${bx}_${bz}`);
  const bxM = I.origin[0] + bx * I.blockTiles * I.tileM, bzM = I.origin[1] + bz * I.blockTiles * I.tileM;
  // terrain: the section's 21 × 21 points of the block's grid
  const n = Math.round(I.tileM / I.step) + 1, i0 = (ox - bx * I.blockTiles) * (n - 1), j0 = (oz - bz * I.blockTiles) * (n - 1);
  const heights: number[] = new Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) heights[j * n + i] = blk.h[(j0 + j) * I.per + (i0 + i)] * I.heightUnit;
  const { min, max } = e.bounds;
  const sd = e.sides!;
  const ext = (k: 'w' | 'e' | 'n' | 's') => (sd[k] === 'window' ? 5 : 0);
  // surfaces: the section, and 5 m into a built neighbour (where that neighbour's own surfaces stop)
  const X0 = min[0] - ext('w'), Z0 = min[1] - ext('n'), X1 = max[0] + ext('e'), Z1 = max[1] + ext('s');
  const asphalt = new LayerBuilder(), paint = new LayerBuilder();
  const roads: Wuse2Road[] = [];
  const meta: TileRoads['roads'] = [];
  for (const [, nameI, clsCode, lanes, oneway, flat] of blk.r.roads) {
    const link = clsCode >= 100, cls = I.classes[clsCode % 100];
    const highway = cls + (link ? '_link' : '');
    const w = widthEstimate(highway, lanes || null), hw = w / 2;
    const pts: XZ[] = [];
    for (let i = 0; i < flat.length; i += 2) pts.push([bxM + flat[i] / 10, bzM + flat[i + 1] / 10]);
    // quick reject: nothing within reach of the section
    let near = false;
    for (const p of pts) if (p[0] > X0 - 200 && p[0] < X1 + 200 && p[1] > Z0 - 200 && p[1] < Z1 + 200) { near = true; break; }
    if (!near) continue;
    let touched = false;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (Math.max(a[0], b[0]) < X0 - hw || Math.min(a[0], b[0]) > X1 + hw || Math.max(a[1], b[1]) < Z0 - hw || Math.min(a[1], b[1]) > Z1 + hw) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.01) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = -uz * hw, nz = ux * hw;
      const k = Math.max(1, Math.ceil(L / PIECE_M));
      for (let s = 0; s < k; s++) {
        const p0: XZ = [a[0] + ((b[0] - a[0]) * s) / k, a[1] + ((b[1] - a[1]) * s) / k], p1: XZ = [a[0] + ((b[0] - a[0]) * (s + 1)) / k, a[1] + ((b[1] - a[1]) * (s + 1)) / k];
        const q = clipBox([[p0[0] + nx, p0[1] + nz], [p1[0] + nx, p1[1] + nz], [p1[0] - nx, p1[1] - nz], [p0[0] - nx, p0[1] - nz]], X0, Z0, X1, Z1);
        if (q.length) { asphalt.add(q); touched = true; }
      }
      // round joins and ends, so bends and junctions have no notches
      for (const c of i === 1 ? [a, b] : [b]) asphalt.add(clipBox(DISC.map(([dx, dz]) => [c[0] + dx * hw, c[1] + dz * hw] as XZ), X0, Z0, X1, Z1));
      // a dashed centre line on two-way roads wide enough for two lanes (3 m dashes every 9 m)
      if (!oneway && w >= 6 && !link && cls !== 'service' && cls !== 'pedestrian') {
        const lw = 0.075;
        for (let d = 2; d + 3 <= L - 2; d += 9) {
          const s0: XZ = [a[0] + ux * d, a[1] + uz * d], s1: XZ = [a[0] + ux * (d + 3), a[1] + uz * (d + 3)];
          paint.add(clipBox([[s0[0] - uz * lw, s0[1] + ux * lw], [s1[0] - uz * lw, s1[1] + ux * lw], [s1[0] + uz * lw, s1[1] - ux * lw], [s0[0] + uz * lw, s0[1] - ux * lw]], X0, Z0, X1, Z1));
        }
      }
    }
    if (!touched) continue;
    // the centreline cut exactly at the section's edges (the network and the map join neighbouring sections by these points)
    let run: XZ[] = [];
    const flush = () => {
      if (run.length > 1) {
        const id = nextId++;
        roads.push({ osmId: id, name: nameI >= 0 ? blk.r.names[nameI] : null, highway, lanes: lanes || null, oneway: !!oneway, points: run });
        meta.push({ osmId: id, widthM: w, kerbed: false });
      }
      run = [];
    };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], c = clipSeg(a, b, min[0], min[1], max[0], max[1]);
      if (!c) { flush(); continue; }
      const p0: XZ = [a[0] + (b[0] - a[0]) * c[0], a[1] + (b[1] - a[1]) * c[0]], p1: XZ = [a[0] + (b[0] - a[0]) * c[1], a[1] + (b[1] - a[1]) * c[1]];
      if (!run.length) run.push(p0);
      run.push(p1);
      if (c[1] < 1) flush();
    }
    flush();
  }
  const none = (h: number): RoadLayer => ({ pos: [], idx: [], height: h, rings: [] });
  const grey: TileGrey = {
    terrain: { step: I.step, origin: [min[0], min[1]], size: n, heights },
    roads,
    buildings: [],
    datasets: I.datasets,
  };
  return {
    grey,
    roads: {
      roads: meta,
      layers: { asphalt: asphalt.layer(0), markings: paint.layer(0.012), edgeKerb: none(0.12), gutter: none(0.03), drain: none(0.05), stoneKerb: none(0.18), sidewalk: none(0.15) },
    },
  };
}
