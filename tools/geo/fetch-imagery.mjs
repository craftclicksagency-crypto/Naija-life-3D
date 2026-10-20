/**
 * Independent alignment check imagery: a cloud-free Sentinel-2 L2A true-colour window (10 m)
 * for the benchmark, found through the public Earth Search STAC API and read with HTTP range
 * requests from the public cloud-optimised GeoTIFF.
 *
 * Usage: node tools/geo/fetch-imagery.mjs
 * Output: data/geo/raw/s2-benchmark.png + .json (UTM 32N georeference) + manifest entry.
 * Licence: Copernicus Sentinel data terms (free, full and open; attribution required).
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import sharp from 'sharp';
import { fromUrl } from 'geotiff';
import { BENCHMARK, RAW, bboxAround, record, rel, sha256 } from './lib.mjs';

const UTM32N = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const b = bboxAround(BENCHMARK.centre, BENCHMARK.halfSize);
const search = {
  collections: ['sentinel-2-l2a'],
  bbox: [b.west, b.south, b.east, b.north],
  datetime: '2024-11-01T00:00:00Z/2026-03-31T23:59:59Z', // dry seasons: low cloud
  query: { 'eo:cloud_cover': { lt: 3 } },
  sortby: [{ field: 'properties.eo:cloud_cover', direction: 'asc' }],
  limit: 5,
};
const r = await fetch('https://earth-search.aws.element84.com/v1/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(search), signal: AbortSignal.timeout(120_000) });
const items = (await r.json()).features ?? [];
if (!items.length) throw new Error('no Sentinel-2 scene found');
const item = items.find((i) => i.properties['proj:epsg'] === 32632 || i.properties['proj:code'] === 'EPSG:32632') ?? items[0];
console.log('scene', item.id, item.properties.datetime, 'cloud', item.properties['eo:cloud_cover']);
const href = item.assets.visual.href;

const tiff = await fromUrl(href);
const image = await tiff.getImage();
const [ox, oy] = image.getOrigin();
const [rx, ry] = image.getResolution();
const corners = [[b.west, b.south], [b.east, b.north], [b.west, b.north], [b.east, b.south]].map((c) => proj4('WGS84', UTM32N, c));
const minE = Math.min(...corners.map((c) => c[0])), maxE = Math.max(...corners.map((c) => c[0]));
const minN = Math.min(...corners.map((c) => c[1])), maxN = Math.max(...corners.map((c) => c[1]));
const col0 = Math.floor((minE - ox) / rx), col1 = Math.ceil((maxE - ox) / rx);
const row0 = Math.floor((maxN - oy) / ry), row1 = Math.ceil((minN - oy) / ry);
const rgb = await image.readRasters({ window: [col0, row0, col1, row1], interleave: true });
const W = col1 - col0, H = row1 - row0;
const png = await sharp(Buffer.from(rgb), { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
const file = path.join(RAW, 's2-benchmark.png');
fs.writeFileSync(file, png);
const geo = { scene: item.id, datetime: item.properties.datetime, cloudCover: item.properties['eo:cloud_cover'], crs: 'EPSG:32632', originE: ox + col0 * rx, originN: oy + row0 * ry, res: rx, width: W, height: H };
fs.writeFileSync(path.join(RAW, 's2-benchmark.json'), JSON.stringify(geo, null, 2));
console.log(`image ${W}x${H} px at ${rx} m → ${rel(file)}`);
record({
  id: 'sentinel-2-l2a-benchmark',
  name: `Sentinel-2 L2A true colour (${item.id})`,
  source: href,
  catalogue: 'https://earth-search.aws.element84.com/v1 (Element 84 Earth Search STAC)',
  licence: 'Copernicus Sentinel data terms: free, full and open access',
  attribution: `Contains modified Copernicus Sentinel data ${item.properties.datetime.slice(0, 4)}`,
  retrieved: new Date().toISOString(),
  file: rel(file),
  sha256: sha256(png),
  georeference: geo,
  confidence: 'high for positions of major roads and open spaces at 10 m; cannot resolve lane markings, kerbs or small buildings',
});
