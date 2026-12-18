/**
 * H01 planning evidence: the drive between a point (world frame x,z; the starter-community junction) and Wuse II on the
 * real OpenStreetMap road network (the merged H01 download; drivable classes, access=no/private excluded, one-way
 * respected), in both directions, with the 600 m sections it passes through. ODbL 1.0, (c) OpenStreetMap contributors.
 *
 * Usage: node tools/geo/h01-route.mjs <x>,<z> [<targetX>,<targetZ>] [--game]
 * With a target: the route to the road node nearest to it, instead of the first node inside the Wuse II boundary.
 * --game: use only the OSM ways that the game already draws (base square and section tiles).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { wuse2Ring, inRing } from './wuse2-boundary.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';
const xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const ring = wuse2Ring();
const DRIVE = new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','unclassified','residential','living_street']);
let { els } = loadH01Osm();
if (process.argv.includes('--game')) {
  const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')), drawn = new Set(read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json').roads.map((r) => r.osmId));
  for (const t of read('apps/client/public/geo/tiles/index.json').tiles) for (const r of read('apps/client/public' + t.base + t.files.grey).roads) drawn.add(r.osmId);
  els = els.filter((e) => drawn.has(e.id));
}
const nodes = new Map(), adj = new Map();
const id = (g) => `${g.lat.toFixed(7)},${g.lon.toFixed(7)}`;
for (const e of els) { const t = e.tags ?? {}; if (!e.geometry || !DRIVE.has(t.highway) || t.access === 'no' || t.access === 'private') continue;
  const ow = t.oneway === 'yes' || t.highway === 'motorway' || t.junction === 'roundabout', rev = t.oneway === '-1';
  for (let i = 1; i < e.geometry.length; i++) { const a = id(e.geometry[i-1]), b = id(e.geometry[i]);
    for (const [k, g] of [[a, e.geometry[i-1]], [b, e.geometry[i]]]) if (!nodes.has(k)) { nodes.set(k, xy(g.lat, g.lon)); adj.set(k, []); }
    const d = Math.hypot(nodes.get(a)[0]-nodes.get(b)[0], nodes.get(a)[1]-nodes.get(b)[1]); const nm = t.name ?? `(${t.highway} ${e.id})`;
    if (!rev) adj.get(a).push({ to: b, d, nm }); if (!ow || rev) adj.get(b).push({ to: a, d, nm }); } }
const start = process.argv[2].split(',').map(Number);
let s = null, sd = Infinity; for (const [k, p] of nodes) { const d = Math.hypot(p[0]-start[0], p[1]-start[1]); if (d < sd) { sd = d; s = k; } }
const tgt = /^-?[\d.]+,-?[\d.]+$/.test(process.argv[3] ?? '') ? process.argv[3].split(',').map(Number) : null;
let goal = null; if (tgt) { let gd = Infinity; for (const [k, p] of nodes) { const d = Math.hypot(p[0]-tgt[0], p[1]-tgt[1]); if (d < gd) { gd = d; goal = k; } } }
const radj = new Map([...nodes.keys()].map((k) => [k, []])); for (const [a, es] of adj) for (const e of es) radj.get(e.to).push({ to: a, d: e.d, nm: e.nm });
function run(g) { const dist = new Map([[s, 0]]), prev = new Map(), done = new Set(); const open = new Set([s]);
  while (open.size) { let u, du = Infinity; for (const n of open) if (dist.get(n) < du) { du = dist.get(n); u = n; } open.delete(u); done.add(u);
    const p = nodes.get(u); if (goal ? u === goal : inRing(p[0], p[1], ring)) { const names = [], secs = new Set(); for (let n = u; prev.has(n); n = prev.get(n).from) { names.unshift(prev.get(n).nm); const q = nodes.get(n); secs.add(Math.floor((q[0] + 1948.988) / 600) + ',' + Math.floor((q[1] + 1605.137) / 600)); } return `${Math.round(du)} m via ${names.filter((x, i) => names[i-1] !== x).join(' → ')}  sections ${[...secs].join(" ")}`; }
    for (const e of g.get(u)) if (!done.has(e.to) && du + e.d < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, du + e.d); prev.set(e.to, { from: u, nm: e.nm }); open.add(e.to); } }
  return 'NO ROUTE'; }
console.log('snap', sd.toFixed(1), 'm'); console.log('out:', run(adj)); console.log('in (reversed list):', run(radj));
