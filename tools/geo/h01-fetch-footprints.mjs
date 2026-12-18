/**
 * H01 evidence: Microsoft Global ML Building Footprints (2026-02-03 release; machine-extracted from Bing imagery,
 * ODbL 1.0) for the whole OSM download around Wuse II, to check the starter-community candidates for buildings that
 * OpenStreetMap does not have. Same source file as fetch-ms-footprints.mjs (quadkey 122221032), wider window.
 * Planning evidence only; nothing in the game reads it.
 *
 * Usage: node tools/geo/h01-fetch-footprints.mjs
 * Output: data/geo/raw/ms-footprints-h01.json (provenance inside the file; the shared manifest.json is left alone)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import readline from 'node:readline';
import { ROOT, rel } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';

const URL_ = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/2026-02-03/global-buildings.geojsonl/RegionName=Nigeria/quadkey=122221032/part-00132-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz';
const { south, west, north, east } = loadH01Osm().bbox; // the Wuse II download plus the h01 south strip, if fetched
const r = await fetch(URL_, { signal: AbortSignal.timeout(1_800_000) });
if (!r.ok) throw new Error(`${r.status} ${URL_}`);
const lines = readline.createInterface({ input: Readable.fromWeb(r.body).pipe(zlib.createGunzip()), crlfDelay: Infinity });
const kept = [];
let total = 0;
for await (const line of lines) {
  if (!line.trim()) continue;
  total++;
  const f = JSON.parse(line);
  const ring = f.geometry?.coordinates?.[0];
  if (!ring) continue;
  const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length, lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  if (lat < south || lat > north || lon < west || lon > east) continue;
  kept.push({ ring, height: f.properties?.height ?? null, confidence: f.properties?.confidence ?? null });
}
const out = path.join(ROOT, 'data/geo/raw/ms-footprints-h01.json');
const body = JSON.stringify({ source: URL_, licence: 'ODbL 1.0', attribution: 'Microsoft Global ML Building Footprints', bbox: { south, west, north, east }, scanned: total, footprints: kept });
fs.writeFileSync(out, body);
console.log(`scanned ${total}, kept ${kept.length} → ${rel(out)}`);
