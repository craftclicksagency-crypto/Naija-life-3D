/**
 * H01 evidence: checks the site-search candidates (docs/abuja/h01/site-search.json) against
 *   - Microsoft ML building footprints (data/geo/raw/ms-footprints-h01.json, from h01-fetch-footprints.mjs): buildings
 *     that OSM does not have;
 *   - the game's loaded map sections (apps/client/public/geo/tiles/index.json, 600 m squares): is the land already
 *     streamed by the game, and which section would carry the community;
 *   - a road connection: the shortest straight connector from the candidate to a game street inside Wuse II, and every
 *     motorway, trunk, primary road and waterway it would cross (a crossing needs a junction or a bridge).
 * Planning evidence only; nothing in the game reads it.
 *
 * Usage: node tools/geo/h01-verify-site.mjs [count]   (default: the first 20 candidates)
 * Output: docs/abuja/h01/site-verify.json and a printed table.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { wuse2Ring, inRing } from './wuse2-boundary.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

const xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const search = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/abuja/h01/site-search.json'), 'utf8'));
const N = Number(process.argv[2] ?? 20);
const ring = wuse2Ring();
const { els } = loadH01Osm();
const msFile = path.join(ROOT, 'data/geo/raw/ms-footprints-h01.json');
const ms = fs.existsSync(msFile) ? JSON.parse(fs.readFileSync(msFile, 'utf8')).footprints.map((f) => {
  const pts = f.ring.map(([lon, lat]) => xy(lat, lon));
  const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
  return { c, r: Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) };
}) : null;
const tiles = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public/geo/tiles/index.json'), 'utf8')).tiles;
const BASE = { x: -1948.9882374501651, z: -1605.1367577792844, size: 600 };
const sectionAt = (x, z) => [Math.floor((x - BASE.x) / BASE.size), Math.floor((z - BASE.z) / BASE.size)];
const loaded = new Map([[`0,0`, 'wuse2 benchmark'], ...tiles.map((t) => [t.offset.join(','), t.id])]);

const lines = (pred) => els.filter((e) => e.geometry && pred(e.tags ?? {})).map((e) => ({ id: e.id, name: e.tags.name ?? e.tags.ref ?? '', kind: e.tags.highway ?? e.tags.waterway, pts: e.geometry.map((g) => xy(g.lat, g.lon)) }));
const barriers = lines((t) => ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link'].includes(t.highway) || ['river', 'stream', 'canal', 'drain'].includes(t.waterway));
const streets = lines((t) => ['residential', 'tertiary', 'unclassified', 'living_street', 'secondary', 'service'].includes(t.highway)).filter((r) => r.pts.some(([x, z]) => inRing(x, z, ring)));
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };

// the candidate's cells are not stored: approximate its shape by a disc of its area around the centre, and connect
// from the disc's edge toward each street node
const out = [];
for (const [rank, c] of search.candidates.slice(0, N).entries()) {
  const [x, z] = c.centre, rad = Math.sqrt(c.areaHa * 1e4 / Math.PI);
  const sec = sectionAt(x, z);
  let best = null;
  for (const s of streets) for (const p of s.pts) {
    if (!inRing(p[0], p[1], ring)) continue;
    const d = Math.hypot(p[0] - x, p[1] - z), L = Math.max(0, d - rad);
    // crossings of this connector
    const from = [x + (p[0] - x) * rad / d, z + (p[1] - z) * rad / d];
    const crossings = [];
    for (const b of barriers) for (let i = 1; i < b.pts.length; i++) if (cross(from, p, b.pts[i - 1], b.pts[i])) { crossings.push(`${b.kind} ${b.name || b.id}`); break; }
    const cost = L + crossings.length * 400; // a crossing (junction or bridge) costs like 400 m of plain road
    if (!best || cost < best.cost) best = { cost, lengthM: Math.round(L), to: s.name || `${s.kind} way ${s.id}`, toWay: s.id, toPoint: p.map((v) => +v.toFixed(1)), crossings: [...new Set(crossings)] };
  }
  const msInside = ms ? ms.filter((f) => Math.hypot(f.c[0] - x, f.c[1] - z) < rad).length : null;
  out.push({ rank: rank + 1, areaHa: c.areaHa, centre: c.centre, centreLatLon: c.centreLatLon, clippedByDataEdge: c.clippedByDataEdge, section: sec.join(','), sectionLoaded: loaded.get(sec.join(',')) ?? null, msBuildingsWithin: msInside, connector: best });
}
fs.writeFileSync(path.join(ROOT, 'docs/abuja/h01/site-verify.json'), JSON.stringify({ note: 'H01 candidate checks (planning evidence). Microsoft footprints counted within a disc of the candidate area around its centre.', microsoftFootprints: ms ? ms.length : 'not downloaded', candidates: out }, null, 1));
for (const o of out) console.log(`${String(o.rank).padStart(2)} ${String(o.areaHa).padStart(6)} ha  MS bldgs ${String(o.msBuildingsWithin ?? '?').padStart(3)}  sec ${o.section.padEnd(6)} ${(o.sectionLoaded ?? 'not loaded').padEnd(16)} → ${o.connector.lengthM} m to ${o.connector.to}; crosses: ${o.connector.crossings.join(', ') || 'nothing'}`);
