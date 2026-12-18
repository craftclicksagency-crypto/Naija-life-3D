/**
 * Street features mapped in OpenStreetMap (VERIFIED positions only): traffic signals, pedestrian
 * crossings, bus stops and traffic calming, for the Wuse II window and each built expansion tile, from
 * the same raw OSM downloads their data was built from. Nothing is added where OSM has nothing.
 *
 * Usage: node tools/geo/build-street-features.mjs
 * Output: apps/client/public/geo/features/<area>.json (world metres, NL-WUSE2-TM)
 *
 * A crossing is oriented across the road it lies on (the OSM way through its node) and spans that road's
 * estimated carriageway width (wuse2-roads.json / the tile's roads.json, ESTIMATES like every width).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel } from './lib.mjs';
import { TILES, tileCentre } from './tiles.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

const W = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [Math.round(g.e * 100) / 100, Math.round(-g.n * 100) / 100]; };
const BENCH = { centre: { lat: 9.0838, lon: 7.469 }, halfSize: 300 };
const areas = [
  { id: 'wuse-2', raw: 'data/geo/raw/osm-benchmark.json', roads: 'apps/client/src/world/wuse2/geo/wuse2-roads.json', centre: BENCH.centre },
  ...Object.values(TILES).map((t) => ({ id: t.id, raw: `data/geo/tiles/${t.id}/raw/osm-benchmark.json`, roads: `apps/client/public/geo/tiles/${t.id}/roads.json`, centre: tileCentre(BENCH, t), connector: !!t.connector })),
];
const KIND = (t) => (t.highway === 'traffic_signals' ? 'signals' : t.highway === 'crossing' || (t.crossing && t.highway !== 'traffic_signals') ? 'crossing' : t.highway === 'bus_stop' ? 'bus_stop' : t.traffic_calming ? 'calming' : null);
const outDir = path.join(ROOT, 'apps/client/public/geo/features');
fs.mkdirSync(outDir, { recursive: true });
for (const a of areas) {
  if (!fs.existsSync(path.join(ROOT, a.raw)) || !fs.existsSync(path.join(ROOT, a.roads))) { console.log(`${a.id}: no data (skipped)`); continue; }
  const osm = JSON.parse(fs.readFileSync(path.join(ROOT, a.raw), 'utf8')).elements;
  const widths = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, a.roads), 'utf8')).roads.map((r) => [r.osmId, r.widthM]));
  const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));
  const ways = osm.filter((e) => e.type === 'way' && e.tags?.highway);
  const c = geoToGrid(a.centre), half = BENCH.halfSize;
  const inside = ([x, z]) => Math.abs(x - c.e) <= half && Math.abs(-z - c.n) <= half;
  const features = [];
  for (const n of nodes.values()) {
    const kind = n.tags ? KIND(n.tags) : null;
    if (!kind) continue;
    const p = W(n.lat, n.lon);
    if (!inside(p)) continue;
    // the road through the node (not a footway): its direction there and estimated width
    let road = null;
    for (const w of ways) {
      const i = w.nodes.indexOf(n.id);
      if (i < 0 || /^(footway|path|cycleway|steps|pedestrian)$/.test(w.tags.highway)) continue;
      const a0 = nodes.get(w.nodes[Math.max(0, i - 1)]), a1 = nodes.get(w.nodes[Math.min(w.nodes.length - 1, i + 1)]);
      if (!a0 || !a1 || a0 === a1) continue;
      const q0 = W(a0.lat, a0.lon), q1 = W(a1.lat, a1.lon), L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
      road = { osmId: w.id, name: w.tags.name ?? null, dir: [+((q1[0] - q0[0]) / L).toFixed(4), +((q1[1] - q0[1]) / L).toFixed(4)], widthM: widths.get(w.id) ?? null };
      break;
    }
    // a connector square (Stage C.2) draws only its connection roads: no features on the mapped-only ones
    if (a.connector && !(road && widths.has(road.osmId))) continue;
    const tags = {};
    for (const k of ['crossing', 'crossing:markings', 'traffic_calming', 'name', 'shelter', 'traffic_signals', 'traffic_signals:direction']) if (n.tags[k]) tags[k] = n.tags[k];
    features.push({ kind, osmNode: n.id, world: p, road, tags });
  }
  const out = { area: a.id, source: `OpenStreetMap nodes in ${a.raw}`, licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', note: 'Positions VERIFIED (OSM). Signal timing and the approaches each signal controls are not in the data and are not modelled.', features };
  const file = path.join(outDir, `${a.id}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
  const counts = features.reduce((m, f) => ({ ...m, [f.kind]: (m[f.kind] ?? 0) + 1 }), {});
  console.log(`${a.id}: ${JSON.stringify(counts)} → ${rel(file)}`);
}
