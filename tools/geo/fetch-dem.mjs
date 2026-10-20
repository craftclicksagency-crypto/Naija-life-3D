/**
 * Terrain for the benchmark window from the Copernicus DEM GLO-30 (30 m grid), read directly
 * from the public cloud-optimised GeoTIFF with HTTP range requests (only the window is fetched).
 *
 * Usage: node tools/geo/fetch-dem.mjs
 * Output: data/geo/raw/dem-benchmark.json (elevation grid, metres, EGM2008) + manifest entry.
 * Licence: Copernicus DEM GLO-30 licence (free and open; required notice recorded below).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fromUrl } from 'geotiff';
import { BENCHMARK, RAW, bboxAround, record, rel, sha256 } from './lib.mjs';

const TILE = 'Copernicus_DSM_COG_10_N09_00_E007_00_DEM';
const url = `https://copernicus-dem-30m.s3.amazonaws.com/${TILE}/${TILE}.tif`;
const b = bboxAround(BENCHMARK.centre, BENCHMARK.halfSize + 150);

const tiff = await fromUrl(url);
const image = await tiff.getImage();
const [ox, oy] = image.getOrigin();
const [rx, ry] = image.getResolution(); // degrees per pixel (ry negative)
const col0 = Math.floor((b.west - ox) / rx), col1 = Math.ceil((b.east - ox) / rx);
const row0 = Math.floor((b.north - oy) / ry), row1 = Math.ceil((b.south - oy) / ry);
const [data] = await image.readRasters({ window: [col0, row0, col1, row1] });
const width = col1 - col0, height = row1 - row0;
// Pixel centres (the DEM is pixel-is-point at whole arc-seconds; centres are fine at 30 m).
const out = {
  dataset: 'Copernicus DEM GLO-30',
  tile: TILE,
  verticalDatum: 'EGM2008 geoid (metres)',
  width,
  height,
  lon0: ox + (col0 + 0.5) * rx,
  lat0: oy + (row0 + 0.5) * ry,
  dLon: rx,
  dLat: ry,
  elevations: Array.from(data, (v) => Math.round(v * 100) / 100),
};
const file = path.join(RAW, 'dem-benchmark.json');
const buf = Buffer.from(JSON.stringify(out));
fs.writeFileSync(file, buf);
const el = out.elevations;
console.log(`DEM window ${width}x${height} px, elevation ${Math.min(...el)}–${Math.max(...el)} m → ${rel(file)}`);
record({
  id: 'copernicus-dem-glo30',
  name: 'Copernicus DEM GLO-30 (terrain, 30 m)',
  source: url,
  licence: 'Copernicus DEM GLO-30 licence ("Full, Free & Open"); commercial-use wording to confirm in legal review',
  attribution: '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Modified data: "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"',
  retrieved: new Date().toISOString(),
  file: rel(file),
  sha256: sha256(buf),
  window: { col0, row0, width, height },
  confidence: 'medium: 30 m surface model (includes buildings and trees at this resolution); suitable for general terrain slope only',
});
