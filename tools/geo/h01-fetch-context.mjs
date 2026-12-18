/**
 * H01 planning evidence: extends the site-search data south of the Wuse II download, where the two largest
 * candidate sites run past its edge, and fetches independent imagery for the whole search area.
 *
 *   1. OpenStreetMap (Overpass, the same query as data/geo/raw/osm-wuse2-full.json) for a strip from the old
 *      south edge down to SOUTH → data/geo/raw/h01-osm-south.json + .meta.json (ODbL 1.0).
 *   2. A cloud-free Sentinel-2 L2A true-colour window (10 m) over the full extended search area, found through the
 *      public Earth Search STAC API → data/geo/raw/h01-s2.png + .json (UTM 32N georeference).
 *      Contains modified Copernicus Sentinel data (free, full and open; attribution required).
 *
 * Does not write the shared data/geo/manifest.json (other sessions edit it); provenance sits beside each file.
 * Usage: node tools/geo/h01-fetch-context.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import sharp from 'sharp';
import { fromUrl } from 'geotiff';
import { ROOT, download, sha256 } from './lib.mjs';

export const H01_SOUTH = 9.0490; // ≈ 1.1 km below the old edge: covers candidates 2 and 14 with margin
const RAW = path.join(ROOT, 'data/geo/raw');
const meta = JSON.parse(fs.readFileSync(path.join(RAW, 'osm-wuse2-full.meta.json'), 'utf8'));
const [s0, w, n, e] = meta.bbox.split(',').map(Number);
const retrieved = new Date().toISOString();

// 1. OSM strip (overlaps the old edge by ~100 m so ways crossing it are complete on both sides)
const bb = [H01_SOUTH, w, s0 + 0.001, e].map((v) => v.toFixed(6)).join(',');
const query = meta.query.replaceAll(meta.bbox, bb);
const osmUrl = 'https://overpass-api.de/api/interpreter';
const buf = await download(`${osmUrl}?data=${encodeURIComponent(query)}`, { timeoutMs: 200_000 });
const j = JSON.parse(buf.toString());
fs.writeFileSync(path.join(RAW, 'h01-osm-south.json'), buf);
fs.writeFileSync(path.join(RAW, 'h01-osm-south.meta.json'), JSON.stringify({ source: osmUrl, retrieved, bbox: bb, query, sha256: sha256(buf), osm_base: j.osm3s?.timestamp_osm_base, licence: 'ODbL 1.0, © OpenStreetMap contributors' }, null, 1));
console.log(`OSM south strip ${bb}: ${j.elements.length} elements`);

// 2. Sentinel-2 over [H01_SOUTH, w, n, e]
const UTM32N = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const search = {
  collections: ['sentinel-2-l2a'], bbox: [w, H01_SOUTH, e, n],
  datetime: '2024-11-01T00:00:00Z/2026-12-01T00:00:00Z', query: { 'eo:cloud_cover': { lt: 3 } },
  sortby: [{ field: 'properties.datetime', direction: 'desc' }], limit: 20,
};
const r = await fetch('https://earth-search.aws.element84.com/v1/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(search), signal: AbortSignal.timeout(120_000) });
const items = ((await r.json()).features ?? []).filter((i) => (i.properties['proj:epsg'] ?? Number(String(i.properties['proj:code']).split(':')[1])) === 32632);
if (!items.length) throw new Error('no Sentinel-2 scene found');
const item = items[0]; // the most recent clear scene
const href = item.assets.visual.href;
const image = await (await fromUrl(href)).getImage();
const [ox, oy] = image.getOrigin(), [rx, ry] = image.getResolution();
const cs = [[w, H01_SOUTH], [e, n], [w, n], [e, H01_SOUTH]].map((c) => proj4('WGS84', UTM32N, c));
const minE = Math.min(...cs.map((c) => c[0])), maxE = Math.max(...cs.map((c) => c[0]));
const minN = Math.min(...cs.map((c) => c[1])), maxN = Math.max(...cs.map((c) => c[1]));
const col0 = Math.floor((minE - ox) / rx), col1 = Math.ceil((maxE - ox) / rx);
const row0 = Math.floor((maxN - oy) / ry), row1 = Math.ceil((minN - oy) / ry);
const rgb = await image.readRasters({ window: [col0, row0, col1, row1], interleave: true });
const W = col1 - col0, H = row1 - row0;
const png = await sharp(Buffer.from(rgb), { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
fs.writeFileSync(path.join(RAW, 'h01-s2.png'), png);
fs.writeFileSync(path.join(RAW, 'h01-s2.json'), JSON.stringify({
  scene: item.id, datetime: item.properties.datetime, cloudCover: item.properties['eo:cloud_cover'], source: href,
  catalogue: 'https://earth-search.aws.element84.com/v1', licence: 'Copernicus Sentinel data terms: free, full and open access',
  attribution: `Contains modified Copernicus Sentinel data ${item.properties.datetime.slice(0, 4)}`, retrieved, sha256: sha256(png),
  crs: 'EPSG:32632', originE: ox + col0 * rx, originN: oy + row0 * ry, res: rx, width: W, height: H,
}, null, 1));
console.log(`Sentinel-2 ${item.id} (${item.properties.datetime}, cloud ${item.properties['eo:cloud_cover']}%): ${W}x${H} px`);
