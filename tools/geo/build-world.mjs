#!/usr/bin/env node
/**
 * Builds the grey-box world file from a raw Overpass download.
 *
 *   node tools/geo/build-world.mjs [--in <overpass.json>] [--params <window.params.json>] [--out <world.json>] [--no-publish]
 *
 * Defaults read data/wuse2/raw/benchmark-window.* and write data/wuse2/processed/world.json, then
 * copy it to apps/client/public/greybox/world.json for the ?greybox viewer.
 *
 * Rules (nothing is invented):
 *  - Geometry comes only from OSM ways/nodes. Positions are projected into NL-WUSE2-TM metres.
 *  - A width or height read from an OSM tag is "verified"; one derived from lanes/levels or filled with a
 *    class default is "estimated" and says so on the feature.
 *  - Junctions are OSM nodes shared by two or more road ways (not guessed from drawn geometry).
 *  - OSM multipolygon building relations are counted and skipped, never approximated.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeProjection } from './projection.mjs';
import { validateBuilt } from './validate-world.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const ROAD_WIDTH_DEFAULT = {
  motorway: 14, trunk: 14, primary: 14, secondary: 11, tertiary: 9, unclassified: 7, residential: 7,
  service: 4, living_street: 6, pedestrian: 4, footway: 2, path: 1.5, cycleway: 2, steps: 2, track: 4,
};
const SKIP_HIGHWAY = new Set(['proposed', 'construction', 'abandoned', 'razed', 'platform', 'elevator', 'corridor', 'bus_stop']);
const LANE_WIDTH = 3.3;
const LEVEL_HEIGHT = 3.2;
const DEFAULT_BUILDING_HEIGHT = 9;

const num = (v) => {
  if (v == null) return null;
  const m = String(v).replace(',', '.').match(/^\s*(\d+(?:\.\d+)?)\s*(m|meters|metres)?\s*$/i);
  return m ? Number(m[1]) : null;
};

function roadWidth(tags) {
  const w = num(tags.width);
  if (w) return { width: w, confidence: 'verified', how: 'width tag' };
  const lanes = num(tags.lanes);
  if (lanes) return { width: lanes * LANE_WIDTH, confidence: 'estimated', how: `${lanes} lane(s) x ${LANE_WIDTH} m` };
  let def = ROAD_WIDTH_DEFAULT[tags.highway] ?? 6;
  if (tags.oneway === 'yes' && def > 9) def = 9; // one carriageway of a split road
  return { width: def, confidence: 'estimated', how: `default for highway=${tags.highway}` };
}

function buildingHeight(tags) {
  const h = num(tags.height);
  if (h) return { height: h, confidence: 'verified', how: 'height tag' };
  const lv = num(tags['building:levels']);
  if (lv) return { height: lv * LEVEL_HEIGHT + 1, confidence: 'estimated', how: `${lv} level(s) x ${LEVEL_HEIGHT} m` };
  return { height: DEFAULT_BUILDING_HEIGHT, confidence: 'estimated', how: 'default (no height or levels in OSM)' };
}

/** Liang-Barsky: the part of a segment inside the square [-H, H]^2, as parameters [t0, t1], or null. */
function clipSegment(x0, y0, x1, y1, H) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 + H], [dx, H - x0], [-dy, y0 + H], [dy, H - y0]]) {
    if (p === 0) { if (q < 0) return null; }
    else {
      const r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
  }
  return [t0, t1];
}

