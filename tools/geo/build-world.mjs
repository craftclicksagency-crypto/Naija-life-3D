#!/usr/bin/env node
/**
 * Builds the grey-box world file from a raw Overpass download.
 *
 *   node tools/geo/build-world.mjs [--in <overpass.json>] [--params <window.params.json>] [--out <world.json>] [--no-publish]
 *
 * Defaults read data/wuse2/raw/benchmark-window.* and write data/wuse2/processed/world.json, then
 * copy it to apps/client/public/greybox/world.json for the ?greybox viewer. Nothing is written unless the
 * built world passes validation.
 *
 * Rules (nothing is invented):
 *  - Geometry comes only from OSM ways/nodes. Positions are projected into NL-WUSE2-TM metres.
 *  - A width or height read from a plain OSM tag value is "verified"; one derived from lanes/levels, read from an
 *    approximate value, or filled with a class default is "estimated" and says so on the feature.
 *  - Junctions are OSM nodes shared by two or more roads (see junctions.mjs), merged per real-world junction.
 *  - OSM multipolygon building relations are counted and skipped, never approximated.
 *  - Every feature that is skipped is counted in `stats`, so no data is dropped silently.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeProjection } from './projection.mjs';
import { clusterJunctions, collectNodeUses, findJunctionNodes } from './junctions.mjs';
import { cleanName, isOneway, layerOf, parseCount, parseMetres, SKIP_HIGHWAY } from './osm-tags.mjs';
import { isMain, isOverpassErrorRemark, parseArgs, parseJson } from './cli.mjs';
import { validateBuilt } from './validate-world.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const ROAD_WIDTH_DEFAULT = {
  motorway: 14, trunk: 14, primary: 14, secondary: 11, tertiary: 9, unclassified: 7, residential: 7,
  motorway_link: 7, trunk_link: 7, primary_link: 7, secondary_link: 7, tertiary_link: 6,
  service: 4, living_street: 6, pedestrian: 4, footway: 2, path: 1.5, cycleway: 2, steps: 2, track: 4,
};
/** building=* values that are not a building a person could walk past. */
const SKIP_BUILDING = new Set(['no', 'roof', 'construction', 'proposed', 'ruins', 'collapsed', 'demolished', 'planned']);
const LANE_WIDTH = 3.3;
const LEVEL_HEIGHT = 3.2;
const DEFAULT_BUILDING_HEIGHT = 9;
const MIN_BUILDING_AREA = 4; // m2
const MAX_TAG_EXAMPLES = 10;

const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const inside = (x, y, H) => Math.abs(x) <= H && Math.abs(y) <= H;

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

export function polygonArea(ring) {
  let a = 0;
  ring.forEach(([x, y], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    a += x * y2 - x2 * y;
  });
  return Math.abs(a) / 2;
}

