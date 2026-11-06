/**
 * Extracts named places from a local OpenStreetMap extract (.osm.pbf) with the same tag groups as
 * tools/geo/fetch-places.mjs, for groups the public Overpass server cannot serve (it asks automated
 * users to work from a local copy). Output is the same raw format as the Overpass download
 * (type, id, lat/lon or center, tags; ways and relations as the centre of their bounding box, like
 * Overpass "out center"), so tools/geo/build-places.mjs and the registry tests treat both alike.
 *
 * No dependencies: a minimal streaming reader for the PBF format (zlib blobs of protobuf
 * PrimitiveBlocks). Three passes: ways and relations that match; the member ways of matching
 * relations; then the matching nodes and the coordinates of every node those ways use.
 *
 * Source: Geofabrik daily extract https://download.geofabrik.de/africa/nigeria-latest.osm.pbf
 * (ODbL 1.0, © OpenStreetMap contributors), downloaded resumably to data/geo/raw/extract/.
 *
 * Usage: node tools/geo/extract-places-pbf.mjs [group ...]   (default: landmarks industry abuja)
 * Output: data/geo/raw/osm-places-<group>.json (+ data/geo/manifest.json entries)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { RAW, record, rel, sha256 } from './lib.mjs';
import { readBlocks as readPbf } from './pbf.mjs';

const PBF = process.env.PBF_FILE ?? path.join(RAW, 'extract/nigeria-latest.osm.pbf');
const readBlocks = (onBlock, wanted) => readPbf(PBF, onBlock, wanted, { allowTruncated: !!process.env.PBF_FILE });
const SOURCE = 'https://download.geofabrik.de/africa/nigeria-latest.osm.pbf';
/** Federal Capital Territory bounding box (south, west, north, east), generous: the FCT polygon decides later. */
const FCT_BOX = [8.38, 6.75, 9.36, 7.63];

const has = (t, k) => t[k] !== undefined;
const re = (s) => new RegExp(s);
/**
 * Tag groups. Each part: element types (n/w/r) and a predicate on the tags. `name` is required for
 * all of them. landmarks and industry are the Overpass groups of fetch-places.mjs plus public
 * artworks (statues, sculptures) and industrial=*; abuja is the FCT detail layer: every named
 * amenity, shop, tourism, leisure, historic, office, craft or healthcare feature in the FCT.
 */
export const GROUPS = {
  landmarks: [
    ['nwr', (t) => re('^(attraction|museum|gallery|viewpoint|zoo|theme_park|artwork)$').test(t.tourism ?? '')],
    ['nwr', (t) => has(t, 'historic')],
    ['nwr', (t) => t.amenity === 'place_of_worship' && (has(t, 'wikidata') || re('^(cathedral|mosque|church)$').test(t.building ?? ''))],
    ['w', (t) => t.junction === 'roundabout'],
    ['w', (t) => t.bridge === 'yes' && re('^(motorway|trunk|primary|secondary)$').test(t.highway ?? '')],
  ],
  industry: [
    ['nwr', (t) => t.man_made === 'works' || has(t, 'industrial')],
    ['w', (t) => t.landuse === 'industrial'],
    ['nwr', (t) => re('^(warehouse|industrial)$').test(t.building ?? '')],
    ['nwr', (t) => has(t, 'craft')],
    ['nwr', (t) => re('^(company|industrial|logistics)$').test(t.office ?? '')],
  ],
  abuja: [
    ['nwr', (t) => ['amenity', 'shop', 'tourism', 'leisure', 'historic', 'office', 'craft', 'healthcare'].some((k) => has(t, k)), FCT_BOX],
  ],
};

// ---- extraction
const only = process.argv.slice(2);
const groupNames = only.length ? only : ['landmarks', 'industry', 'abuja'];
for (const g of groupNames) if (!GROUPS[g]) throw new Error(`unknown group ${g}`);
const parts = groupNames.flatMap((g) => GROUPS[g].map(([types, test, box]) => ({ g, types, test, box })));
const inBox = (box, lat, lon) => !box || (lat >= box[0] && lat <= box[2] && lon >= box[1] && lon <= box[3]);
/** Groups an element of this type with these tags belongs to (box checked once the position is known). */
const groupsFor = (type, tags) => parts.filter((p) => p.types.includes(type) && p.test(tags));

const md5 = crypto.createHash('md5');
await new Promise((res, rej) => fs.createReadStream(PBF).on('data', (d) => md5.update(d)).on('end', res).on('error', rej));
const pbfMd5 = md5.digest('hex');
const expected = fs.existsSync(`${PBF}.md5`) ? fs.readFileSync(`${PBF}.md5`, 'utf8').split(/\s+/)[0] : null;
if (expected && expected !== pbfMd5) throw new Error(`extract checksum mismatch (${pbfMd5} ≠ ${expected}); re-download it`);
console.log(`extract ${rel(PBF)} md5 ${pbfMd5}${expected ? ' (matches Geofabrik)' : ''}`);