export function clipPolyline(points, H) {
  const out = [];
  let cur = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    const seg = clipSegment(x0, y0, x1, y1, H);
    if (!seg) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const [t0, t1] = seg;
    const a = [x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0];
    const b = [x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1];
    if (cur.length === 0) cur.push(a);
    else if (t0 > 1e-9) { if (cur.length > 1) out.push(cur); cur = [a]; }
    cur.push(b);
    if (t1 < 1 - 1e-9) { if (cur.length > 1) out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const inside = (x, y, H) => Math.abs(x) <= H && Math.abs(y) <= H;

/**
 * @param {{elements: any[]}} overpass raw Overpass JSON (out body geom)
 * @param {{centerLat:number, centerLon:number, halfSizeMetres:number}} params
 * @param {{retrievedUtc?:string, sha256?:string, endpoint?:string}} meta
 */
export function buildWorld(overpass, params, meta = {}) {
  const proj = makeProjection({ lat: params.centerLat, lon: params.centerLon });
  const H = params.halfSizeMetres;
  const P = (g) => { const p = proj.forward(g.lat, g.lon); return [round(p.x), round(p.y)]; };
  const stats = { roadWays: 0, roadParts: 0, buildings: 0, buildingRelationsSkipped: 0, buildingsOutside: 0, landmarks: 0, widthTag: 0, widthEstimated: 0, heightTag: 0, heightEstimated: 0 };

  const roads = [];
  const nodeUse = new Map(); // node id -> [{ way, isEnd, name, x, y }]
  for (const e of overpass.elements ?? []) {
    if (e.type !== 'way' || !e.tags?.highway || SKIP_HIGHWAY.has(e.tags.highway) || !e.geometry) continue;
    stats.roadWays++;
    const pts = e.geometry.map((g) => (g ? P(g) : null));
    if (pts.some((p) => !p)) continue; // incomplete geometry: skip rather than guess
    e.nodes.forEach((id, i) => {
      const list = nodeUse.get(id) ?? [];
      list.push({ way: e.id, isEnd: i === 0 || i === e.nodes.length - 1, name: e.tags.name ?? null, highway: e.tags.highway, x: pts[i][0], y: pts[i][1] });
      nodeUse.set(id, list);
    });
    const w = roadWidth(e.tags);
    clipPolyline(pts, H).forEach((part, k) => {
      stats.roadParts++;
      if (w.confidence === 'verified') stats.widthTag++; else stats.widthEstimated++;
      roads.push({
        id: `way/${e.id}${k ? `#${k}` : ''}`,
        name: e.tags.name,
        highway: e.tags.highway,
        width: round(w.width, 2),
        widthConfidence: w.confidence,
        widthBasis: w.how,
        confidence: 'verified',
        sourceId: 'osm',
        osmId: `way/${e.id}`,
        points: part,
      });
    });
  }

  const junctions = [];
  for (const [id, uses] of nodeUse) {
    const ways = new Set(uses.map((u) => u.way));
    if (ways.size < 2) continue;
    const [a, b] = uses;
    // The same road split into two ways meets end to end: that is a continuation, not a junction.
    if (ways.size === 2 && uses.length === 2 && a.isEnd && b.isEnd && a.name && a.name === b.name && a.highway === b.highway) continue;
    if (!inside(a.x, a.y, H)) continue;
    junctions.push({ id: `node/${id}`, x: a.x, y: a.y, roads: [...new Set(uses.map((u) => u.name ?? `(unnamed ${u.highway})`))], sourceId: 'osm', confidence: 'verified' });
  }

  const buildings = [];
  for (const e of overpass.elements ?? []) {
    if (!e.tags?.building || e.tags.building === 'no') continue;
    if (e.type === 'relation') { stats.buildingRelationsSkipped++; continue; }
    if (e.type !== 'way' || !e.geometry) continue;
    let ring = e.geometry.map((g) => (g ? P(g) : null));
    if (ring.some((p) => !p) || ring.length < 4) continue;
    if (ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
    if (ring.length < 3) continue;
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inside(cx, cy, H)) { stats.buildingsOutside++; continue; }
    const h = buildingHeight(e.tags);
    stats.buildings++;
    if (h.confidence === 'verified') stats.heightTag++; else stats.heightEstimated++;
    buildings.push({
      id: `way/${e.id}`,
      name: e.tags.name,
      height: round(h.height, 2),
      heightConfidence: h.confidence,
      heightBasis: h.how,
      confidence: 'verified',
      sourceId: 'osm',
      osmId: `way/${e.id}`,
      footprint: ring,
    });
  }

  const landmarks = [];
  for (const e of overpass.elements ?? []) {
    const t = e.tags;
    if (!t?.name || !(t.amenity || t.shop || t.tourism || t.office)) continue;
    let g = null;
    if (e.type === 'node') g = { lat: e.lat, lon: e.lon };
    else if (e.geometry?.length) g = { lat: e.geometry.reduce((s, p) => s + p.lat, 0) / e.geometry.length, lon: e.geometry.reduce((s, p) => s + p.lon, 0) / e.geometry.length };
    else if (e.center) g = e.center;
    if (!g) continue;
    const [x, y] = P(g);
    if (!inside(x, y, H)) continue;
    stats.landmarks++;
    landmarks.push({ id: `${e.type}/${e.id}`, name: t.name, kind: t.amenity ?? t.shop ?? t.tourism ?? t.office, x, y, confidence: 'verified', sourceId: 'osm' });
  }

  const world = {
    schema: 'naija-life-world/v0',
    name: `Wuse II benchmark (${params.halfSizeMetres * 2} m window)`,
    crs: { name: proj.name, origin: { lat: params.centerLat, lon: params.centerLon }, note: proj.proj4 },
    window: { halfSizeMetres: H },
    sources: [{
      id: 'osm',
      name: 'OpenStreetMap via the Overpass API',
      url: 'https://www.openstreetmap.org/copyright',
      licence: 'ODbL 1.0',
      retrieved: (meta.retrievedUtc ?? new Date().toISOString()).slice(0, 10),
      attribution: '(c) OpenStreetMap contributors',
      sha256: meta.sha256,
      endpoint: meta.endpoint,
    }],
    roads,
    buildings,
    landmarks,
    junctions,
  };
  return { world, stats };
}

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
}

async function main() {
  const rawDir = `${ROOT}data/wuse2/raw/`;
  const inFile = arg('in', `${rawDir}benchmark-window.json`);
  const paramsFile = arg('params', `${rawDir}benchmark-window.params.json`);
  const outFile = arg('out', `${ROOT}data/wuse2/processed/world.json`);
  if (!existsSync(inFile) || !existsSync(paramsFile)) {
    console.error(`Missing input.\n  ${inFile}\n  ${paramsFile}\nRun tools\\geo\\fetch-overpass.ps1 -Stage benchmark first.`);
    process.exit(1);
  }
  const readJson = (f) => JSON.parse(readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
  const overpass = readJson(inFile);
  const params = readJson(paramsFile);
  const metaFile = inFile.replace(/\.json$/, '.meta.json');
  const meta = existsSync(metaFile) ? readJson(metaFile) : {};
  const { world, stats } = buildWorld(overpass, params, meta);
  const report = validateBuilt(world, params);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(world));
  console.log(`Wrote ${outFile}`);
  console.log(JSON.stringify(stats, null, 1));
  report.lines.forEach((l) => console.log(l));
  if (report.errors.length) {
    console.error('\nVALIDATION FAILED:\n - ' + report.errors.join('\n - '));
    process.exit(2);
  }
  if (process.argv.includes('--no-publish')) return console.log('Not published (--no-publish).');
  const pub = `${ROOT}apps/client/public/greybox/world.json`;
  mkdirSync(dirname(pub), { recursive: true });
  copyFileSync(outFile, pub);
  console.log(`Copied to ${pub}. Open http://localhost:5173/?greybox`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
