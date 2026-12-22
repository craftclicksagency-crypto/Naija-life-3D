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

// The 2023 tiles (UTM 32N manifests) that cover the window: one usually; a section on the edge between two takes both,
// joined pixel for pixel (the tiles share the 0.5 m grid).
const res = 0.5;
const found = [];
for (const cell of ['11', '13']) {
  const mUrl = `${BUCKET}/v1/manifests/${cell}_EPSG_32632_${YEAR}.json`;
  const mFile = path.join(RAW, `ob-manifest-${cell}-${YEAR}.json`);
  if (!fs.existsSync(mFile)) fs.writeFileSync(mFile, await download(mUrl, { timeoutMs: 300_000 }));
  const m = JSON.parse(fs.readFileSync(mFile, 'utf8'));
  for (const ts of m.tilesets)
    for (const src of ts.sources) {
      const a = src.affineTransform, d = src.dimensions;
      const x0 = a.translateX, x1 = x0 + a.scaleX * d.width, y1 = a.translateY, y0 = y1 + a.scaleY * d.height;
      const url = `${BUCKET}/${m.uriPrefix.replace('gs://open-buildings-temporal-data/', '')}${src.uris[0]}`;
      if (x0 < maxE && minE < x1 && y0 < maxN && minN < y1 && !found.some((t) => t.url === url)) found.push({ url, a, d, manifest: mUrl, whole: x0 <= minE && maxE <= x1 && y0 <= minN && maxN <= y1 });
    }
}
const tiles = found.some((t) => t.whole) ? [found.find((t) => t.whole)] : found;
if (!tiles.length) throw new Error('no 2023 tile covers the benchmark window');
const tile = tiles[0];
console.log('tiles:', tiles.map((t) => t.url).join(' + '));
const col0 = Math.floor((minE - tile.a.translateX) / res), col1 = Math.ceil((maxE - tile.a.translateX) / res);
const row0 = Math.floor((tile.a.translateY - maxN) / res), row1 = Math.ceil((tile.a.translateY - minN) / res);
const W = col1 - col0, H = row1 - row0;
const gE = tile.a.translateX + col0 * res, gN = tile.a.translateY - row0 * res; // the window's top-left corner
let desc = null, meta = null, bands = 0;
const rasters = [];
for (const t of tiles) {
  if (Math.abs(((t.a.translateX - gE) / res) % 1) > 1e-6 || Math.abs(((gN - t.a.translateY) / res) % 1) > 1e-6) throw new Error('tiles not on one grid');
  const tiff = await fromUrl(t.url);
  const image = await tiff.getImage();
  if (!desc) { bands = image.getSamplesPerPixel(); meta = image.getGDALMetadata ? await image.getGDALMetadata() : null; desc = []; for (let i = 0; i < bands; i++) desc.push(image.getGDALMetadata ? await image.getGDALMetadata(i) : null); console.log('bands:', bands, JSON.stringify(meta), JSON.stringify(desc)); for (let i = 0; i < bands; i++) rasters.push(new Float32Array(W * H)); }
  // this tile's part of the window, in its own pixels and in the window's
  const ox = Math.round((t.a.translateX - gE) / res), oy = Math.round((gN - t.a.translateY) / res);
  const c0 = Math.max(0, -ox), r0 = Math.max(0, -oy), c1 = Math.min(t.d.width, W - ox), r1 = Math.min(t.d.height, H - oy);
  if (c1 <= c0 || r1 <= r0) continue;
  const part = await image.readRasters({ window: [c0, r0, c1, r1] });
  for (let i = 0; i < bands; i++) for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) rasters[i][(r + oy) * W + (c + ox)] = part[i][(r - r0) * (c1 - c0) + (c - c0)];
}
console.log(`window ${W}x${H} px at ${res} m`);

// Bands are identified by the file's own descriptions (the order differs from the catalog page).
const byDesc = (name) => desc.findIndex((d) => d?.DESCRIPTION === name);
const bandIndex = { presence: byDesc('building_presence'), height: byDesc('building_height'), count: byDesc('building_fractional_count') };
if (bandIndex.presence < 0 || bandIndex.height < 0) throw new Error('band descriptions not found: ' + JSON.stringify(desc));
const presence = rasters[bandIndex.presence], heightR = rasters[bandIndex.height];
const stats = (arr) => { let mn = Infinity, mx = -Infinity; for (const v of arr) { if (v < mn) mn = v; if (v > mx) mx = v; } return [mn, mx]; };
console.log('presence range', stats(presence), 'height range', stats(heightR));

const header = { tile: tiles.map((t) => t.url).join(' + '), crs: 'EPSG:32632', res, originE: gE, originN: gN, width: W, height: H, bands: ['building_presence', 'building_height'] };
const bin = Buffer.concat([Buffer.from(Float32Array.from(presence).buffer), Buffer.from(Float32Array.from(heightR).buffer)]);
fs.writeFileSync(path.join(RAW, 'heights-window.bin'), bin);
fs.writeFileSync(path.join(RAW, 'heights-window.json'), JSON.stringify(header, null, 2));

// Per-footprint estimates: tools/geo/estimate-heights.mjs (applies the GEO-2 raster shift).

record({
  id: 'google-open-buildings-temporal-2023',
  name: 'Google Open Buildings 2.5D Temporal v1 (2023): building presence and height',
  source: tiles.map((t) => t.url).join(' + '),
  manifest: [...new Set(tiles.map((t) => t.manifest))].join(' + '),
  licence: 'CC BY 4.0 or ODbL 1.0 at the user\'s choice; used under ODbL 1.0',
  attribution: 'Google Open Buildings 2.5D Temporal (Sirko et al., 2023). Contains modified Copernicus Sentinel-2 data.',
  retrieved: new Date().toISOString(),
  file: rel(path.join(RAW, 'heights-window.bin')),
  sha256: sha256(bin),
  window: { crs: 'EPSG:32632', minE, minN, maxE, maxN, resolution: '0.5 m pixels, ~4 m effective' },
  confidence: 'approximate: model-derived heights from 10 m Sentinel-2 imagery; unreliable for small buildings; not verified on site',
});
