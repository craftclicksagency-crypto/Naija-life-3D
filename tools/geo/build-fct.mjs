/**
 * Abuja build plan stage A1: packs the FCT's roads and terrain (tools/geo/fetch-fct.mjs → data/geo/raw/fct) into small
 * files the game streams, so a tap anywhere in the FCT can be travelled to and stands on real OSM roads and ground.
 *
 * The FCT is cut into BLOCKS of 8 × 8 sections (4.8 km), on the same 600 m grid as the Wuse II window and its tiles
 * (tools/geo/tiles.mjs), so a section of FCT ground meets a built section exactly on their shared edge.
 *
 *  - public/geo/fct/index.json   the grid, the FCT boundary (world metres), the blocks that hold data, the datasets.
 *  - public/geo/fct/h/<bx>_<bz>.bin   terrain: (8·20 + 1)² heights, Int16 decimetres above the Wuse II reference
 *    elevation (the same vertical reference as every tile), every 30 m; 3 × 3 minimum filter on the DEM first, as
 *    build-benchmark.mjs does (a rough bare-ground approximation of the surface model).
 *  - public/geo/fct/r/<bx>_<bz>.json  roads: the runs of every OSM road way that pass within 40 m of the block, as
 *    decimetres from the block's corner. Widths are not stored: the game estimates them by class (as build-roads.mjs).
 *
 * Nothing is invented: every road is an OSM way with its OSM name, class, lanes and oneway; the surfaces the game draws
 * from them are estimates, and labelled so. © OpenStreetMap contributors (ODbL 1.0); Copernicus DEM GLO-30.
 *
 * Usage: node tools/geo/build-fct.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './lib.mjs';
import { geoToWorld, worldToGeo } from '../../packages/shared/src/geo.ts';

const RAW = path.join(ROOT, 'data/geo/raw/fct');
const OUT = path.join(ROOT, 'apps/client/public/geo/fct');
const TILE_M = 600, BLOCK = 8, STEP = 30, PER = (BLOCK * TILE_M) / STEP + 1; // 161
const BLOCK_M = BLOCK * TILE_M;
const MARGIN = 40;
const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'pedestrian'];

// ---------------------------------------------------------------- the grid (the Wuse II window's corner)
const tiles = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public/geo/tiles/index.json'), 'utf8')).tiles;
const ref = tiles[0];
const X0 = ref.bounds.min[0] - TILE_M * ref.offset[0], Z0 = ref.bounds.min[1] - TILE_M * ref.offset[1];
for (const t of tiles) {
  const ex = X0 + TILE_M * t.offset[0], ez = Z0 + TILE_M * t.offset[1];
  if (Math.abs(ex - t.bounds.min[0]) > 0.01 || Math.abs(ez - t.bounds.min[1]) > 0.01) throw new Error(`tile ${t.id} is off the 600 m grid`);
}
const refElevation = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json'), 'utf8')).grid.referenceElevation;

// ---------------------------------------------------------------- boundary (unordered outer segments: even-odd test)
const bJson = JSON.parse(fs.readFileSync(path.join(RAW, 'boundary.json'), 'utf8'));
const relEl = bJson.elements.find((e) => e.type === 'relation');
const lines = relEl.members.filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry).map((m) => m.geometry.map((g) => { const w = geoToWorld({ lat: g.lat, lon: g.lon }); return [w.x, w.z]; }));
const segs = lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b]));
function insideFct(x, z) {
  let c = false;
  for (const [a, b] of segs) if ((a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) c = !c;
  return c;
}
const simplify = (l) => { const out = [l[0]]; for (const p of l.slice(1)) if (Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 60) out.push(p); out.push(l[l.length - 1]); return out; };

// ---------------------------------------------------------------- terrain
const dm = JSON.parse(fs.readFileSync(path.join(RAW, 'dem.json'), 'utf8'));
const rawDem = new Float32Array(fs.readFileSync(path.join(RAW, 'dem.bin')).buffer.slice(0));
const W = dm.width, H = dm.height;
const dem = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let m = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { const v = rawDem[yy * W + xx]; if (v === v && v < m) m = v; } }
  dem[y * W + x] = m === Infinity ? NaN : m;
}
const demAt = (lat, lon) => {
  const fx = (lon - dm.lon0) / dm.dLon, fy = (lat - dm.lat0) / dm.dLat;
  const x0 = Math.max(0, Math.min(W - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
  const e = (x, y) => dem[y * W + x];
  const v = (e(x0, y0) * (1 - tx) + e(x0 + 1, y0) * tx) * (1 - ty) + (e(x0, y0 + 1) * (1 - tx) + e(x0 + 1, y0 + 1) * tx) * ty;
  return v === v ? v : refElevation;
};

// ---------------------------------------------------------------- blocks in the FCT
let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
for (const [a] of segs) { const bx = Math.floor((a[0] - X0) / BLOCK_M), bz = Math.floor((a[1] - Z0) / BLOCK_M); bx0 = Math.min(bx0, bx); bx1 = Math.max(bx1, bx); bz0 = Math.min(bz0, bz); bz1 = Math.max(bz1, bz); }
const blocks = new Map();
for (let bx = bx0; bx <= bx1; bx++) for (let bz = bz0; bz <= bz1; bz++) {
  const x = X0 + bx * BLOCK_M, z = Z0 + bz * BLOCK_M;
  let hit = false;
  for (let i = 0; i < BLOCK && !hit; i++) for (let j = 0; j < BLOCK && !hit; j++) hit = insideFct(x + (i + 0.5) * TILE_M, z + (j + 0.5) * TILE_M);
  if (!hit) hit = segs.some(([a]) => a[0] >= x && a[0] <= x + BLOCK_M && a[1] >= z && a[1] <= z + BLOCK_M);
  if (hit) blocks.set(`${bx}_${bz}`, { bx, bz, x, z, roads: [] });
}
console.log(`grid corner (${X0.toFixed(2)}, ${Z0.toFixed(2)}); ${blocks.size} blocks of ${BLOCK_M} m in the FCT`);

// ---------------------------------------------------------------- roads into blocks
const names = new Map();
const nameIdx = (n) => { if (n == null) return -1; if (!names.has(n)) names.set(n, names.size); return names.get(n); };
const seen = new Set();
let nWays = 0;
for (const f of fs.readdirSync(RAW).filter((f) => /^roads-.*\.json$/.test(f))) {
  for (const w of JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8')).elements) {
    if (w.type !== 'way' || !w.geometry || seen.has(w.id)) continue;
    seen.add(w.id);
    const hw = w.tags?.highway ?? '';
    const cls = CLASSES.indexOf(hw.replace('_link', ''));
    if (cls < 0) continue;
    if (w.tags?.area === 'yes') continue;
    const pts = w.geometry.filter(Boolean).map((g) => { const p = geoToWorld({ lat: g.lat, lon: g.lon }); return [p.x, p.z]; });
    if (pts.length < 2) continue;
    nWays++;
    const meta = { id: w.id, name: nameIdx(w.tags?.name ?? null), cls: cls + (hw.endsWith('_link') ? 100 : 0), lanes: Number(w.tags?.lanes) || 0, oneway: w.tags?.oneway === 'yes' || w.tags?.oneway === '1' || hw.startsWith('motorway') || w.tags?.junction === 'roundabout' ? 1 : 0 };
    // which blocks each segment passes near
    const touch = new Map();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const x0 = Math.floor((Math.min(a[0], b[0]) - MARGIN - X0) / BLOCK_M), x1 = Math.floor((Math.max(a[0], b[0]) + MARGIN - X0) / BLOCK_M);
      const z0 = Math.floor((Math.min(a[1], b[1]) - MARGIN - Z0) / BLOCK_M), z1 = Math.floor((Math.max(a[1], b[1]) + MARGIN - Z0) / BLOCK_M);
      for (let bx = x0; bx <= x1; bx++) for (let bz = z0; bz <= z1; bz++) { const k = `${bx}_${bz}`; if (!blocks.has(k)) continue; let s = touch.get(k); if (!s) touch.set(k, (s = [])); s.push(i); }
    }
    for (const [k, idx] of touch) {
      const blk = blocks.get(k);
      // consecutive segments into runs of original vertices (cut points are never invented)
      let run = null;
      const flush = () => { if (run) blk.roads.push([meta.id, meta.name, meta.cls, meta.lanes, meta.oneway, run.flatMap(([x, z]) => [Math.round((x - blk.x) * 10), Math.round((z - blk.z) * 10)])]); run = null; };
      let last = -2;
      for (const i of idx) {
        if (i !== last + 1) { flush(); run = [pts[i - 1]]; }
        run.push(pts[i]);
        last = i;
      }
      flush();
    }
  }
}
console.log(`${nWays} OSM road ways, ${names.size} names`);

// ---------------------------------------------------------------- write
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'h'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'r'), { recursive: true });
const nameList = [...names.keys()];
let bytes = 0;
const index = {};
for (const [k, b] of blocks) {
  const h = new Int16Array(PER * PER);
  for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) {
    const g = worldToGeo(b.x + i * STEP, b.z + j * STEP);
    h[j * PER + i] = Math.max(-32768, Math.min(32767, Math.round((demAt(g.lat, g.lon) - refElevation) * 10)));
  }
  const hb = Buffer.from(h.buffer);
  fs.writeFileSync(path.join(OUT, 'h', `${k}.bin`), hb);
  // the block's own names only, so a block is read alone
  const local = new Map();
  const roads = b.roads.map((r) => { const n = r[1] < 0 ? -1 : (local.has(r[1]) ? local.get(r[1]) : (local.set(r[1], local.size), local.get(r[1]))); return [r[0], n, r[2], r[3], r[4], r[5]]; });
  const rj = JSON.stringify({ names: [...local.keys()].map((i) => nameList[i]), roads });
  fs.writeFileSync(path.join(OUT, 'r', `${k}.json`), rj);
  bytes += hb.length + rj.length;
  index[k] = roads.length;
}
const out = {
  note: 'Abuja build plan stage A1: the FCT\'s OSM roads and terrain, packed by tools/geo/build-fct.mjs. Roads only: no buildings. Road widths are estimated by class in the game, not surveyed.',
  generated: new Date().toISOString(),
  origin: [X0, Z0], tileM: TILE_M, blockTiles: BLOCK, step: STEP, per: PER, refElevation, heightUnit: 0.1,
  classes: CLASSES,
  boundary: lines.map((l) => simplify(l).flatMap(([x, z]) => [Math.round(x), Math.round(z)])),
  blocks: index,
  datasets: [
    { id: 'osm-fct-roads', name: 'OpenStreetMap roads of the Federal Capital Territory', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' },
    { id: 'osm-fct-boundary', name: `OpenStreetMap FCT boundary (relation ${relEl.id})`, licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' },
    { id: 'copernicus-dem-glo30-fct', name: 'Copernicus DEM GLO-30', licence: 'Copernicus DEM GLO-30 licence', attribution: 'produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved' },
  ],
};
const ij = JSON.stringify(out);
fs.writeFileSync(path.join(OUT, 'index.json'), ij);
bytes += ij.length;
console.log(`${blocks.size} blocks, ${(bytes / 1e6).toFixed(1)} MB → ${rel(OUT)}`);
