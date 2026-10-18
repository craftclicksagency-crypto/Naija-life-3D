#!/usr/bin/env node
/**
 * Reads the discovery downloads (tools/geo/fetch-overpass.ps1 -Stage discovery) and reports,
 * from the data alone:
 *   1. what relation 12200353 is,
 *   2. whether Aminu Kano Crescent, Alexandria Crescent and Monrovia Street exist in OSM, and where,
 *   3. the real junctions on Aminu Kano Crescent (OSM nodes shared with other named roads), in order,
 *   4. a suggested 250-300 m benchmark window centre, computed from those junctions.
 * Nothing here is invented: a street or junction OSM does not contain is reported as missing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { haversine, makeProjection } from './projection.mjs';

const argv = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
const withSlash = (d) => (d.endsWith('/') || d.endsWith('\\') ? d : d + '/');
const RAW = argv('raw') ? withSlash(argv('raw')) : fileURLToPath(new URL('../../data/wuse2/raw/', import.meta.url));
const OUT = argv('out') ? withSlash(argv('out')) : fileURLToPath(new URL('../../data/wuse2/processed/', import.meta.url));
const read = (f) => (existsSync(RAW + f) ? JSON.parse(readFileSync(RAW + f, 'utf8').replace(/^\uFEFF/, '')) : null);
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

const rel = read('discovery-relation.json');
const streets = read('discovery-streets.json');
const akcFile = read('discovery-akc-junctions.json');
if (!rel && !streets && !akcFile) {
  console.error('No discovery files in data/wuse2/raw. Run: powershell -ExecutionPolicy Bypass -File tools\\geo\\fetch-overpass.ps1 -Stage discovery');
  process.exit(1);
}

say('# Wuse II discovery report');
say(`Generated ${new Date().toISOString()} from OpenStreetMap data (c) OpenStreetMap contributors, ODbL.`);
say();

// 1. Relation
say('## 1. Relation 12200353');
const r = rel?.elements?.find((e) => e.type === 'relation');
if (!r) say('NOT FOUND in the download. The relation id is unverified.');
else {
  say(`tags: ${JSON.stringify(r.tags ?? {})}`);
  if (r.bounds) say(`bounds: lat ${r.bounds.minlat}..${r.bounds.maxlat}, lon ${r.bounds.minlon}..${r.bounds.maxlon}`);
  const label = `${r.tags?.name ?? ''} ${r.tags?.['name:en'] ?? ''}`;
  say(/wuse/i.test(label) ? 'The name mentions Wuse: plausible match, still check admin_level / place below.' : 'The name does NOT mention Wuse: do not treat this as the Wuse II boundary.');
  say(`boundary=${r.tags?.boundary ?? '-'}  admin_level=${r.tags?.admin_level ?? '-'}  place=${r.tags?.place ?? '-'}`);
}
say();

// Merge every way by id
const ways = new Map();
for (const f of [streets, akcFile]) for (const e of f?.elements ?? []) if (e.type === 'way' && e.geometry && e.nodes) ways.set(e.id, e);
const norm = (s) => (s ?? '').trim().toLowerCase();
const wayLen = (w) => w.geometry.reduce((s, p, i) => (i ? s + haversine(w.geometry[i - 1].lat, w.geometry[i - 1].lon, p.lat, p.lon) : 0), 0);

// 2. Named streets
say('## 2. Named streets found in OSM');
const wanted = [['Aminu Kano Crescent', /aminu kano crescent/i], ['Alexandria Crescent', /alexandria crescent/i], ['Monrovia Street', /monrovia/i]];
for (const [label, re] of wanted) {
  const list = [...ways.values()].filter((w) => re.test(w.tags?.name ?? ''));
  if (!list.length) { say(`- ${label}: NOT FOUND in OSM (within the search box).`); continue; }
  const total = list.reduce((s, w) => s + wayLen(w), 0);
  const pts = list.flatMap((w) => w.geometry);
  const clat = pts.reduce((s, p) => s + p.lat, 0) / pts.length, clon = pts.reduce((s, p) => s + p.lon, 0) / pts.length;
  say(`- ${label}: ${list.length} way(s), ${total.toFixed(0)} m total, class ${[...new Set(list.map((w) => w.tags.highway))].join('/')}, centre ${clat.toFixed(6)}, ${clon.toFixed(6)}, widths/lanes: ${[...new Set(list.map((w) => `w=${w.tags.width ?? '-'} lanes=${w.tags.lanes ?? '-'}`))].join('; ')}`);
}
say();

// 3. Junctions on Aminu Kano Crescent
say('## 3. Junctions on Aminu Kano Crescent (shared OSM nodes with other named roads)');
const akc = [...ways.values()].filter((w) => /aminu kano crescent/i.test(w.tags?.name ?? ''));
const nodeNames = new Map(); // node id -> {lat, lon, names:Set}
for (const w of ways.values()) {
  w.nodes.forEach((id, i) => {
    const g = w.geometry[i];
    if (!g) return;
    if (!nodeNames.has(id)) nodeNames.set(id, { id, lat: g.lat, lon: g.lon, names: new Set() });
    nodeNames.get(id).names.add(w.tags?.name ?? `(unnamed ${w.tags?.highway ?? 'way'})`);
  });
}
let suggestion = null;
if (!akc.length) say('Aminu Kano Crescent was not found, so no junctions can be listed.');
else {
  const akcNodeIds = new Set(akc.flatMap((w) => w.nodes));
  const junctions = [...nodeNames.values()].filter((n) => akcNodeIds.has(n.id) && n.names.size > 1);
  const pts = akc.flatMap((w) => w.geometry);
  const o = { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lon: pts.reduce((s, p) => s + p.lon, 0) / pts.length };
  const proj = makeProjection(o);
  // Principal direction of the street = line through its two farthest-apart points.
  const local = pts.map((p) => proj.forward(p.lat, p.lon));
  let a = local[0], b = local[0], best = -1;
  for (const p of local) for (const q of local) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > best) { best = d; a = p; b = q; } }
  const ux = (b.x - a.x) / (best || 1), uy = (b.y - a.y) / (best || 1);
  const along = (p) => (p.x - a.x) * ux + (p.y - a.y) * uy;
  const rows = junctions
    .map((j) => ({ ...j, ...proj.forward(j.lat, j.lon) }))
    .map((j) => ({ ...j, s: along(j), others: [...j.names].filter((n) => norm(n) !== 'aminu kano crescent') }))
    .filter((j) => j.others.length)
    .sort((p, q) => p.s - q.s);
  say(`Street extent along its main direction: ${best.toFixed(0)} m. ${rows.length} junction node(s) with other roads:`);
  say('| # | metres along | latitude | longitude | meets | OSM node |');
  say('|---|---|---|---|---|---|');
  rows.forEach((j, i) => say(`| ${i + 1} | ${(j.s - (rows[0]?.s ?? 0)).toFixed(0)} | ${j.lat.toFixed(7)} | ${j.lon.toFixed(7)} | ${j.others.join(', ')} | ${j.id} |`));
  // 4. Window: the 280 m stretch containing the most distinct crossing roads.
  const SPAN = 280;
  let bestWin = null;
  for (const j of rows) {
    const inWin = rows.filter((k) => Math.abs(k.s - j.s) <= SPAN / 2);
    const names = new Set(inWin.flatMap((k) => k.others));
    const score = names.size * 10 + inWin.length;
    if (!bestWin || score > bestWin.score) bestWin = { score, centreS: j.s, inWin, names };
  }
  if (bestWin) {
    // Centre on the mean of the real junction positions in the window, so the centre sits on the street.
    const cx = bestWin.inWin.reduce((s, k) => s + k.x, 0) / bestWin.inWin.length;
    const cy = bestWin.inWin.reduce((s, k) => s + k.y, 0) / bestWin.inWin.length;
    const c = proj.inverse(cx, cy);
    suggestion = { ...c, names: [...bestWin.names], count: bestWin.inWin.length };
  }
}
say();
say('## 4. Suggested benchmark window');
if (!suggestion) say('No window can be suggested from this data.');
else {
  say(`A 300 m square window (150 m each way) centred on the junctions of Aminu Kano Crescent containing ${suggestion.count} junction node(s) with: ${suggestion.names.join(', ')}.`);
  say(`Centre (computed from the data above): ${suggestion.lat.toFixed(7)}, ${suggestion.lon.toFixed(7)}`);
  say('To download that window:');
  say(`  powershell -ExecutionPolicy Bypass -File tools\\geo\\fetch-overpass.ps1 -Stage benchmark -CenterLat ${suggestion.lat.toFixed(7)} -CenterLon ${suggestion.lon.toFixed(7)}`);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + 'discovery-report.md', lines.join('\n') + '\n');
console.log(`\nSaved ${OUT}discovery-report.md`);
