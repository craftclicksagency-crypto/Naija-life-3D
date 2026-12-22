/**
 * Builds the geographic grey-box dataset for the benchmark segment and runs the validation
 * checks. Inputs: data/geo/raw (fetch-osm, fetch-dem, fetch-heights, fetch-imagery).
 *
 * Usage: node tools/geo/build-benchmark.mjs
 * Outputs:
 *  - apps/client/src/world/wuse2/geo/wuse2-benchmark.json   grey-box data in NL-WUSE2-TM world metres
 *  - data/geo/validation.json                        machine-readable validation results
 *
 * Nothing is invented: road widths are not in the data, so roads are centrelines only;
 * buildings without a height source keep height = null ("unknown"); real business names are
 * not copied into the game data.
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { BENCHMARK, DATA, MANIFEST, OUT, RAW, ROOT, TILE, rel } from './lib.mjs';
import { TILES } from './tiles.mjs';
import { NL_WUSE2_TM, geoToGrid } from '../../packages/shared/src/geo.ts';
import { shareInside, wuse2Ring } from './wuse2-boundary.mjs';

const UTM32N = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).datasets;
const osm = read('osm-benchmark.json').elements;
const dem = read('dem-benchmark.json');
// Wuse II Stage C.1: a road-only section (tiles.mjs roadsOnly) has no height or footprint inputs; its OSM buildings
// are counted and deferred (not drawn), so the road network can be completed before the buildings are added
const ROADS_ONLY = !!TILE?.roadsOnly;
// The Stage C.3 squares (wuse2-sq…) were built road-only with the segment test and the neighbours' road ways below; those that
// now draw their buildings (21 Dec 2026) keep the same road rule, so their roads and junctions do not change.
const SQUARE_ROADS = ROADS_ONLY || /^wuse2-sq/.test(TILE?.id ?? '');
const heights = new Map(ROADS_ONLY ? [] : read('building-heights.json').results.map((r) => [r.osmId, r]));
const hWin = ROADS_ONLY ? null : read('heights-window.json');

const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));
const ways = osm.filter((e) => e.type === 'way');
// Road-only squares (Stage C.3): the OSM API returns only ways with a node inside the requested box, so a way whose
// segment merely cuts a corner of the square is missing from its own download. Add the road ways (and their nodes) of
// the neighbouring squares' downloads, each way once; the segment test below decides whether they cross this square.
const roadWays = ways.slice();
if (SQUARE_ROADS) {
  const have = new Set(ways.map((w) => w.id));
  for (const t of [{ id: 'window', offset: [0, 0] }, ...Object.values(TILES)]) {
    if (t.id === TILE.id || Math.max(Math.abs(t.offset[0] - TILE.offset[0]), Math.abs(t.offset[1] - TILE.offset[1])) !== 1) continue;
    const f = t.id === 'window' ? path.join(ROOT, 'data/geo/raw/osm-benchmark.json') : path.join(ROOT, 'data/geo/tiles', t.id, 'raw/osm-benchmark.json');
    if (!fs.existsSync(f)) continue;
    const els = JSON.parse(fs.readFileSync(f, 'utf8')).elements;
    for (const n of els) if (n.type === 'node' && !nodes.has(n.id)) nodes.set(n.id, n);
    for (const w of els) if (w.type === 'way' && w.tags?.highway && !have.has(w.id)) { have.add(w.id); roadWays.push(w); }
  }
}
const W = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [Math.round(g.e * 100) / 100, Math.round(-g.n * 100) / 100]; }; // [x, z]
const centre = geoToGrid(BENCHMARK.centre);
const HALF = BENCHMARK.halfSize;
const near = ([x, z]) => Math.abs(x - centre.e) <= HALF && Math.abs(-z - centre.n) <= HALF;
/** Does segment a→b cross the square (Liang–Barsky on the box |x − e| ≤ HALF, |−z − n| ≤ HALF)? */
const crossesSquare = (a, b) => {
  const x0 = centre.e - HALF, x1 = centre.e + HALF, z0 = -(centre.n + HALF), z1 = -(centre.n - HALF);
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dz = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dz, a[1] - z0], [dz, z1 - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p; if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 <= t1;
};

