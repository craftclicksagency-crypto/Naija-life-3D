#!/usr/bin/env node
/**
 * Reads the discovery downloads (node tools/geo/fetch-overpass.mjs discovery) and reports,
 * from the data alone:
 *   1. what relation 12200353 is,
 *   2. whether Aminu Kano Crescent, Alexandria Crescent and Monrovia Street exist in OSM, and where,
 *   3. the ways of Aminu Kano Crescent (the one connected to Wuse II, not a same-named street elsewhere) and its real
 *      junctions (OSM nodes shared with other roads, merged per junction with the shared junctions.mjs rules), ordered
 *      along each way,
 *   4. a benchmark window around the streets named with --require (default: Alexandria Crescent, Monrovia Street),
 *      enlarged with --half when the junctions are further apart than a 300 m window allows.
 * Nothing here is invented: a street or junction OSM does not contain is reported as missing, and a street that ends a
 * few metres short of Aminu Kano Crescent (no shared OSM node) is reported as an unsnapped candidate, never as a verified junction.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { haversine, makeProjection } from './projection.mjs';
import { clusterJunctions, collectNodeUses, findJunctionNodes, isUnnamedLabel } from './junctions.mjs';
import { cleanName, isOneway, layerOf, SKIP_HIGHWAY } from './osm-tags.mjs';
import { isOverpassErrorRemark, parseArgs, parseJson } from './cli.mjs';

const die = (message) => { console.error(message); process.exit(1); };
let args;
try {
  args = parseArgs(process.argv.slice(2), { values: ['raw', 'out', 'require'] });
} catch (err) {
  die(`${err.message}\nUsage: node tools/geo/discover.mjs [--raw <dir>] [--out <dir>] [--require "Street One,Street Two"]`);
}
const argv = (name) => args[name] ?? null;
const withSlash = (d) => (d.endsWith('/') || d.endsWith('\\') ? d : d + '/');
const RAW = argv('raw') ? withSlash(argv('raw')) : fileURLToPath(new URL('../../data/wuse2/raw/', import.meta.url));
const OUT = argv('out') ? withSlash(argv('out')) : fileURLToPath(new URL('../../data/wuse2/processed/', import.meta.url));
/** Reads one download. Returns null when the file is absent; stops with a clear message when it is unusable. */
const read = (f) => {
  if (!existsSync(RAW + f)) return null;
  let json;
  try { json = parseJson(readFileSync(RAW + f), `${RAW}${f}`); } catch (err) { die(err.message); }
  if (!json || !Array.isArray(json.elements)) die(`${RAW}${f} is not an Overpass reply (no "elements" list). Delete it and download again.`);
  if (isOverpassErrorRemark(json.remark)) die(`${RAW}${f}: Overpass reported a problem instead of data: ${json.remark}\nDelete it and download again.`);
  json.elements = json.elements.filter((e) => e && typeof e === 'object');
  return json;
};
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };

const rel = read('discovery-relation.json');
const streets = read('discovery-streets.json');
const akcFile = read('discovery-akc-junctions.json');
if (!rel && !streets && !akcFile) die(`No discovery files in ${RAW}\nExpected discovery-relation.json, discovery-streets.json and discovery-akc-junctions.json. Run: node tools/geo/fetch-overpass.mjs discovery`);
const missingFiles = [['discovery-relation.json', rel], ['discovery-streets.json', streets], ['discovery-akc-junctions.json', akcFile]].filter(([, f]) => !f).map(([n]) => n);

say('# Wuse II discovery report');
say(`Generated ${new Date().toISOString()} from OpenStreetMap data (c) OpenStreetMap contributors, ODbL.`);
if (missingFiles.length) say(`WARNING: not downloaded: ${missingFiles.join(', ')}. The report below is incomplete.`);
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

