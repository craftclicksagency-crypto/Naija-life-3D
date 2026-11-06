/**
 * GEO-2 alignment analysis: where does the ~4 m offset between OpenStreetMap footprints and the
 * Open Buildings 2.5D building map come from?
 *
 * Sources compared (all in UTM 32N, the native grid of both rasters; no local projection is
 * involved, so projection code cannot cause an offset here):
 *  OSM   all footprints; split into hand-traced and Microsoft-imported (source tag)
 *  MS    Microsoft Global ML Building Footprints, release 2026-02-03 (high-resolution imagery)
 *  OB25  Google Open Buildings 2.5D Temporal 2023 presence ≥ 0.5 (Sentinel-2, ~4 m effective)
 *
 * Two methods:
 *  1. Raster shift search: both sources rasterised on the same grid; IoU over shifts of
 *     ±12 m (1 m grid), refined at 0.5 m around the best shift.
 *  2. Building matches (OSM ↔ MS): each OSM footprint matched to the MS footprint with the
 *     largest overlap (IoU ≥ 0.3 after allowing ±6 m); centroid offset per pair; median and
 *     bootstrap 95% confidence interval.
 *
 * Shifts are reported as "move dataset A by (east, north) metres to best match dataset B".
 * Usage: node tools/geo/align.mjs → data/geo/alignment.json
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { DATA, RAW, ROOT } from './lib.mjs';

const UTM = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const hWin = read('heights-window.json');
const hBin = fs.readFileSync(path.join(RAW, 'heights-window.bin'));
const presence = new Float32Array(hBin.buffer, hBin.byteOffset, hWin.width * hWin.height);
const osm = read('osm-benchmark.json').elements;
const ms = read('ms-footprints.json').footprints;

// ---- polygons in UTM metres
const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));
const toUtm = ([lon, lat]) => proj4('WGS84', UTM, [lon, lat]);
const osmPolys = osm
  .filter((e) => e.type === 'way' && e.tags?.building)
  .map((w) => ({ id: w.id, src: /microsoft/i.test(w.tags.source ?? '') ? 'osm-microsoft-import' : 'osm-hand-traced', ring: w.nodes.map((id) => nodes.get(id)).filter(Boolean).map((n) => toUtm([n.lon, n.lat])) }))
  .filter((p) => p.ring.length >= 4);
const msPolys = ms.map((f, i) => ({ id: i, src: 'ms', ring: f.ring.map(toUtm) }));

// ---- rasterisation on the OB25 window grid (0.5 m), optionally downsampled
const RES = hWin.res, W = hWin.width, H = hWin.height, E0 = hWin.originE, N0 = hWin.originN;
const inPoly = (x, y, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
function rasterise(polys) {
  const m = new Uint8Array(W * H);
  for (const p of polys) {
    const xs = p.ring.map((q) => q[0]), ys = p.ring.map((q) => q[1]);
    const c0 = Math.max(0, Math.floor((Math.min(...xs) - E0) / RES)), c1 = Math.min(W - 1, Math.ceil((Math.max(...xs) - E0) / RES));
    const r0 = Math.max(0, Math.floor((N0 - Math.max(...ys)) / RES)), r1 = Math.min(H - 1, Math.ceil((N0 - Math.min(...ys)) / RES));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (inPoly(E0 + (c + 0.5) * RES, N0 - (r + 0.5) * RES, p.ring)) m[r * W + c] = 1;
  }
  return m;
}
const down = (m, f) => {
  const w = Math.floor(W / f), h = Math.floor(H / f), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) s += m[(y * f + dy) * W + x * f + dx]; o[y * w + x] = s * 2 >= f * f ? 1 : 0; }
  return { m: o, w, h, res: RES * f };
};
const MARGIN_M = 13;
function iouAt(A, B, sx, sy) { // shift A by (sx cells east, sy cells north)
  const mg = Math.ceil(MARGIN_M / A.res);
  let inter = 0, uni = 0;
  for (let y = mg; y < A.h - mg; y++)
    for (let x = mg; x < A.w - mg; x++) {
      const a = A.m[(y + sy) * A.w + (x - sx)], b = B.m[y * B.w + x];
      inter += a & b;
      uni += a | b;
    }
  return uni ? inter / uni : 0;
}
function bestShift(A2, B2, A1, B1) {
  let best = { sx: 0, sy: 0, v: -1 };
  for (let sy = -12; sy <= 12; sy++) for (let sx = -12; sx <= 12; sx++) { const v = iouAt(A2, B2, sx, sy); if (v > best.v) best = { sx, sy, v }; }
  // Refine at the native 0.5 m grid around the coarse optimum (±1.5 m).
  let fine = { sx: best.sx * 2, sy: best.sy * 2, v: -1 };
  for (let sy = best.sy * 2 - 3; sy <= best.sy * 2 + 3; sy++) for (let sx = best.sx * 2 - 3; sx <= best.sx * 2 + 3; sx++) { const v = iouAt(A1, B1, sx, sy); if (v > fine.v) fine = { sx, sy, v }; }
  // Curvature: how fast IoU falls 1 m either side of the optimum (a flat peak = weak evidence).
  const at = (dx, dy) => iouAt(A1, B1, fine.sx + dx, fine.sy + dy);
  return {
    shiftEastM: fine.sx * RES,
    shiftNorthM: fine.sy * RES,
    iouAtBest: +fine.v.toFixed(3),
    iouAtZero: +iouAt(A1, B1, 0, 0).toFixed(3),
    iouDropAt1m: +(fine.v - Math.max(at(2, 0), at(-2, 0), at(0, 2), at(0, -2))).toFixed(3),
  };
}

const masks = {
  'OSM (all)': rasterise(osmPolys),
  'OSM hand-traced': rasterise(osmPolys.filter((p) => p.src === 'osm-hand-traced')),
  'OSM Microsoft-imported': rasterise(osmPolys.filter((p) => p.src === 'osm-microsoft-import')),
  'Microsoft ML 2026': rasterise(msPolys),
  'Open Buildings 2.5D 2023': Uint8Array.from(presence, (v) => (v >= 0.5 ? 1 : 0)),
};
const pack = (m) => ({ full: { m, w: W, h: H, res: RES }, coarse: down(m, 2) });
const P = Object.fromEntries(Object.entries(masks).map(([k, m]) => [k, pack(m)]));
const pairs = [
  ['OSM (all)', 'Open Buildings 2.5D 2023'],
  ['OSM (all)', 'Microsoft ML 2026'],
  ['OSM hand-traced', 'Microsoft ML 2026'],
  ['OSM Microsoft-imported', 'Microsoft ML 2026'],
  ['Microsoft ML 2026', 'Open Buildings 2.5D 2023'],
  ['OSM hand-traced', 'Open Buildings 2.5D 2023'],
];
const rasterResults = pairs.map(([a, b]) => {
  const r = bestShift(P[a].coarse, P[b].coarse, P[a].full, P[b].full);
  console.log(`${a.padEnd(24)} → ${b.padEnd(26)} shift E ${String(r.shiftEastM).padStart(5)} m, N ${String(r.shiftNorthM).padStart(5)} m · IoU ${r.iouAtZero} → ${r.iouAtBest} (drop at ±1 m ${r.iouDropAt1m})`);
  return { from: a, to: b, ...r };
});

// ---- building-level matches OSM ↔ MS
const centroid = (ring) => { let a = 0, cx = 0, cy = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f; } a /= 2; return a ? [cx / (6 * a), cy / (6 * a), Math.abs(a)] : [ring[0][0], ring[0][1], 0]; };
const msC = msPolys.map((p) => ({ p, c: centroid(p.ring) }));
const matches = [];
for (const o of osmPolys) {
  const [ox, oy, oa] = centroid(o.ring);
  if (oa < 30) continue;
  // Candidates within 10 m with similar area.
  const cand = msC.filter(({ c }) => Math.hypot(c[0] - ox, c[1] - oy) < 10 && c[2] > oa * 0.5 && c[2] < oa * 2);
  if (!cand.length) continue;
  const best = cand.sort((a, b) => Math.hypot(a.c[0] - ox, a.c[1] - oy) - Math.hypot(b.c[0] - ox, b.c[1] - oy))[0];
  matches.push({ osmId: o.id, src: o.src, dE: best.c[0] - ox, dN: best.c[1] - oy, areaRatio: best.c[2] / oa });
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
function bootstrap(arr, n = 2000) {
  if (arr.length < 5) return null;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const meds = [];
  for (let k = 0; k < n; k++) meds.push(median(Array.from(arr, () => arr[Math.floor(rnd() * arr.length)])));
  meds.sort((a, b) => a - b);
  return [+meds[Math.floor(n * 0.025)].toFixed(2), +meds[Math.floor(n * 0.975)].toFixed(2)];
}
const summarise = (list, label) => {
  const dE = list.map((m) => m.dE), dN = list.map((m) => m.dN);
  const r = { group: label, pairs: list.length, medianEastM: median(dE) && +median(dE).toFixed(2), medianNorthM: median(dN) && +median(dN).toFixed(2), ci95EastM: bootstrap(dE), ci95NorthM: bootstrap(dN), medianAbsDeviationM: list.length ? +median(list.map((m) => Math.hypot(m.dE - median(dE), m.dN - median(dN)))).toFixed(2) : null };
  console.log(`matches ${label}: ${JSON.stringify(r)}`);
  return r;
};
const matchResults = [summarise(matches, 'all OSM ↔ MS'), summarise(matches.filter((m) => m.src === 'osm-hand-traced'), 'hand-traced OSM ↔ MS'), summarise(matches.filter((m) => m.src === 'osm-microsoft-import'), 'MS-imported OSM ↔ MS')];

// ---- coverage: buildings present in one source and not the others (no geometry is changed)
const area = (m) => Math.round(m.reduce((a, v) => a + v, 0) * RES * RES);
const onlyIn = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] && !b[i]) n++; return Math.round(n * RES * RES); };
const coverage = {
  areaM2: Object.fromEntries(Object.entries(masks).map(([k, m]) => [k, area(m)])),
  msAreaNotInOsmM2: onlyIn(masks['Microsoft ML 2026'], masks['OSM (all)']),
  osmAreaNotInMsM2: onlyIn(masks['OSM (all)'], masks['Microsoft ML 2026']),
  footprintCounts: { osm: osmPolys.length, osmHandTraced: osmPolys.filter((p) => p.src === 'osm-hand-traced').length, osmMicrosoftImport: osmPolys.filter((p) => p.src === 'osm-microsoft-import').length, microsoft2026: msPolys.length },
};
console.log('coverage', JSON.stringify(coverage));

const out = { generated: new Date().toISOString(), crs: 'EPSG:32632 (native grid of the rasters)', window: { originE: E0, originN: N0, sizeM: W * RES }, shiftConvention: 'move "from" by (east, north) metres to best match "to"', rasterShiftSearch: rasterResults, buildingMatches: matchResults, coverage };
fs.writeFileSync(path.join(DATA, 'alignment.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`→ ${path.relative(ROOT, path.join(DATA, 'alignment.json')).replaceAll('\\', '/')}`);