// ---------------------------------------------------------------- terrain (DEM, bilinear)
// Copernicus DEM is a surface model (it includes roofs and tree canopy at 30 m). A 3×3 minimum
// filter gives a rough bare-ground approximation, labelled as such.
const rawElev = dem.elevations.slice();
dem.elevations = rawElev.map((_, k) => {
  const x = k % dem.width, y = Math.floor(k / dem.width);
  let m = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < dem.width && yy < dem.height) m = Math.min(m, rawElev[yy * dem.width + xx]); }
  return m;
});
const demAt = (lat, lon) => {
  const fx = (lon - dem.lon0) / dem.dLon, fy = (lat - dem.lat0) / dem.dLat;
  const x0 = Math.max(0, Math.min(dem.width - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(dem.height - 2, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
  const e = (x, y) => dem.elevations[y * dem.width + x];
  return (e(x0, y0) * (1 - tx) + e(x0 + 1, y0) * tx) * (1 - ty) + (e(x0, y0 + 1) * (1 - tx) + e(x0 + 1, y0 + 1) * tx) * ty;
};
// a tile shares the Wuse II vertical reference (heights are relative to it), so terrain meets at the seams
const wuse2Grey = path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json');
const wuse2Ids = new Set(TILE ? JSON.parse(fs.readFileSync(wuse2Grey, 'utf8')).buildings.map((b) => b.osmId) : []);
const refElevation = TILE ? JSON.parse(fs.readFileSync(wuse2Grey, 'utf8')).grid.referenceElevation : Math.round(demAt(BENCHMARK.centre.lat, BENCHMARK.centre.lon) * 100) / 100;
const STEP = 30;
const s2 = read('s2-benchmark.json');
const terrain = { step: STEP, origin: [centre.e - HALF, -(centre.n + HALF)], size: Math.round((2 * HALF) / STEP) + 1, heights: [], status: 'approximate (30 m surface model, 3×3 minimum filter)', imageryUV: [] };
for (let j = 0; j < terrain.size; j++)
  for (let i = 0; i < terrain.size; i++) {
    const e = centre.e - HALF + i * STEP, n = centre.n + HALF - j * STEP;
    const [lon, lat] = proj4(NL_WUSE2_TM.proj4, 'WGS84', [e, n]);
    terrain.heights.push(Math.round((demAt(lat, lon) - refElevation) * 100) / 100);
    // Exact imagery UV for this vertex (UTM 32N image → local grid; avoids the ~0.25° grid rotation error).
    const [ue, un] = proj4('WGS84', UTM32N, [lon, lat]);
    terrain.imageryUV.push(Math.round(((ue - s2.originE) / (s2.res * s2.width)) * 1e5) / 1e5, Math.round((1 - (s2.originN - un) / (s2.res * s2.height)) * 1e5) / 1e5);
  }

// ---------------------------------------------------------------- roads (centrelines only)
const ROAD = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service)(_link)?$/;
const verifiedNames = new Set(['Aminu Kano Crescent']); // names confirmed by independent permitted sources (report §5)
const roads = roadWays
  .filter((w) => ROAD.test(w.tags?.highway ?? ''))
  .map((w) => {
    const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean);
    return {
      osmId: w.id,
      name: w.tags.name ?? null,
      highway: w.tags.highway,
      lanes: w.tags.lanes ? Number(w.tags.lanes) : null,
      oneway: w.tags.oneway === 'yes',
      points: pts.map((p) => W(p.lat, p.lon)),
      nodeIds: w.nodes,
      nameStatus: w.tags.name ? (verifiedNames.has(w.tags.name) ? 'verified' : 'approximate') : 'unknown',
      geometryStatus: 'approximate', // OSM only; see the imagery overlay check
      width: null, // not in any open dataset: requires survey
    };
  })
  // a way belongs to the square if any of its segments crosses it (Stage C.3: a long segment can cut a corner of the
  // square with no vertex inside; before, such a way was routed there but not surfaced). Road-only squares use the
  // segment test; the older tiles with buildings keep the vertex test their data was built with.
  .filter((r) => r.points.some(near) || (SQUARE_ROADS && r.points.some((p, i) => i > 0 && crossesSquare(r.points[i - 1], p))));

// Stage C.2 connector squares hold only the roads needed to join Wuse II to its arterials: the arterial classes, the
// ways that lie mostly inside the Wuse II boundary (OSM relation 12200353), and the ways on a verified OSM connection
// listed in data/geo/connector-ways.json (tools/geo/connector-ways.ts), and the ways another built tile already holds
// (they run on into the square; the route network and the map hold them whole, so the road surface must too).
// Everything else stays mapped-only.
const ARTERIAL = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/;
let connector = null;
if (TILE?.connector) {
  const ring = wuse2Ring();
  const cwFile = path.join(ROOT, 'data/geo/connector-ways.json');
  const listed = new Map(fs.existsSync(cwFile) ? JSON.parse(fs.readFileSync(cwFile, 'utf8')).ways.map((w) => [w.osmId, w.reason]) : []);
  const sectionIds = new Set(JSON.parse(fs.readFileSync(wuse2Grey, 'utf8')).roads.map((r) => r.osmId));
  for (const t of Object.values(TILES)) {
    const f = path.join(ROOT, 'apps/client/public/geo/tiles', t.id, 'tile.json');
    // (Stage C.3: any other built tile, connectors included: a road one connector keeps that runs on into the next must be
    // surfaced there too; build-connectors repeats until no connector changes)
    if (t.id !== TILE.id && fs.existsSync(f)) for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).roads) sectionIds.add(r.osmId);
  }
  const why = (r) => (ARTERIAL.test(r.highway) ? 'arterial' : listed.has(r.osmId) ? 'connection' : sectionIds.has(r.osmId) ? 'section-road' : shareInside(r.points, ring) >= 0.5 ? 'inside-wuse2' : null);
  const kept = { arterial: 0, connection: 0, 'section-road': 0, 'inside-wuse2': 0 }, dropped = [];
  for (let i = roads.length - 1; i >= 0; i--) {
    const k = why(roads[i]);
    if (k) kept[k]++;
    else dropped.push(roads.splice(i, 1)[0]);
  }
  connector = { rule: 'arterial class, or listed in data/geo/connector-ways.json, or held by a full built section, or >= 50 % inside the Wuse II boundary', kept, mappedOnly: dropped.map((r) => ({ osmId: r.osmId, name: r.name, highway: r.highway })) };
  console.log('connector filter:', JSON.stringify(kept), 'mapped-only', dropped.length);
}