// Merge every way by id. A way whose geometry has holes cannot be ordered or projected, so it is counted and skipped.
const ways = new Map();
const incomplete = new Map(); // id -> street name (so the note says WHICH street lost a way)
for (const f of [streets, akcFile]) for (const e of f?.elements ?? []) {
  if (e.type !== 'way') continue;
  const ok = Array.isArray(e.nodes) && Array.isArray(e.geometry) && e.geometry.length === e.nodes.length && e.geometry.length >= 2 &&
    e.geometry.every((g) => g && Number.isFinite(g.lat) && Number.isFinite(g.lon));
  if (ok) { ways.set(e.id, e); incomplete.delete(e.id); } else if (!ways.has(e.id)) incomplete.set(e.id, cleanName(e.tags?.name) ?? '(unnamed)');
}
if (incomplete.size) say(`NOTE: ${incomplete.size} way(s) skipped because their geometry is incomplete (for example way ${[...incomplete.keys()][0]}). Affected: ${[...new Set(incomplete.values())].slice(0, 6).join(', ')}.\n`);
/** Lower-case, accent-free, single-spaced: "Aminu  Kano Crescent " and "aminu kano crescent" are one name. */
const ABBREVIATIONS = [[/\bcres\.?$/, 'crescent'], [/\bst\.?$/, 'street'], [/\brd\.?$/, 'road'], [/\bave?\.?$/, 'avenue'], [/\bdr\.?$/, 'drive']];
const norm = (s) => ABBREVIATIONS.reduce((t, [re, full]) => t.replace(re, full), (s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[\s ]+/g, ' ').trim().toLowerCase());
const nameOf = (w) => norm(w.tags?.name);
const wayLen = (w) => w.geometry.reduce((s, p, i) => (i ? s + haversine(w.geometry[i - 1].lat, w.geometry[i - 1].lon, p.lat, p.lon) : 0), 0);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// 2. Named streets
say('## 2. Named streets found in OSM');
{
  // Every name the broad search matched, so an abbreviated or differently spelled street is not silently missed.
  const counts = new Map(); // normalised name -> { shown, count, spellings }
  for (const w of ways.values()) if (/aminu kano|alexandria|monrovia/.test(nameOf(w))) {
    const c = counts.get(nameOf(w)) ?? { shown: cleanName(w.tags.name), count: 0, spellings: new Set() };
    c.count++;
    c.spellings.add(w.tags.name);
    counts.set(nameOf(w), c);
  }
  say(`Names matched by the search: ${counts.size ? [...counts.values()].map((c) => `"${c.shown}" (${c.count} way${c.count > 1 ? 's' : ''}${c.spellings.size > 1 ? `; ${c.spellings.size} spellings in OSM` : ''})`).join(', ') : '(none)'}`);
}
const wanted = [['Aminu Kano Crescent', /aminu kano crescent/], ['Alexandria Crescent', /alexandria crescent/], ['Monrovia Street', /monrovia/]];
const allAkc = [...ways.values()].filter((w) => /aminu kano crescent/.test(nameOf(w)));

