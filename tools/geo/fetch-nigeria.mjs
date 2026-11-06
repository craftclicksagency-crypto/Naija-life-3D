/**
 * Downloads OpenStreetMap data for the national map through the Overpass API (one-off queries):
 *  - Nigeria's country boundary and its 36 states + the FCT (boundary=administrative, admin_level 2 / 4);
 *  - the FCT's area councils and districts (admin_level 6–8 inside the FCT);
 *  - cities and towns in Nigeria (place=city|town nodes), and suburbs/neighbourhoods/villages in the FCT.
 *
 * Usage: node tools/geo/fetch-nigeria.mjs
 * Output: data/geo/raw/osm-ng-*.json (+ data/geo/manifest.json entries)
 * Licence: ODbL 1.0, © OpenStreetMap contributors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RAW, download, record, rel, sha256 } from './lib.mjs';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const NG = 'area["ISO3166-1"="NG"][admin_level=2]->.ng;';
const FCT = 'rel["ISO3166-2"="NG-FC"][admin_level=4];map_to_area->.fct;';

const QUERIES = [
  { id: 'osm-ng-country', name: 'OpenStreetMap: Nigeria country boundary', q: 'rel["ISO3166-1"="NG"][admin_level=2][boundary=administrative];out geom;' },
  { id: 'osm-ng-states', name: 'OpenStreetMap: Nigeria states and FCT (admin_level 4)', q: `${NG}rel(area.ng)[boundary=administrative][admin_level=4];out geom;` },
  { id: 'osm-ng-fct-districts', name: 'OpenStreetMap: FCT area councils and districts (admin_level 6–8)', q: `${FCT}rel(area.fct)[boundary=administrative][admin_level~"^(6|7|8)$"];out geom;` },
  { id: 'osm-ng-places', name: 'OpenStreetMap: Nigeria cities and towns (place nodes)', q: `${NG}node(area.ng)[place~"^(city|town)$"][name];out;` },
  { id: 'osm-ng-fct-places', name: 'OpenStreetMap: FCT suburbs, neighbourhoods and villages (place nodes)', q: `${FCT}node(area.fct)[place~"^(suburb|neighbourhood|quarter|village)$"][name];out;` },
];

const only = process.argv.slice(2);
for (const { id, name, q } of QUERIES) {
  if (only.length && !only.includes(id)) continue;
  const query = `[out:json][timeout:600];${q}`;
  const url = `${ENDPOINT}?data=${encodeURIComponent(query)}`;
  const t0 = Date.now();
  const buf = await download(url, { timeoutMs: 900_000, tries: 3 });
  const file = path.join(RAW, `${id}.json`);
  fs.writeFileSync(file, buf);
  const els = JSON.parse(buf.toString()).elements;
  console.log(`${id}: ${els.length} elements, ${(buf.length / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s → ${rel(file)}`);
  record({
    id, name, source: `${ENDPOINT} (Overpass QL: ${query})`, licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors',
    retrieved: new Date().toISOString(), file: rel(file), sha256: sha256(buf),
    counts: { nodes: els.filter((e) => e.type === 'node').length, ways: els.filter((e) => e.type === 'way').length, relations: els.filter((e) => e.type === 'relation').length },
  });
  await new Promise((r) => setTimeout(r, 5000)); // be gentle with the public endpoint
}