// Junctions: nodes shared by Aminu Kano Crescent and another named road.
const akc = roads.filter((r) => r.name === 'Aminu Kano Crescent');
const akcNodes = new Set(akc.flatMap((r) => r.nodeIds));
const junctions = [];
for (const r of roads) {
  if (r.name === 'Aminu Kano Crescent' || !r.name) continue;
  for (const id of r.nodeIds)
    if (akcNodes.has(id)) {
      const n = nodes.get(id);
      junctions.push({ osmNode: id, with: r.name, withHighway: r.highway, lat: n.lat, lon: n.lon, world: W(n.lat, n.lon) });
    }
}

// Direction check (Nigeria drives on the right): on a divided road, the opposite carriageway
// must lie to the LEFT of the direction of travel.
const segDist = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return [a[0] + t * dx, a[1] + t * dz]; };
const directionChecks = [];
for (const r of akc.filter((x) => x.oneway)) {
  const others = akc.filter((x) => x.oneway && x !== r);
  let pass = 0, fail = 0;
  for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1], b = r.points[i];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best = null, bd = Infinity;
    for (const o of others) for (let k = 1; k < o.points.length; k++) { const q = segDist(mid, o.points[k - 1], o.points[k]); const d = Math.hypot(q[0] - mid[0], q[1] - mid[1]); if (d < bd) { bd = d; best = q; } }
    if (!best || bd > 40) continue;
    // East/north frame: east = x, north = -z. Left of travel = positive cross product.
    const dE = b[0] - a[0], dN = -(b[1] - a[1]);
    const oE = best[0] - mid[0], oN = -(best[1] - mid[1]);
    if (dE * oN - dN * oE > 0) pass++; else fail++;
  }
  if (pass + fail) directionChecks.push({ osmId: r.osmId, segmentsChecked: pass + fail, oppositeOnLeft: pass, oppositeOnRight: fail });
}

