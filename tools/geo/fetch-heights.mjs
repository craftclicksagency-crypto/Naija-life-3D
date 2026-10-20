/**
 * Building heights for the benchmark window from Google Open Buildings 2.5D Temporal (2023),
 * read from the public GeoTIFFs with HTTP range requests (only the window is fetched).
 *
 * Each OpenStreetMap footprint in the window gets a height ESTIMATE: the median of the raster's
 * building_height over footprint pixels where building_presence ≥ 0.5. Footprints with too few
 * such pixels get no height (never invented). Effective resolution is ~4 m, so small buildings
 * are unreliable; every value is labelled "approximate".
 *
 * Usage: node tools/geo/fetch-heights.mjs   (after fetch-osm.mjs)
 * Output: data/geo/raw/heights-window.bin/.json, data/geo/raw/building-heights.json + manifest.
 * Licence: CC BY 4.0 or ODbL 1.0 at the user's choice (we use ODbL, matching OpenStreetMap).
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { fromUrl } from 'geotiff';
import { BENCHMARK, RAW, bboxAround, download, record, rel, sha256 } from './lib.mjs';

const UTM32N = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const YEAR = '2023_06_30';
const BUCKET = 'https://storage.googleapis.com/open-buildings-temporal-data';
const b = bboxAround(BENCHMARK.centre, BENCHMARK.halfSize);
const corners = [[b.west, b.south], [b.east, b.south], [b.east, b.north], [b.west, b.north]].map((c) => proj4('WGS84', UTM32N, c));
const minE = Math.min(...corners.map((c) => c[0])), maxE = Math.max(...corners.map((c) => c[0]));
const minN = Math.min(...corners.map((c) => c[1])), maxN = Math.max(...corners.map((c) => c[1]));

// Find a 2023 tile (UTM 32N manifests) that contains the whole window.
let tile = null;
for (const cell of ['11', '13']) {
  const mUrl = `${BUCKET}/v1/manifests/${cell}_EPSG_32632_${YEAR}.json`;
  const mFile = path.join(RAW, `ob-manifest-${cell}-${YEAR}.json`);
  if (!fs.existsSync(mFile)) fs.writeFileSync(mFile, await download(mUrl, { timeoutMs: 300_000 }));
  const m = JSON.parse(fs.readFileSync(mFile, 'utf8'));
  for (const ts of m.tilesets)
    for (const s of ts.sources) {
      const a = s.affineTransform, d = s.dimensions;
      const x0 = a.translateX, x1 = x0 + a.scaleX * d.width, y1 = a.translateY, y0 = y1 + a.scaleY * d.height;
      if (x0 <= minE && maxE <= x1 && y0 <= minN && maxN <= y1 && !tile) tile = { url: `${BUCKET}/${m.uriPrefix.replace('gs://open-buildings-temporal-data/', '')}${s.uris[0]}`, a, d, manifest: mUrl };
    }
}
if (!tile) throw new Error('no single 2023 tile contains the benchmark window');
console.log('tile:', tile.url);

const tiff = await fromUrl(tile.url);
const image = await tiff.getImage();
const bands = image.getSamplesPerPixel();
const meta = image.getGDALMetadata ? await image.getGDALMetadata() : null;
const desc = [];
for (let i = 0; i < bands; i++) desc.push(image.getGDALMetadata ? await image.getGDALMetadata(i) : null);
console.log('bands:', bands, JSON.stringify(meta), JSON.stringify(desc));
const res = 0.5;
const col0 = Math.floor((minE - tile.a.translateX) / res), col1 = Math.ceil((maxE - tile.a.translateX) / res);
const row0 = Math.floor((tile.a.translateY - maxN) / res), row1 = Math.ceil((tile.a.translateY - minN) / res);
const rasters = await image.readRasters({ window: [col0, row0, col1, row1] });
const W = col1 - col0, H = row1 - row0;
console.log(`window ${W}x${H} px at ${res} m`);

// Bands are identified by the file's own descriptions (the order differs from the catalog page).
const byDesc = (name) => desc.findIndex((d) => d?.DESCRIPTION === name);
const bandIndex = { presence: byDesc('building_presence'), height: byDesc('building_height'), count: byDesc('building_fractional_count') };
if (bandIndex.presence < 0 || bandIndex.height < 0) throw new Error('band descriptions not found: ' + JSON.stringify(desc));
const presence = rasters[bandIndex.presence], heightR = rasters[bandIndex.height];
const stats = (arr) => { let mn = Infinity, mx = -Infinity; for (const v of arr) { if (v < mn) mn = v; if (v > mx) mx = v; } return [mn, mx]; };
console.log('presence range', stats(presence), 'height range', stats(heightR));

const header = { tile: tile.url, crs: 'EPSG:32632', res, originE: tile.a.translateX + col0 * res, originN: tile.a.translateY - row0 * res, width: W, height: H, bands: ['building_presence', 'building_height'] };
const bin = Buffer.concat([Buffer.from(Float32Array.from(presence).buffer), Buffer.from(Float32Array.from(heightR).buffer)]);
fs.writeFileSync(path.join(RAW, 'heights-window.bin'), bin);
fs.writeFileSync(path.join(RAW, 'heights-window.json'), JSON.stringify(header, null, 2));

// Per-footprint estimates for OSM buildings in the window.
const osm = JSON.parse(fs.readFileSync(path.join(RAW, 'osm-benchmark.json'), 'utf8')).elements;
const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const results = [];
for (const w of osm.filter((e) => e.type === 'way' && e.tags?.building)) {
  const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean);
  if (pts.length < 4) continue;
  const poly = pts.map((p) => proj4('WGS84', UTM32N, [p.lon, p.lat]));
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - header.originE) / res)), c1 = Math.min(W - 1, Math.ceil((Math.max(...xs) - header.originE) / res));
  const r0 = Math.max(0, Math.floor((header.originN - Math.max(...ys)) / res)), r1 = Math.min(H - 1, Math.ceil((header.originN - Math.min(...ys)) / res));
  let inside = 0;
  const hs = [];
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const x = header.originE + (c + 0.5) * res, y = header.originN - (r + 0.5) * res;
      if (!inPoly(x, y, poly)) continue;
      inside++;
      const i = r * W + c;
      if (presence[i] >= 0.5 && heightR[i] > 0) hs.push(heightR[i]);
    }
  hs.sort((a, b) => a - b);
  const coverage = inside ? hs.length / inside : 0;
  const ok = inside >= 16 && coverage >= 0.3; // ≥ 4 m² of footprint and ≥ 30% detected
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
console.log(`footprints ${results.length}; with height estimate ${withH.length}; unknown ${results.length - withH.length}`);
if (withH.length) {
  const hs = withH.map((r) => r.heightMedian).sort((a, b) => a - b);
  console.log(`estimated heights: min ${hs[0]} m, median ${hs[Math.floor(hs.length / 2)]} m, max ${hs[hs.length - 1]} m`);
}
const outFile = path.join(RAW, 'building-heights.json');
const outBuf = Buffer.from(JSON.stringify({ method: 'median building_height where building_presence ≥ 0.5 inside the OSM footprint; null if < 16 px or < 30% detected', year: 2023, results }, null, 2));
fs.writeFileSync(outFile, outBuf);
record({
  id: 'google-open-buildings-temporal-2023',
  name: 'Google Open Buildings 2.5D Temporal v1 (2023): building presence and height',
  source: tile.url,
  manifest: tile.manifest,
  licence: 'CC BY 4.0 or ODbL 1.0 at the user\'s choice; used under ODbL 1.0',
  attribution: 'Google Open Buildings 2.5D Temporal (Sirko et al., 2023). Contains modified Copernicus Sentinel-2 data.',
  retrieved: new Date().toISOString(),
  file: rel(outFile),
  sha256: sha256(outBuf),
  window: { crs: 'EPSG:32632', minE, minN, maxE, maxN, resolution: '0.5 m pixels, ~4 m effective' },
  confidence: 'approximate: model-derived heights from 10 m Sentinel-2 imagery; unreliable for small buildings; not verified on site',
});