// The search box is tens of kilometres wide, so "Aminu Kano Crescent" can be several unrelated streets. Group the ways
// into streets (ways within 1.5 km of each other) and keep the one that belongs to Wuse II: most vertices inside the relation's
// bounds when the relation was downloaded, otherwise the longest.
const GROUP_METRES = 1500;
let akc = allAkc;
if (allAkc.length > 1) {
  const o0 = { lat: mean(allAkc.flatMap((w) => w.geometry).map((p) => p.lat)), lon: mean(allAkc.flatMap((w) => w.geometry).map((p) => p.lon)) };
  const pr0 = makeProjection(o0);
  const proj0 = new Map(allAkc.map((w) => [w.id, w.geometry.map((p) => { const q = pr0.forward(p.lat, p.lon); return [q.x, q.y]; })]));
  const parent = allAkc.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const close = (a, b) => { for (const p of proj0.get(a.id)) for (const q of proj0.get(b.id)) if (Math.hypot(p[0] - q[0], p[1] - q[1]) <= GROUP_METRES) return true; return false; };
  for (let i = 0; i < allAkc.length; i++) for (let k = i + 1; k < allAkc.length; k++) if (find(i) !== find(k) && close(allAkc[i], allAkc[k])) parent[find(i)] = find(k);
  const groups = new Map();
  allAkc.forEach((w, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), w]));
  const b = r?.bounds;
  const inBounds = (w) => (b ? w.geometry.filter((p) => p.lat >= b.minlat - 0.003 && p.lat <= b.maxlat + 0.003 && p.lon >= b.minlon - 0.003 && p.lon <= b.maxlon + 0.003).length : 0);
  const scored = [...groups.values()].map((g) => ({ g, inB: g.reduce((s, w) => s + inBounds(w), 0), len: g.reduce((s, w) => s + wayLen(w), 0) }));
  scored.sort((p, q) => q.inB - p.inB || q.len - p.len);
  akc = scored[0].g;
  if (scored.length > 1) {
    say(`NOTE: "Aminu Kano Crescent" is ${scored.length} separate streets in the search area. Using the ${akc.length} way(s) ${b && scored[0].inB > 0 ? 'inside the Wuse II relation bounds' : `forming the longest street${b ? ' (NONE lies inside the relation bounds: check this is Wuse II)' : ''}`}; ignoring: ${scored.slice(1).map((x) => `${x.g.length} way(s) near ${mean(x.g.flatMap((w) => w.geometry).map((p) => p.lat)).toFixed(4)}, ${mean(x.g.flatMap((w) => w.geometry).map((p) => p.lon)).toFixed(4)}`).join('; ')}.\n`);
  }
}
if (allAkc.length === 1 && r?.bounds) {
  const b = r.bounds;
  if (!allAkc[0].geometry.some((p) => p.lat >= b.minlat && p.lat <= b.maxlat && p.lon >= b.minlon && p.lon <= b.maxlon)) say('WARNING: the only "Aminu Kano Crescent" way found lies outside the Wuse II relation bounds. Check it is the Wuse II street.\n');
}
const akcIds = new Set(akc.map((w) => w.id));
const akcPts = akc.flatMap((w) => w.geometry);
const origin = akcPts.length ? { lat: mean(akcPts.map((p) => p.lat)), lon: mean(akcPts.map((p) => p.lon)) } : { lat: 9.08, lon: 7.47 };
const proj = makeProjection(origin);
const P = (g) => { const q = proj.forward(g.lat, g.lon); return [q.x, q.y]; };
const projected = new Map([...ways.values()].map((w) => [w.id, w.geometry.map(P)]));
/** Nearest distance from (x, y) to a polyline set, and the foot point. */
function nearestOn(polylines, x, y) {
  let best = { d: Infinity, x: 0, y: 0 };
  for (const pts of polylines) for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const fx = ax + dx * t, fy = ay + dy * t, d = Math.hypot(x - fx, y - fy);
    if (d < best.d) best = { d, x: fx, y: fy };
  }
  return best;
}
const akcLines = akc.map((w) => projected.get(w.id));

for (const [label, re] of wanted) {
  const every = [...ways.values()].filter((w) => re.test(nameOf(w)));
  if (!every.length) { say(`- ${label}: NOT FOUND in OSM (within the search box).`); continue; }
  // Same-named streets elsewhere in Abuja must not inflate the totals or drag the centre between two places.
  const farFromAkc = (w) => akcLines.length > 0 && label !== 'Aminu Kano Crescent' && Math.min(...projected.get(w.id).map(([x, y]) => nearestOn(akcLines, x, y).d)) > 1000;
  const list = label === 'Aminu Kano Crescent' ? every.filter((w) => akcIds.has(w.id)) : every.filter((w) => !farFromAkc(w));
  if (!list.length) { say(`- ${label}: ${every.length} way(s) found, but all are over 1 km from Aminu Kano Crescent (probably a different street with the same name): ways ${every.map((w) => w.id).join(', ')}`); continue; }
  const total = list.reduce((s, w) => s + wayLen(w), 0);
  const pts = list.flatMap((w) => w.geometry);
  say(`- ${label}: ${list.length} way(s), ${total.toFixed(0)} m total, class ${[...new Set(list.map((w) => w.tags.highway))].join('/')}, centre ${mean(pts.map((p) => p.lat)).toFixed(6)}, ${mean(pts.map((p) => p.lon)).toFixed(6)}, widths/lanes: ${[...new Set(list.map((w) => `w=${w.tags.width ?? '-'} lanes=${w.tags.lanes ?? '-'}`))].join('; ')}`);
  // How close does each way come to Aminu Kano Crescent? A same-named street can be elsewhere in the search box.
  if (label !== 'Aminu Kano Crescent') {
    if (!akcLines.length) say('    (Aminu Kano Crescent not found, so distance to it cannot be checked.)');
    else for (const w of every) {
      const best = Math.min(...projected.get(w.id).map(([x, y]) => nearestOn(akcLines, x, y).d));
      say(`    way ${w.id}: ${best < 1 ? 'touches' : `nearest approach ${best.toFixed(0)} m from`} Aminu Kano Crescent${best < 1 ? ' (within 1 m; whether they share an OSM node is checked in section 3)' : ''}${best > 1000 ? '  <-- NOT near it (over 1 km): probably a different street with the same name' : ''}`);
    }
  }
}
say();