// ---------------------------------------------------------------- buildings
const toUtmPx = ROADS_ONLY ? null : (lat, lon) => { const [e, n] = proj4('WGS84', UTM32N, [lon, lat]); return [(e - hWin.originE) / hWin.res, (hWin.originN - n) / hWin.res]; };
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const covered = ROADS_ONLY ? null : new Uint8Array(hWin.width * hWin.height);
let deferredBuildings = 0;
const buildings = [];
let levelPairs = [];
for (const w of ways.filter((x) => x.tags?.building)) {
  const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean);
  if (pts.length < 4) continue;
  const footprint = pts.slice(0, -1).map((p) => W(p.lat, p.lon));
  if (!footprint.some(near)) continue;
  // a building on the seam with Wuse II is already in its data (one copy only)
  if (wuse2Ids.has(w.id)) continue;
  if (ROADS_ONLY) { deferredBuildings++; continue; }
  // Mark covered raster pixels (for the "seen by the height model but not mapped" check).
  const px = pts.map((p) => toUtmPx(p.lat, p.lon));
  const xs = px.map((p) => p[0]), ys = px.map((p) => p[1]);
  for (let r = Math.max(0, Math.floor(Math.min(...ys))); r <= Math.min(hWin.height - 1, Math.ceil(Math.max(...ys))); r++)
    for (let c = Math.max(0, Math.floor(Math.min(...xs))); c <= Math.min(hWin.width - 1, Math.ceil(Math.max(...xs))); c++) if (inPoly(c + 0.5, r + 0.5, px)) covered[r * hWin.width + c] = 1;
  const t = w.tags;
  const est = heights.get(w.id);
  let height = null, heightSource = 'unknown', heightStatus = 'unknown';
  if (t.height && !Number.isNaN(parseFloat(t.height))) { height = parseFloat(t.height); heightSource = 'osm:height'; heightStatus = 'approximate'; }
  else if (t['building:levels']) { height = Number(t['building:levels']) * 3.2; heightSource = 'osm:building:levels × 3.2 m'; heightStatus = 'approximate'; }
  else if (est?.heightMedian) { height = est.heightMedian; heightSource = 'open-buildings-2023 (median)'; heightStatus = 'approximate'; }
  if (t['building:levels'] && est?.heightMedian) levelPairs.push({ osmId: w.id, levels: Number(t['building:levels']), estimate: est.heightMedian });
  buildings.push({
    osmId: w.id,
    footprint,
    footprintSource: t.source ? `osm (${t.source})` : 'osm',
    footprintStatus: 'approximate', // OSM only; matched to the height model below
    height,
    heightSource,
    heightStatus,
    heightModelDetected: est ? est.detectedFraction : null,
    kind: t.building !== 'yes' ? t.building : null, // building type only; no business names
    base: Math.round((demAt(pts[0].lat, pts[0].lon) - refElevation) * 100) / 100,
  });
}
// ---------------------------------------------------------------- independent verification (GEO-2)
// Microsoft Global ML footprints (high-resolution imagery) are evidence only: they confirm OSM
// footprints but never replace or move them. OSM footprints imported from an earlier Microsoft
// release are not independent of it, so for those only the height raster (sampled with the
// measured raster shift, see estimate-heights.mjs) counts as confirmation.
const msRaw = fs.existsSync(path.join(RAW, 'ms-footprints.json')) ? read('ms-footprints.json').footprints : [];
const msWorld = msRaw.map((f) => f.ring.map(([lon, lat]) => W(lat, lon)));
const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(s) / 2; };
const ringCentre = (r) => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];
const msInfo = msWorld.map((r) => ({ c: ringCentre(r), a: ringArea(r) }));
for (const b of buildings) {
  const [cx, cz] = ringCentre(b.footprint), a = ringArea(b.footprint);
  const msMatch = msInfo.some((m) => Math.hypot(m.c[0] - cx, m.c[1] - cz) <= 3 && m.a > a * 0.5 && m.a < a * 2);
  const msIndependent = !/microsoft/i.test(b.footprintSource);
  const rasterOk = (b.heightModelDetected ?? 0) >= 0.5;
  b.confirmedBy = [...(msMatch && msIndependent ? ['microsoft-ml-2026'] : []), ...(rasterOk ? ['open-buildings-2.5d-2023 (shift-corrected)'] : [])];
  b.footprintStatus = b.confirmedBy.length ? 'verified' : 'approximate';
}

// Road corridor: Aminu Kano Crescent centrelines should cross no building in the high-resolution
// evidence. (No open, independent high-resolution road dataset was found: road geometry stays
// "approximate".)
const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
let roadSamples = 0, onMs = 0, minClear = Infinity;
for (const r of akc)
  for (let k = 1; k < r.points.length; k++) {
    const [ax, az] = r.points[k - 1], [bx, bz] = r.points[k];
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += 1) {
      const x = ax + ((bx - ax) * s) / L, z = az + ((bz - az) * s) / L;
      if (!near([x, z])) continue;
      roadSamples++;
      if (msWorld.some((ring) => inRing(x, z, ring))) onMs++;
      for (const ring of msWorld) for (const p of ring) minClear = Math.min(minClear, Math.hypot(p[0] - x, p[1] - z));
    }
  }
const roadCorridor = { samples: roadSamples, onMicrosoftBuildingPct: Math.round((onMs / Math.max(1, roadSamples)) * 1000) / 10, minDistanceToMicrosoftBuildingVertexM: Math.round(minClear * 10) / 10 };
console.log('Aminu Kano Crescent centreline vs high-resolution building evidence:', JSON.stringify(roadCorridor));