// checkpoint: passes 1-2 are cached per extract checksum and group set, so a rerun goes straight to the node pass
// a trial run on another file (PBF_FILE) writes next to that file and records nothing
const TRIAL = !!process.env.PBF_FILE;
const OUT_DIR = TRIAL ? path.dirname(PBF) : RAW;
const cacheFile = path.join(TRIAL ? OUT_DIR : path.join(RAW, 'extract'), `pass12-${pbfMd5.slice(0, 12)}-${groupNames.join('+')}.json`);
let ways, rels, relWayRefs;
if (fs.existsSync(cacheFile)) {
  ({ ways, rels, relWayRefs } = JSON.parse(fs.readFileSync(cacheFile, 'utf8')));
  console.log(`passes 1-2 from checkpoint ${rel(cacheFile)}`);
} else {
  ways = []; rels = [];
  console.log('pass 1/3: ways and relations');
  readBlocks({
    node() {},
    way(id, tags, refs) { if (!tags) return; const gs = groupsFor('w', tags); if (gs.length) ways.push({ id, tags, refs: refs(), parts: gs.map((p) => parts.indexOf(p)) }); },
    relation(id, tags, members) { const gs = groupsFor('r', tags); if (gs.length) rels.push({ id, tags, members, parts: gs.map((p) => parts.indexOf(p)) }); },
  }, { ways: true, relations: true });
  const memberWays = new Set(rels.flatMap((r) => r.members.filter(([t]) => t === 1).map(([, m]) => m)));
  relWayRefs = {};
  if (memberWays.size) {
    console.log(`pass 2/3: ${memberWays.size} member ways of ${rels.length} relations`);
    readBlocks({ node() {}, relation() {}, way(id, tags, refs) { if (memberWays.has(id)) relWayRefs[id] = refs(); } }, { ways: true });
  }
  fs.writeFileSync(cacheFile, JSON.stringify({ ways, rels, relWayRefs }));
}
const need = new Set();
for (const w of ways) for (const r of w.refs) need.add(r);
for (const r of rels) for (const [t, m] of r.members) { if (t === 0) need.add(m); else if (t === 1) for (const x of relWayRefs[m] ?? []) need.add(x); }
console.log(`pass 3/3: nodes (${ways.length} ways and ${rels.length} relations matched; ${need.size} node positions needed)`);
const coords = new Map();
const nodes = [];
const header = readBlocks({
  node(id, lat, lon, tags) {
    if (need.has(id)) coords.set(id, [lat, lon]);
    if (tags) { const gs = groupsFor('n', tags); if (gs.length) nodes.push({ id, lat, lon, tags, parts: gs.map((p) => parts.indexOf(p)) }); }
  },
  way() {}, relation() {},
}, { nodes: true });

/** Bounding-box centre of node positions (Overpass "out center"); null if none are in the extract. */
function centre(ids) {
  let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity, k = 0;
  for (const id of ids) { const c = coords.get(id); if (!c) continue; k++; s = Math.min(s, c[0]); n = Math.max(n, c[0]); w = Math.min(w, c[1]); e = Math.max(e, c[1]); }
  return k ? { lat: +((s + n) / 2).toFixed(7), lon: +((w + e) / 2).toFixed(7) } : null;
}
const out = Object.fromEntries(groupNames.map((g) => [g, []]));
const unplaced = Object.fromEntries(groupNames.map((g) => [g, 0]));
const add = (el, partIdx, lat, lon) => {
  const done = new Set();
  for (const i of partIdx) { const p = parts[i]; if (done.has(p.g) || !inBox(p.box, lat, lon)) continue; done.add(p.g); out[p.g].push(el); }
};
for (const n of nodes) add({ type: 'node', id: n.id, lat: +n.lat.toFixed(7), lon: +n.lon.toFixed(7), tags: n.tags }, n.parts, n.lat, n.lon);
for (const w of ways) { const c = centre(w.refs); if (!c) { for (const i of w.parts) unplaced[parts[i].g]++; continue; } add({ type: 'way', id: w.id, center: c, tags: w.tags }, w.parts, c.lat, c.lon); }
for (const r of rels) {
  const ids = r.members.flatMap(([t, m]) => (t === 0 ? [m] : t === 1 ? relWayRefs[m] ?? [] : []));
  const c = centre(ids);
  if (!c) { for (const i of r.parts) unplaced[parts[i].g]++; continue; }
  add({ type: 'relation', id: r.id, center: c, tags: r.tags }, r.parts, c.lat, c.lon);
}
const retrieved = new Date().toISOString();
for (const g of groupNames) {
  const body = Buffer.from(JSON.stringify({ group: g, retrieved, source: SOURCE, osmTimestamp: header?.timestamp ?? null, elements: out[g] }));
  const file = path.join(OUT_DIR, `osm-places-${g}.json`);
  fs.writeFileSync(file, body);
  console.log(`${g}: ${out[g].length} named features (${unplaced[g]} without positions in the extract) → ${rel(file)}`);
  if (!TRIAL) record({
    id: `osm-places-${g}`, name: `OpenStreetMap: Nigeria named places (${g})`,
    source: `${SOURCE} (md5 ${pbfMd5}; OSM data to ${header?.timestamp ?? 'unknown'}); local filter tools/geo/extract-places-pbf.mjs: ${GROUPS[g].map(([t, f]) => `${t} ${f.toString()}`).join(' | ')}; [name]`,
    licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', retrieved, file: rel(file), sha256: sha256(body),
    counts: { features: out[g].length, withoutPosition: unplaced[g] }, method: 'local extract (Geofabrik); the public Overpass server was at capacity', gaps: [],
  });
}
