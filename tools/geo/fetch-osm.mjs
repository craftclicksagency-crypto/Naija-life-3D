/**
 * Downloads OpenStreetMap data for the benchmark window and the Wuse II boundary relation
 * through the OSM API (light, one-off use within the API usage policy).
 *
 * Usage: node tools/geo/fetch-osm.mjs
 * Output: data/geo/raw/osm-benchmark.json, data/geo/raw/osm-wuse2-boundary.json (+ manifest)
 * Licence: ODbL 1.0, © OpenStreetMap contributors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BENCHMARK, RAW, TILE, bboxAround, download, record, rel, sha256 } from './lib.mjs';

const b = bboxAround(BENCHMARK.centre, BENCHMARK.halfSize);
const retrieved = new Date().toISOString();

const mapUrl = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${[b.west, b.south, b.east, b.north].map((v) => v.toFixed(6)).join(',')}`;
const map = await download(mapUrl);
const mapFile = path.join(RAW, 'osm-benchmark.json');
fs.writeFileSync(mapFile, map);
const elements = JSON.parse(map.toString()).elements;
console.log(`OSM benchmark window: ${elements.length} elements → ${rel(mapFile)}`);
record({
  id: 'osm-benchmark',
  name: 'OpenStreetMap: benchmark window (roads, buildings, POIs)',
  source: mapUrl,
  licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors',
  retrieved,
  file: rel(mapFile),
  sha256: sha256(map),
  bbox: b,
  counts: { nodes: elements.filter((e) => e.type === 'node').length, ways: elements.filter((e) => e.type === 'way').length, relations: elements.filter((e) => e.type === 'relation').length },
  confidence: { roads: 'high (names, topology); medium (geometry, pending imagery check)', buildings: 'medium (footprints); heights mostly absent' },
});

// the Wuse II boundary relation belongs to the benchmark only (tiles use the FCT district boundaries)
if (TILE) process.exit(0);
const relUrl = 'https://api.openstreetmap.org/api/0.6/relation/12200353/full.json';
const relBuf = await download(relUrl);
const relFile = path.join(RAW, 'osm-wuse2-boundary.json');
fs.writeFileSync(relFile, relBuf);
const relEl = JSON.parse(relBuf.toString()).elements.find((e) => e.type === 'relation');
console.log(`Wuse II boundary: relation ${relEl.id} v${relEl.version} (${relEl.timestamp}) → ${rel(relFile)}`);
record({
  id: 'osm-wuse2-boundary',
  name: 'OpenStreetMap: Wuse II boundary (relation 12200353)',
  source: relUrl,
  licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors',
  retrieved,
  file: rel(relFile),
  sha256: sha256(relBuf),
  osmVersion: relEl.version,
  osmLastEdited: relEl.timestamp,
  confidence: 'medium: tagged "Admin level arbitrary", source a third-party website; provisional pending AGIS confirmation',
});
