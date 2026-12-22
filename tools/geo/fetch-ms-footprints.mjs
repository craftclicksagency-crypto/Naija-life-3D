/**
 * Independent alignment evidence: Microsoft Global ML Building Footprints for the benchmark
 * window (machine-extracted from high-resolution Bing imagery). Streams the zoom-9 quadkey
 * file and keeps only footprints inside the window; nothing else is stored.
 *
 * Note: about a third of the OSM footprints in Wuse II were imported from an earlier
 * Microsoft release (source=microsoft/BuildingFootprints), so alignment against this dataset
 * is only independent for the OSM footprints that were traced by hand.
 *
 * Usage: node tools/geo/fetch-ms-footprints.mjs (MS_FOOTPRINTS_GZ=<saved copy of the file> to read it from disk)
 * Output: data/geo/raw/ms-footprints.json (+ manifest). Licence: ODbL 1.0.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import readline from 'node:readline';
import { BENCHMARK, RAW, bboxAround, record, rel, sha256 } from './lib.mjs';

const URL_ = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/2026-02-03/global-buildings.geojsonl/RegionName=Nigeria/quadkey=122221032/part-00132-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz';
const b = bboxAround(BENCHMARK.centre, BENCHMARK.halfSize + 50);
// MS_FOOTPRINTS_GZ: a saved copy of the same file (one download for several sections; the file is 61 MB)
const local = process.env.MS_FOOTPRINTS_GZ;
let body;
if (local) body = fs.createReadStream(local);
else { const r = await fetch(URL_, { signal: AbortSignal.timeout(900_000) }); if (!r.ok) throw new Error(`${r.status} ${URL_}`); body = Readable.fromWeb(r.body); }
const lines = readline.createInterface({ input: body.pipe(zlib.createGunzip()), crlfDelay: Infinity });
const kept = [];
let total = 0;
for await (const line of lines) {
  if (!line.trim()) continue;
  total++;
  const f = JSON.parse(line);
  const ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cy = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  if (cx >= b.west && cx <= b.east && cy >= b.south && cy <= b.north) kept.push({ ring, height: f.properties?.height ?? null, confidence: f.properties?.confidence ?? null });
}
const out = Buffer.from(JSON.stringify({ source: URL_, releaseFolder: '2026-02-03', bbox: b, footprints: kept }));
const file = path.join(RAW, 'ms-footprints.json');
fs.writeFileSync(file, out);
console.log(`scanned ${total} footprints in the quadkey; kept ${kept.length} in the window → ${rel(file)}`);
record({
  id: 'microsoft-global-ml-footprints',
  name: 'Microsoft Global ML Building Footprints (Nigeria, quadkey 122221032, release 2026-02-03)',
  source: URL_,
  licence: 'ODbL 1.0',
  attribution: 'Microsoft Global ML Building Footprints, © Microsoft, ODbL 1.0',
  retrieved: new Date().toISOString(),
  file: rel(file),
  sha256: sha256(out),
  confidence: 'evidence only (not used for geometry): machine-extracted from high-resolution Bing imagery; positional accuracy not published; partly the origin of OSM imports',
});
