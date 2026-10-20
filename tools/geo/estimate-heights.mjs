/**
 * Per-footprint height estimates from the Open Buildings 2.5D 2023 window
 * (data/geo/raw/heights-window.*, written by fetch-heights.mjs).
 *
 * GEO-2 finding (tools/geo/align.mjs, docs/geo/alignment-report.md): the 2.5D raster sits about
 * 3.5–4 m WEST (and up to 1 m south) of BOTH OpenStreetMap and Microsoft ML footprints, which agree
 * with each other to ~1 m. Sentinel-2-derived products carry metre-scale geolocation error, so
 * the raster — not the footprints — is shifted when sampling. OSM geometry is never moved.
 *
 * Height = median building_height where building_presence ≥ 0.5 inside the footprint (after
 * the raster shift); null when < 16 px or < 30% of the footprint is detected.
 *
 * Usage: node tools/geo/estimate-heights.mjs [--no-shift]
 * Output: data/geo/raw/building-heights.json
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { RAW, ROOT } from './lib.mjs';

const UTM = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const hWin = read('heights-window.json');
const bin = fs.readFileSync(path.join(RAW, 'heights-window.bin'));
const N = hWin.width * hWin.height;
const presence = new Float32Array(bin.buffer, bin.byteOffset, N);
const heightR = new Float32Array(bin.buffer, bin.byteOffset + N * 4, N);
const osm = read('osm-benchmark.json').elements;
const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));

// Raster shift from the alignment analysis: moving OSM by (shiftEast, shiftNorth) best matches
// the raster, so footprints are sampled at that offset.
let shift = { shiftEastM: 0, shiftNorthM: 0, applied: false };
const alignFile = path.join(ROOT, 'data/geo/alignment.json');
if (!process.argv.includes('--no-shift') && fs.existsSync(alignFile)) {
  const a = JSON.parse(fs.readFileSync(alignFile, 'utf8'));
  const r = a.rasterShiftSearch.find((x) => x.from === 'OSM (all)' && x.to === 'Open Buildings 2.5D 2023');
  if (r) shift = { shiftEastM: r.shiftEastM, shiftNorthM: r.shiftNorthM, applied: true };
}
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const res = hWin.res, W = hWin.width, H = hWin.height;
const results = [];
for (const w of osm.filter((e) => e.type === 'way' && e.tags?.building)) {
  const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean);
  if (pts.length < 4) continue;
  const poly = pts.map((p) => { const [e, n] = proj4('WGS84', UTM, [p.lon, p.lat]); return [e + shift.shiftEastM, n + shift.shiftNorthM]; });
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - hWin.originE) / res)), c1 = Math.min(W - 1, Math.ceil((Math.max(...xs) - hWin.originE) / res));
  const r0 = Math.max(0, Math.floor((hWin.originN - Math.max(...ys)) / res)), r1 = Math.min(H - 1, Math.ceil((hWin.originN - Math.min(...ys)) / res));
  let inside = 0;
  const hs = [];
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      if (!inPoly(hWin.originE + (c + 0.5) * res, hWin.originN - (r + 0.5) * res, poly)) continue;
      inside++;
      const i = r * W + c;
      if (presence[i] >= 0.5 && heightR[i] > 0) hs.push(heightR[i]);
    }
  hs.sort((a, b) => a - b);
  const coverage = inside ? hs.length / inside : 0;
  const ok = inside >= 16 && coverage >= 0.3;
  results.push({
    osmId: w.id,
    footprintPixels: inside,
    detectedFraction: Math.round(coverage * 100) / 100,
    heightMedian: ok ? Math.round(hs[Math.floor(hs.length / 2)] * 10) / 10 : null,
    heightP90: ok ? Math.round(hs[Math.floor(hs.length * 0.9)] * 10) / 10 : null,
    status: ok ? 'approximate' : 'unknown',
  });
}
const withH = results.filter((r) => r.heightMedian !== null);
const meanDetected = results.reduce((a, r) => a + r.detectedFraction, 0) / results.length;
console.log(`raster shift ${shift.applied ? `applied (E ${shift.shiftEastM} m, N ${shift.shiftNorthM} m)` : 'not applied'}: ${withH.length}/${results.length} footprints with a height; mean detected fraction ${meanDetected.toFixed(3)}`);
fs.writeFileSync(
  path.join(RAW, 'building-heights.json'),
  JSON.stringify({ method: 'median building_height where building_presence ≥ 0.5 inside the OSM footprint; null if < 16 px or < 30% detected', year: 2023, rasterShift: shift, meanDetectedFraction: +meanDetected.toFixed(3), results }, null, 2)
);