/** Drops consecutive repeated points (they give zero-length segments that break road offsetting). */
export function dedupePoints(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

const pathLength = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/**
 * Describes what is wrong with an Overpass reply that cannot be built from, or null if it is usable.
 * Overpass answers HTTP 200 with a `remark` when a query times out or runs out of memory, and with no elements when the
 * box is empty; building an empty world from that would look like a successful run.
 */
export function overpassProblem(overpass) {
  if (!overpass || typeof overpass !== 'object' || !Array.isArray(overpass.elements)) return 'the file is not an Overpass JSON reply (no "elements" list)';
  if (isOverpassErrorRemark(overpass.remark)) return `Overpass reported a problem instead of data: ${overpass.remark}`;
  if (overpass.elements.length === 0) return 'the reply contains no elements (empty box, or the query failed)';
  return null;
}

export function validateParams(params) {
  const p = params ?? {};
  if (!(Math.abs(p.centerLat) <= 90) || !(Math.abs(p.centerLon) <= 180)) return 'params: centerLat/centerLon missing or out of range';
  if (!(p.halfSizeMetres > 0 && p.halfSizeMetres <= 2000)) return 'params: halfSizeMetres must be between 0 and 2000';
  return null;
}

/**
 * @param {{elements: any[]}} overpass raw Overpass JSON (out body geom)
 * @param {{centerLat:number, centerLon:number, halfSizeMetres:number}} params
 * @param {{retrievedUtc?:string, sha256?:string, endpoint?:string}} meta
 */
export function buildWorld(overpass, params, meta = {}) {
  const proj = makeProjection({ lat: params.centerLat, lon: params.centerLon });
  const H = params.halfSizeMetres;
  const P = (g) => { const p = proj.forward(g.lat, g.lon); return [round(p.x), round(p.y)]; };
  const stats = {
    roadWays: 0, roadParts: 0, roadWaysSkippedKind: 0, roadWaysIncompleteGeometry: 0, roadWaysOutside: 0, roadWaysAreas: 0, roadPartsDegenerate: 0,
    widthTag: 0, widthEstimated: 0,
    buildings: 0, buildingRelationsSkipped: 0, buildingNodesSkipped: 0, buildingsOutside: 0, buildingsTooSmall: 0,
    buildingsIncompleteGeometry: 0, buildingsOpenOrTooFewPoints: 0, buildingsWrongKind: 0, heightTag: 0, heightEstimated: 0,
    landmarks: 0, landmarksSkipped: 0, landmarksOutside: 0, junctionsOutside: 0,
    tagParseFailures: 0, tagParseExamples: [],
  };
  const tagFail = (where, tag, raw) => {
    stats.tagParseFailures++;
    if (stats.tagParseExamples.length < MAX_TAG_EXAMPLES) stats.tagParseExamples.push(`${where} ${tag}="${raw}"`);
  };
  /** Overpass can return null entries (or too few) when a way crosses the query box without `out geom` full geometry. */
  const projectGeometry = (e) => {
    if (!Array.isArray(e.geometry) || !Array.isArray(e.nodes) || e.geometry.length !== e.nodes.length) return null;
    if (e.geometry.some((g) => !g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon))) return null;
    return e.geometry.map(P);
  };

  function roadWidth(e) {
    const tags = e.tags;
    const w = parseMetres(tags.width);
    if (w && !w.unparseable) {
      return w.exact
        ? { width: w.value, confidence: 'verified', how: 'width tag' }
        : { width: w.value, confidence: 'estimated', how: `width tag is approximate ("${tags.width}")` };
    }
    if (w?.unparseable) tagFail(`way/${e.id}`, 'width', w.raw);
    const lanes = parseCount(tags.lanes);
    if (lanes && !lanes.unparseable) return { width: lanes.value * LANE_WIDTH, confidence: 'estimated', how: `${lanes.value} lane(s) x ${LANE_WIDTH} m` };
    if (lanes?.unparseable) tagFail(`way/${e.id}`, 'lanes', lanes.raw);
    let def = Object.hasOwn(ROAD_WIDTH_DEFAULT, tags.highway) ? ROAD_WIDTH_DEFAULT[tags.highway] : 6;
    if (isOneway(tags) && def > 9) def = 9; // one carriageway of a split road
    return { width: def, confidence: 'estimated', how: `default for highway=${tags.highway}` };
  }

  function buildingHeight(e) {
    const tags = e.tags;
    const h = parseMetres(tags.height);
    if (h && !h.unparseable) {
      return h.exact
        ? { height: h.value, confidence: 'verified', how: 'height tag' }
        : { height: h.value, confidence: 'estimated', how: `height tag is approximate ("${tags.height}")` };
    }
    if (h?.unparseable) tagFail(`way/${e.id}`, 'height', h.raw);
    const lv = parseCount(tags['building:levels']);
    if (lv && !lv.unparseable) return { height: lv.value * LEVEL_HEIGHT + 1, confidence: 'estimated', how: `${lv.value} level(s) x ${LEVEL_HEIGHT} m` };
    if (lv?.unparseable) tagFail(`way/${e.id}`, 'building:levels', lv.raw);
    return { height: DEFAULT_BUILDING_HEIGHT, confidence: 'estimated', how: 'default (no height or levels in OSM)' };
  }

  // Roads ---------------------------------------------------------------------------------------------------------
  const roads = [];
  const roadWays = []; // projected, full-length ways for junction detection (before clipping)
  for (const e of overpass.elements) {
    if (e.type !== 'way' || !e.tags?.highway) continue;
    if (SKIP_HIGHWAY.has(e.tags.highway)) { stats.roadWaysSkippedKind++; continue; } // proposed, under construction, a platform, a services area
    if (e.tags.area === 'yes') { stats.roadWaysAreas++; continue; } // a pedestrian plaza or car park outline, not a centreline
    stats.roadWays++;
    const pts = projectGeometry(e);
    if (!pts) { stats.roadWaysIncompleteGeometry++; continue; } // skip rather than guess
    const oneway = isOneway(e.tags);
    const name = cleanName(e.tags.name);
    roadWays.push({ id: e.id, name, highway: e.tags.highway, oneway, layer: layerOf(e.tags), roundabout: ['roundabout', 'circular'].includes(e.tags.junction), nodes: e.nodes, pts });
    const w = roadWidth(e);
    const closed = e.nodes.length > 3 && e.nodes[0] === e.nodes[e.nodes.length - 1];
    const whole = dedupePoints(pts);
    if (whole.length < 2) { stats.roadPartsDegenerate++; continue; } // every node at one position
    const parts = clipPolyline(whole, H).map(dedupePoints);
    if (parts.length === 0) { stats.roadWaysOutside++; continue; }
    parts.forEach((part, k) => {
      if (part.length < 2 || pathLength(part) < 0.01) { stats.roadPartsDegenerate++; return; }
      stats.roadParts++;
      if (w.confidence === 'verified') stats.widthTag++; else stats.widthEstimated++;
      const unclipped = whole.every(([x, y]) => inside(x, y, H));
      roads.push({
        id: `way/${e.id}${k ? `#${k}` : ''}`,
        name,
        highway: e.tags.highway,
        width: round(w.width, 2),
        widthConfidence: w.confidence,
        widthBasis: w.how,
        ...(oneway ? { oneway: true } : {}),
        ...(e.tags.bridge && e.tags.bridge !== 'no' ? { bridge: true } : {}),
        ...(e.tags.tunnel && e.tags.tunnel !== 'no' ? { tunnel: true } : {}),
        ...(closed && unclipped ? { closed: true } : {}),
        confidence: 'verified',
        sourceId: 'osm',
        osmId: `way/${e.id}`,
        points: part,
      });
    });
  }

  // Junctions -----------------------------------------------------------------------------------------------------
  const rawJunctions = findJunctionNodes(collectNodeUses(roadWays));
  const junctions = clusterJunctions(rawJunctions, { roadWays })
    .filter((c) => { const ok = inside(c.x, c.y, H); if (!ok) stats.junctionsOutside++; return ok; })
    .map((c) => ({
      id: `node/${c.nodes[0]}`,
      nodes: c.nodes.map((n) => `node/${n}`),
      x: round(c.x),
      y: round(c.y),
      roads: c.roads,
      sourceId: 'osm',
      confidence: 'verified',
    }))
    .sort((p, q) => p.x - q.x || p.y - q.y);

  // Buildings -----------------------------------------------------------------------------------------------------
  const buildings = [];
  for (const e of overpass.elements) {
    if (!e.tags?.building || e.tags.building === 'no') continue;
    if (e.type === 'relation') { stats.buildingRelationsSkipped++; continue; }
    if (e.type === 'node') { stats.buildingNodesSkipped++; continue; }
    if (e.type !== 'way') continue;
    if (SKIP_BUILDING.has(e.tags.building)) { stats.buildingsWrongKind++; continue; }
    const all = projectGeometry(e);
    if (!all) { stats.buildingsIncompleteGeometry++; continue; }
    const closed = e.nodes.length >= 4 && e.nodes[0] === e.nodes[e.nodes.length - 1];
    const ring = dedupePoints(closed ? all.slice(0, -1) : all);
    if (!closed || ring.length < 3) { stats.buildingsOpenOrTooFewPoints++; continue; }
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inside(cx, cy, H)) { stats.buildingsOutside++; continue; }
    // Real OSM has stray slivers and kiosks; a footprint under 4 m2 is not a building the grey-box can show.
    if (polygonArea(ring) < MIN_BUILDING_AREA) { stats.buildingsTooSmall++; continue; }
    const h = buildingHeight(e);
    stats.buildings++;
    if (h.confidence === 'verified') stats.heightTag++; else stats.heightEstimated++;
    buildings.push({
      id: `way/${e.id}`,
      name: cleanName(e.tags.name),
      height: round(h.height, 2),
      heightConfidence: h.confidence,
      heightBasis: h.how,
      confidence: 'verified',
      sourceId: 'osm',
      osmId: `way/${e.id}`,
      footprint: ring,
    });
  }

  // Landmarks -----------------------------------------------------------------------------------------------------
  const landmarks = [];
  for (const e of overpass.elements) {
    const t = e.tags;
    if (!t?.name || !(t.amenity || t.shop || t.tourism || t.office)) continue;
    let g = null;
    if (e.type === 'node' && Number.isFinite(e.lat) && Number.isFinite(e.lon)) g = { lat: e.lat, lon: e.lon };
    else if (Array.isArray(e.geometry) && e.geometry.length && e.geometry.every((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon))) {
      g = { lat: e.geometry.reduce((s, p) => s + p.lat, 0) / e.geometry.length, lon: e.geometry.reduce((s, p) => s + p.lon, 0) / e.geometry.length };
    } else if (e.center && Number.isFinite(e.center.lat) && Number.isFinite(e.center.lon)) g = e.center;
    if (!g) { stats.landmarksSkipped++; continue; }
    const [x, y] = P(g);
    if (!inside(x, y, H)) { stats.landmarksOutside++; continue; }
    stats.landmarks++;
    landmarks.push({ id: `${e.type}/${e.id}`, name: cleanName(t.name) ?? t.name, kind: t.amenity ?? t.shop ?? t.tourism ?? t.office, x, y, confidence: 'verified', sourceId: 'osm' });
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
      osmDataTimestamp: overpass.osm3s?.timestamp_osm_base,
    }],
    roads,
    buildings,
    landmarks,
    junctions,
  };
  return { world, stats };
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(2);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2), { values: ['in', 'params', 'out'], flags: ['no-publish'] });
  } catch (err) {
    fail(`${err.message}\nUsage: node tools/geo/build-world.mjs [--in <overpass.json>] [--params <window.params.json>] [--out <world.json>] [--no-publish]`);
  }
  const rawDir = `${ROOT}data/wuse2/raw/`;
  const inFile = args.in ?? `${rawDir}benchmark-window.json`;
  const paramsFile = args.params ?? inFile.replace(/\.json$/, '.params.json');
  const outFile = args.out ?? `${ROOT}data/wuse2/processed/world.json`;
  if (!existsSync(inFile) || !existsSync(paramsFile)) {
    console.error(`Missing input.\n  ${inFile}\n  ${paramsFile}\nRun: node tools/geo/fetch-overpass.mjs benchmark   (see data/wuse2/README.md)`);
    process.exit(1);
  }
  const bytes = readFileSync(inFile);
  const parse = (buf, f) => {
    try { return parseJson(buf, f); } catch (err) { return fail(err.message); }
  };
  const overpass = parse(bytes, inFile);
  const params = parse(readFileSync(paramsFile), paramsFile);
  const metaFile = inFile.replace(/\.json$/, '.meta.json');
  const meta = existsSync(metaFile) ? parse(readFileSync(metaFile), metaFile) : {};
  const warnings = [];

  const problem = overpassProblem(overpass) ?? validateParams(params);
  if (problem) fail(`Cannot build: ${problem}`);
  // The download and its params must describe the same window, or every coordinate is shifted without any error.
  if (typeof meta.query === 'string' && typeof params.bbox === 'string' && !meta.query.includes(params.bbox)) {
    fail(`Cannot build: ${paramsFile} describes a different window than the one downloaded (the query in ${metaFile} does not contain bbox ${params.bbox}). Download again, or use the params file written with this download.`);
  }

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (meta.sha256 && String(meta.sha256).toLowerCase() !== sha256) warnings.push(`the download's recorded sha256 (${String(meta.sha256).slice(0, 12)}...) does not match the file (${sha256.slice(0, 12)}...): it was changed after download`);
  if (!meta.retrievedUtc) warnings.push(`no ${metaFile}: retrieval date taken from the file's modified time`);
  const { world, stats } = buildWorld(overpass, params, {
    retrievedUtc: meta.retrievedUtc ?? statSync(inFile).mtime.toISOString(),
    sha256,
    endpoint: meta.endpoint,
  });

  const report = validateBuilt(world, params);
  if (world.roads.length === 0) report.errors.push('the world has no roads: the window is empty or every road was skipped (see the skip counters)');
  console.log(JSON.stringify(stats, null, 1));
  report.lines.forEach((l) => console.log(l));
  warnings.concat(report.warnings ?? []).forEach((w) => console.warn(`WARNING: ${w}`));
  if (report.errors.length) fail(`VALIDATION FAILED, nothing was written:\n - ${report.errors.join('\n - ')}`);

  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(world));
  console.log(`\nWrote ${outFile}`);
  if (args['no-publish']) return console.log('Not published (--no-publish).');
  const pub = `${ROOT}apps/client/public/greybox/world.json`;
  mkdirSync(dirname(pub), { recursive: true });
  copyFileSync(outFile, pub);
  console.log(`Copied to ${pub}. Open http://localhost:5173/?greybox`);
}

if (isMain(import.meta.url)) main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
