/**
 * H01 planning evidence: the OpenStreetMap elements and extent shared by the H01 scripts. The Wuse II download
 * (data/geo/raw/osm-wuse2-full.json) plus, when present, the strip south of it from h01-fetch-context.mjs
 * (data/geo/raw/h01-osm-south.json), merged by element type and id. ODbL 1.0, © OpenStreetMap contributors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';

const RAW = path.join(ROOT, 'data/geo/raw');
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));

export function loadH01Osm() {
  const meta = read('osm-wuse2-full.meta.json');
  let [south, west, north, east] = meta.bbox.split(',').map(Number);
  const byKey = new Map(read('osm-wuse2-full.json').elements.map((e) => [`${e.type}/${e.id}`, e]));
  const sources = [{ file: 'data/geo/raw/osm-wuse2-full.json', bbox: meta.bbox, retrieved: meta.retrieved }];
  if (fs.existsSync(path.join(RAW, 'h01-osm-south.json'))) {
    const m = read('h01-osm-south.meta.json');
    for (const e of read('h01-osm-south.json').elements) if (!byKey.has(`${e.type}/${e.id}`)) byKey.set(`${e.type}/${e.id}`, e);
    south = Math.min(south, Number(m.bbox.split(',')[0]));
    sources.push({ file: 'data/geo/raw/h01-osm-south.json', bbox: m.bbox, retrieved: m.retrieved });
  }
  return { els: [...byKey.values()], bbox: { south, west, north, east }, sources };
}
