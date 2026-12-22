/**
 * Abuja build plan stage A1 (owner, 22 Dec 2026: "when I choose to go to a place it will take me, even if the building
 * isn't added"): the raw data for tap-to-go anywhere in the Federal Capital Territory.
 *
 *  1. The FCT boundary (OpenStreetMap administrative relation, admin_level 4), through the Overpass API.
 *  2. Every road in it (motorway to residential, service, living street, pedestrian; no tracks or footpaths yet),
 *     through the Overpass API in pieces of 0.25 degrees, with geometry.
 *  3. Terrain: Copernicus DEM GLO-30, read straight from the public cloud-optimised GeoTIFFs with range requests,
 *     only the FCT's box.
 *
 * Usage: node tools/geo/fetch-fct.mjs   (light, one-off use within the Overpass usage policy; resumes: pieces already on
 *        disk are not downloaded again)
 * Output: data/geo/raw/fct/ (boundary.json, roads-<i>_<j>.json, dem.bin + dem.json) and manifest entries.
 * Licences: OSM ODbL 1.0 (© OpenStreetMap contributors); Copernicus DEM GLO-30 licence (notice as in fetch-dem.mjs).
 * Packed for the game by tools/geo/build-fct.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fromUrl } from 'geotiff';
import { ROOT, download, record, rel, sha256 } from './lib.mjs';

const OUT = path.join(ROOT, 'data/geo/raw/fct');
fs.mkdirSync(OUT, { recursive: true });
const OVERPASS = 'https://overpass-api.de/api/interpreter';
// public Overpass instances serving the same OSM data, tried in turn when one is busy
const MIRRORS = [OVERPASS, 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function overpass(q) {
  let last;
  for (let round = 0; round < 8; round++) for (const m of MIRRORS) {
    try {
      const buf = await download(`${m}?data=${encodeURIComponent(q)}`, { timeoutMs: 300_000, tries: 1 });
      // a busy instance can answer 200 with an error page, or JSON with a "remark" saying the query was cut short
      const j = JSON.parse(buf.toString());
      if (!Array.isArray(j.elements)) throw new Error('no elements');
      if (j.remark && /error|timeout|out of memory/i.test(j.remark)) throw new Error(`remark: ${j.remark}`);
      return buf;
    }
    catch (e) { last = e; console.warn(`  ${m}: ${e.message.slice(0, 60)}`); await new Promise((r) => setTimeout(r, 4000 + 4000 * round)); }
  }
  throw last;
}
const retrieved = new Date().toISOString();

// ---------------------------------------------------------------- 1. boundary
const bFile = path.join(OUT, 'boundary.json');
if (!fs.existsSync(bFile)) {
  const q = '[out:json][timeout:180];rel["boundary"="administrative"]["admin_level"="4"]["name"~"Federal Capital Territory"];out geom;';
  fs.writeFileSync(bFile, await overpass(q));
}
const bJson = JSON.parse(fs.readFileSync(bFile, 'utf8'));
const relEl = bJson.elements.find((e) => e.type === 'relation');
if (!relEl) throw new Error('FCT boundary relation not found');
const outer = relEl.members.filter((m) => m.type === 'way' && m.role === 'outer' && m.geometry);
let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
for (const m of outer) for (const g of m.geometry) { south = Math.min(south, g.lat); north = Math.max(north, g.lat); west = Math.min(west, g.lon); east = Math.max(east, g.lon); }
console.log(`FCT boundary: relation ${relEl.id} "${relEl.tags?.name}", ${outer.length} outer ways, box ${south.toFixed(3)},${west.toFixed(3)} – ${north.toFixed(3)},${east.toFixed(3)}`);
record({
  id: 'osm-fct-boundary', name: `OpenStreetMap: Federal Capital Territory boundary (relation ${relEl.id})`, source: OVERPASS, licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors', retrieved, file: rel(bFile), sha256: sha256(fs.readFileSync(bFile)), osmId: relEl.id,
  confidence: 'medium: administrative boundary as mapped in OSM',
});

// ---------------------------------------------------------------- 2. roads, in pieces
const STEP = 0.25;
const HW = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian)(_link)?$';
let pieces = 0, ways = 0;
for (let lat = Math.floor(south / STEP) * STEP, i = 0; lat < north; lat += STEP, i++) {
  for (let lon = Math.floor(west / STEP) * STEP, j = 0; lon < east; lon += STEP, j++) {
    const f = path.join(OUT, `roads-${i}_${j}.json`);
    if (!fs.existsSync(f)) {
      const bb = [lat, lon, lat + STEP, lon + STEP].map((v) => v.toFixed(4)).join(',');
      const q = `[out:json][timeout:240];way["highway"~"${HW}"](${bb});out tags geom qt;`;
      process.stdout.write(`roads ${i}_${j} (${bb}) … `);
      fs.writeFileSync(f, await overpass(q));
      await new Promise((r) => setTimeout(r, 3000)); // be gentle with the public server
    }
    const n = JSON.parse(fs.readFileSync(f, 'utf8')).elements.length;
    console.log(`roads ${i}_${j}: ${n} ways`);
    pieces++; ways += n;
  }
}
record({
  id: 'osm-fct-roads', name: 'OpenStreetMap: roads of the Federal Capital Territory (Overpass, 0.25° pieces)', source: OVERPASS, licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors', retrieved, file: rel(OUT) + '/roads-*.json', pieces, ways, filter: HW,
  confidence: { roads: 'high (names, topology); medium (geometry)', widths: 'none in OSM for most roads: estimated by class' },
});

// ---------------------------------------------------------------- 3. terrain (Copernicus DEM GLO-30)
const demFile = path.join(OUT, 'dem.bin'), demMeta = path.join(OUT, 'dem.json');
if (!fs.existsSync(demFile)) {
  const PAD = 0.01, w0 = west - PAD, e0 = east + PAD, s0 = south - PAD, n0 = north + PAD;
  const ARC = 1 / 3600; // GLO-30 below 50° latitude: 1 arc-second pixels
  // the mosaic grid: pixel centres on whole arc-seconds + half, as in the source tiles
  const lon0 = Math.floor(w0 / ARC) * ARC + ARC / 2, lat0 = Math.ceil(n0 / ARC) * ARC - ARC / 2;
  const width = Math.ceil((e0 - lon0) / ARC) + 1, height = Math.ceil((lat0 - s0) / ARC) + 1;
  const grid = new Float32Array(width * height).fill(NaN);
  const tiles = [];
  for (let la = Math.floor(s0); la <= Math.floor(n0); la++) for (let lo = Math.floor(w0); lo <= Math.floor(e0); lo++) {
    const name = `Copernicus_DSM_COG_10_N${String(la).padStart(2, '0')}_00_E${String(lo).padStart(3, '0')}_00_DEM`;
    const url = `https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`;
    const tiff = await fromUrl(url);
    const image = await tiff.getImage();
    const [ox, oy] = image.getOrigin(), [rx, ry] = image.getResolution();
    const iw = image.getWidth(), ih = image.getHeight();
    const col0 = Math.max(0, Math.floor((w0 - ox) / rx)), col1 = Math.min(iw, Math.ceil((e0 - ox) / rx));
    const row0 = Math.max(0, Math.floor((n0 - oy) / ry)), row1 = Math.min(ih, Math.ceil((s0 - oy) / ry));
    if (col1 <= col0 || row1 <= row0) continue;
    process.stdout.write(`DEM ${name} window ${col1 - col0}×${row1 - row0} … `);
    const [data] = await image.readRasters({ window: [col0, row0, col1, row1] });
    let put = 0;
    for (let r = row0; r < row1; r++) for (let c = col0; c < col1; c++) {
      const lon = ox + (c + 0.5) * rx, lat = oy + (r + 0.5) * ry;
      const gx = Math.round((lon - lon0) / ARC), gy = Math.round((lat0 - lat) / ARC);
      if (gx < 0 || gy < 0 || gx >= width || gy >= height) continue;
      grid[gy * width + gx] = data[(r - row0) * (col1 - col0) + (c - col0)]; put++;
    }
    console.log(`${put} px`);
    tiles.push({ name, url });
  }
  fs.writeFileSync(demFile, Buffer.from(grid.buffer));
  fs.writeFileSync(demMeta, JSON.stringify({ dataset: 'Copernicus DEM GLO-30', verticalDatum: 'EGM2008 geoid (metres)', width, height, lon0, lat0, dLon: ARC, dLat: -ARC, format: 'Float32 little-endian, row 0 north', tiles }, null, 1));
  record({
    id: 'copernicus-dem-glo30-fct', name: 'Copernicus DEM GLO-30 (terrain, 30 m): Federal Capital Territory', source: tiles.map((t) => t.url), retrieved,
    licence: 'Copernicus DEM GLO-30 licence ("Full, Free & Open"); commercial-use wording to confirm in legal review',
    attribution: '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Modified data: "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"',
    file: rel(demFile), sha256: sha256(fs.readFileSync(demFile)), width, height,
    confidence: 'medium: 30 m surface model (includes buildings and trees); general terrain slope only',
  });
}
console.log('done →', rel(OUT));