// Alignment summary from tools/geo/align.mjs (run before this script).
const alignFile = path.join(DATA, 'alignment.json');
const alignment = fs.existsSync(alignFile) ? JSON.parse(fs.readFileSync(alignFile, 'utf8')) : null;
const heightsMeta = ROADS_ONLY ? { rasterShift: null } : read('building-heights.json');

// ---------------------------------------------------------------- outputs
const datasets = Object.values(manifest).map((d) => ({ id: d.id, name: d.name, licence: d.licence, attribution: d.attribution, retrieved: d.retrieved }));
const grey = {
  benchmark: BENCHMARK,
  grid: { ...NL_WUSE2_TM, referenceElevation: refElevation },
  generated: new Date().toISOString(),
  note: 'Geographic grey-box. Verified / approximate / unknown status on every item. Roads are centrelines only (widths unknown). No real business names.',
  datasets,
  terrain,
  ...(ROADS_ONLY ? { roadsOnly: true, deferredBuildings, note2: 'Road-only section (Wuse II Stage C.1): OSM buildings counted in deferredBuildings, not drawn yet.' } : {}),
  ...(connector ? { connector } : {}),
  roads: roads.map(({ nodeIds, ...r }) => r),
  junctions,
  buildings,
  // Evidence only (never used for geometry): Microsoft ML footprints, drawn as outlines.
  evidence: { microsoftFootprints: msWorld.filter((r) => r.some(near)) },
};
const outDir = OUT.dir;
fs.mkdirSync(outDir, { recursive: true });
// Imagery for the alignment overlay (Copernicus Sentinel data; attribution in datasets).
fs.copyFileSync(path.join(RAW, 's2-benchmark.png'), path.join(outDir, OUT.imagery));
grey.imagery = { file: OUT.imagery, scene: s2.scene, datetime: s2.datetime, resolutionM: s2.res };
fs.writeFileSync(path.join(outDir, OUT.grey), JSON.stringify(grey));
const count = (arr, k, v) => arr.filter((x) => x[k] === v).length;
const validation = {
  generated: grey.generated,
  grid: NL_WUSE2_TM.name,
  referenceElevation: refElevation,
  roads: { inWindow: roads.length, named: roads.filter((r) => r.name).length, withLanes: roads.filter((r) => r.lanes).length, withWidth: 0, aminuKanoWays: akc.length },
  junctions: junctions.map(({ osmNode, with: w, withHighway, lat, lon }) => ({ osmNode, with: w, withHighway, lat, lon })),
  expectedJunctionsFound: { 'Alexandria Crescent': junctions.some((j) => j.with === 'Alexandria Crescent'), 'Monrovia Street': junctions.some((j) => j.with === 'Monrovia Street') },
  directionChecks,
  alignment: alignment && {
    source: 'data/geo/alignment.json (tools/geo/align.mjs)',
    rasterShiftSearch: alignment.rasterShiftSearch.map(({ from, to, shiftEastM, shiftNorthM, iouAtZero, iouAtBest }) => ({ from, to, shiftEastM, shiftNorthM, iouAtZero, iouAtBest })),
    buildingMatches: alignment.buildingMatches,
    heightRasterShiftApplied: heightsMeta.rasterShift,
  },
  roadCorridor,
  buildings: {
    inWindow: buildings.length,
    deferredRoadOnly: deferredBuildings,
    footprintVerified: count(buildings, 'footprintStatus', 'verified'),
    confirmedByMicrosoftHandTracedOnly: buildings.filter((b) => b.confirmedBy.includes('microsoft-ml-2026')).length,
    confirmedByHeightRaster: buildings.filter((b) => b.confirmedBy.some((c) => c.startsWith('open-buildings'))).length,
    heightFrom: { osmHeight: buildings.filter((b) => b.heightSource === 'osm:height').length, osmLevels: buildings.filter((b) => b.heightSource.startsWith('osm:building:levels')).length, openBuildings: buildings.filter((b) => b.heightSource.startsWith('open-buildings')).length, unknown: count(buildings, 'heightSource', 'unknown') },
    levelsVsModel: levelPairs,
    coverage: alignment?.coverage ?? null,
  },
  terrain: { gridStepM: STEP, rangeM: [Math.min(...terrain.heights), Math.max(...terrain.heights)] },
};
fs.writeFileSync(path.join(DATA, 'validation.json'), JSON.stringify(validation, null, 2) + '\n');
console.log(JSON.stringify(validation, null, 1).slice(0, 3000));
console.log(`grey-box data → ${rel(path.join(outDir, OUT.grey))} (${Math.round(fs.statSync(path.join(outDir, OUT.grey)).size / 1024)} KB)`);