// 3. Junctions on Aminu Kano Crescent
say('## 3. Aminu Kano Crescent: ways and junctions');
const NAMED_REQUIRED = (argv('require') ?? 'Alexandria Crescent,Monrovia Street').split(',').map((x) => x.trim()).filter(Boolean);
const AKC_NAME = 'aminu kano crescent';
let suggestion = null;
if (!akc.length) say('Aminu Kano Crescent was not found, so no junctions can be listed.');
else {
  // The street is often mapped as several ways, usually dual carriageways, and can loop back on itself, so a single
  // straight axis cannot order its junctions. Order them along each way instead (exact: by node order in that way).
  say('| way | class | oneway | lanes | length (m) | starts at | ends at |');
  say('|---|---|---|---|---|---|---|');
  for (const w of akc) {
    const a = w.geometry[0], b = w.geometry.at(-1);
    say(`| ${w.id} | ${w.tags.highway} | ${w.tags.oneway ?? '-'} | ${w.tags.lanes ?? '-'} | ${wayLen(w).toFixed(0)} | ${a.lat.toFixed(5)}, ${a.lon.toFixed(5)} | ${b.lat.toFixed(5)}, ${b.lon.toFixed(5)} |`);
  }
  const total = akc.reduce((s, w) => s + wayLen(w), 0);
  const pts = akc.flatMap((w) => projected.get(w.id));
  let far = 0;
  { // farthest pair, via the bounding box corners' nearest vertices (exact enough for a report, and linear in the vertex count)
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const extremes = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const picks = new Set();
    pts.forEach((p, i) => { if (extremes.includes(p[0]) || extremes.includes(p[1])) picks.add(i); });
    const list = [...picks].map((i) => pts[i]).slice(0, 400);
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) far = Math.max(far, Math.hypot(list[i][0] - list[k][0], list[i][1] - list[k][1]));
  }
  say(`Total ${total.toFixed(0)} m of way over ${akc.length} way(s); the two farthest points are ${far.toFixed(0)} m apart.${total > far * 2.5 ? ' That is much longer than the street\'s straight extent: it is mapped as dual carriageways and/or a loop, so check it in the viewer.' : ''}`);
  say();

  // Real junctions, with the same rules the world builder uses (junctions.mjs).
  const roadWays = [...ways.values()].filter((w) => w.tags?.highway && !SKIP_HIGHWAY.has(w.tags.highway) && w.tags.area !== 'yes').map((w) => ({
    id: w.id, name: cleanName(w.tags.name), highway: w.tags.highway, oneway: isOneway(w.tags), layer: layerOf(w.tags), roundabout: ['roundabout', 'circular'].includes(w.tags.junction), nodes: w.nodes, pts: projected.get(w.id),
  }));
  const allClusters = clusterJunctions(findJunctionNodes(collectNodeUses(roadWays)), { roadWays });
  const clusters = allClusters
    .filter((c) => c.uses.some((u) => akcIds.has(u.way)))
    .map((c) => {
      const g = proj.inverse(c.x, c.y);
      const names = c.roads.filter((l) => norm(l) !== AKC_NAME);
      return { ...c, lat: g.lat, lon: g.lon, names, named: names.filter((l) => !isUnnamedLabel(l)) };
    })
    .filter((c) => c.names.length);
  const clusterOf = new Map();
  clusters.forEach((c) => c.nodes.forEach((id) => clusterOf.set(id, c)));
  const rawCount = clusters.reduce((s, c) => s + c.nodes.length, 0);
  say(`${rawCount} junction nodes merge into ${clusters.length} distinct junctions (${clusters.filter((c) => c.named.length).length} with a named crossing road).`);
  say();
  say('Named junctions in order along each way (metres from the way\'s start):');
  for (const w of akc) {
    const rows = [];
    let s = 0;
    w.nodes.forEach((id, i) => {
      if (i > 0) s += haversine(w.geometry[i - 1].lat, w.geometry[i - 1].lon, w.geometry[i].lat, w.geometry[i].lon);
      const c = clusterOf.get(id);
      if (c && c.named.length && rows.at(-1)?.c !== c) rows.push({ c, s });
    });
    say(`- way ${w.id} (${rows.length} named junctions): ${rows.map((r) => `${r.s.toFixed(0)} m ${r.c.named.join('+')}`).join(' -> ') || '(none)'}`);
  }
  say();

  // 4. Window around the streets the project asked for, not an average of every junction.
  say('## 4. Suggested benchmark window');
  if (!NAMED_REQUIRED.length) say('No street was given with --require, so no window is suggested.');
  else {
    const NEAR_CONTINUATION = 25, UNSNAPPED = 8;
    const candidates = NAMED_REQUIRED.map((nm) => {
      const key = norm(nm);
      const streetLines = [...ways.values()].filter((w) => nameOf(w) === key && !akcIds.has(w.id)).map((w) => projected.get(w.id));
      // 1. Verified: the street's own way shares an OSM node with the crescent.
      const found = clusters.filter((c) => c.named.some((l) => norm(l) === key)).map((c) => ({ ref: c, ...c, how: 'shared OSM node' }));
      // Only when no way of that name shares a node, fall back to inferences, and say so:
      // 2. the crossing way at the shared node carries no name (the name is only on another piece of the street);
      const viaNear = clusters
        .filter((c) => !c.named.length && streetLines.length && nearestOn(streetLines, c.x, c.y).d <= NEAR_CONTINUATION)
        .map((c) => ({ ref: c, ...c, how: `INFERRED: the crossing way at the shared node has no name, but a "${nm}" way passes within ${NEAR_CONTINUATION} m` }));
      // 3. the street ends just short of the carriageway (or on top of it with a different node): OSM sees no junction. Candidate only.
      const unsnapped = [];
      for (const pts of streetLines) for (const e of [pts[0], pts.at(-1)]) {
        const foot = nearestOn(akcLines, e[0], e[1]);
        if (foot.d <= UNSNAPPED && ![...viaNear, ...unsnapped].some((c) => Math.hypot(c.x - foot.x, c.y - foot.y) <= NEAR_CONTINUATION)) {
          const g = proj.inverse(foot.x, foot.y);
          const o = { x: foot.x, y: foot.y, lat: g.lat, lon: g.lon, nodes: [], names: [nm], named: [nm], how: `UNSNAPPED: the street ends ${foot.d.toFixed(1)} m from Aminu Kano Crescent with no shared OSM node (a mapping gap, not a verified junction)` };
          o.ref = o;
          unsnapped.push(o);
        }
      }
      return found.length ? { nm, options: found, extras: [...viaNear, ...unsnapped] } : { nm, options: [...viaNear, ...unsnapped], extras: [] };
    });
    const missing = candidates.filter((c) => !c.options.length);
    if (missing.length) {
      say(`No junction with Aminu Kano Crescent was found for: ${missing.map((c) => c.nm).join(', ')}. No window can be suggested around them.`);
      const GENERIC = new Set(['street', 'crescent', 'avenue', 'close', 'road', 'drive', 'lane', 'way', 'boulevard', 'junction', 'estate']);
      const words = (t) => norm(t).split(' ').filter((x) => x.length >= 4 && !GENERIC.has(x));
      const all = [...new Set([...ways.values()].map((w) => w.tags?.name?.trim()).filter(Boolean))];
      for (const m of missing) {
        const near = all.filter((n) => words(m.nm).some((x) => norm(n).includes(x))).slice(0, 8);
        say(`  Names in the data that resemble "${m.nm}": ${near.length ? near.map((n) => `"${n}"`).join(', ') : '(none)'}`);
      }
    } else {
      // Pick one junction per required street so that the set is as compact as possible (ties keep the first, and are listed).
      const spanOf = (chosen) => {
        const xs = chosen.map((c) => c.x), ys = chosen.map((c) => c.y);
        return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      };
      let best = null;
      const combos = candidates.reduce((n, c) => n * c.options.length, 1);
      if (combos <= 20000) {
        const walk = (i, chosen) => {
          if (i === candidates.length) { const span = spanOf(chosen); if (!best || span < best.span - 1e-9) best = { span, chosen: [...chosen] }; return; }
          for (const c of candidates[i].options) walk(i + 1, [...chosen, c]);
        };
        walk(0, []);
      } else {
        // Too many combinations: anchor on each option of the first street and take the nearest option of every other street.
        for (const anchor of candidates[0].options) {
          const chosen = [anchor, ...candidates.slice(1).map((c) => c.options.reduce((p, q) => (Math.hypot(q.x - anchor.x, q.y - anchor.y) < Math.hypot(p.x - anchor.x, p.y - anchor.y) ? q : p)))];
          const span = spanOf(chosen);
          if (!best || span < best.span - 1e-9) best = { span, chosen };
        }
        say(`(${combos} combinations: used the nearest-neighbour shortcut.)`);
      }
      const xs = best.chosen.map((c) => c.x), ys = best.chosen.map((c) => c.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const centre = proj.inverse(cx, cy);
      const half = best.span > 250 ? Math.min(400, Math.ceil((best.span / 2 + 40) / 10) * 10) : 150;
      say(`Closest set of junctions for ${NAMED_REQUIRED.join(' + ')}: they span ${best.span.toFixed(0)} m.${best.span > 250 ? ` WARNING: more than 250 m, so they will not sit comfortably inside a 300 m window; a ${half * 2} m window is suggested${half >= 400 ? ' (the maximum; choose streets that are closer together)' : ''}.` : ''}`);
      say('Chosen junctions:');
      const marginOf = (c) => half - Math.max(Math.abs(c.x - cx), Math.abs(c.y - cy));
      const describe = (m) => (m >= 0 ? `inside (${m.toFixed(0)} m margin)` : m > -1 ? 'OUTSIDE by under 1 m' : `OUTSIDE by ${(-m).toFixed(0)} m`);
      candidates.forEach((c, i) => {
        const o = best.chosen[i];
        say(`  ${c.nm}: ${o.lat.toFixed(6)}, ${o.lon.toFixed(6)}  (${o.how}${o.nodes?.length ? `; node(s) ${o.nodes.join(', ')}` : ''}; ${describe(marginOf(o))})`);
        const others = [...c.options.filter((x) => x !== o), ...c.extras];
        if (others.length) say(`    ${others.length} other candidate(s) for ${c.nm}: ${others.map((x) => `${x.lat.toFixed(6)}, ${x.lon.toFixed(6)}${x.how.startsWith('shared') ? '' : ` (${x.how.split(':')[0]})`}`).join(' | ')}`);
      });
      say(`A ${half * 2} m square window (${half} m each way) centred on them contains these junctions (distance from the window edge in brackets):`);
      const chosenRefs = new Set(best.chosen.map((o) => o.ref));
      const listed = clusters.filter((c) => c.named.length && !chosenRefs.has(c)).map((c) => ({ c, m: marginOf(c) })).filter((r) => r.m > -40);
      const chosenRows = [];
      best.chosen.forEach((o, i) => {
        const dup = chosenRows.find((r) => r.o.ref === o.ref);
        if (dup) dup.names.push(candidates[i].nm); else chosenRows.push({ o, names: [candidates[i].nm] });
      });
      const rows = [
        ...chosenRows.map(({ o, names }) => ({ c: o, m: marginOf(o), label: `${names.join(' + ')}${o.how.startsWith('shared') ? '' : ` (${o.how.split(':')[0]})`}`, chosen: true })),
        ...listed.map((r) => ({ c: r.c, m: r.m, label: r.c.named.join(' + ') })),
      ];
      for (const { c, m, label, chosen } of rows.sort((p, q) => p.c.x - q.c.x)) {
        say(`  ${describe(m)}  ${label}  [${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}]${chosen ? '  <- chosen' : ''}`);
      }
      suggestion = { lat: centre.lat, lon: centre.lon, half };
      say(`Centre: ${suggestion.lat.toFixed(6)}, ${suggestion.lon.toFixed(6)}`);
      say('To download that window:');
      say(`  node tools/geo/fetch-overpass.mjs benchmark --lat ${suggestion.lat.toFixed(6)} --lon ${suggestion.lon.toFixed(6)}${half !== 150 ? ` --half ${half}` : ''}`);
    }
  }
}
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + 'discovery-report.md', lines.join('\n') + '\n');
console.log(`\nSaved ${OUT}discovery-report.md`);
