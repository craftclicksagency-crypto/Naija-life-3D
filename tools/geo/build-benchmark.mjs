/**
 * Builds the geographic grey-box dataset for the benchmark segment and runs the validation
 * checks. Inputs: data/geo/raw (fetch-osm, fetch-dem, fetch-heights, fetch-imagery).
 *
 * Usage: node tools/geo/build-benchmark.mjs
 * Outputs:
 *  - apps/client/src/dev/geo/wuse2-benchmark.json   grey-box data in NL-WUSE2-TM world metres
 *  - data/geo/validation.json                        machine-readable validation results
 *
 * Nothing is invented: road widths are not in the data, so roads are centrelines only;
 * buildings without a height source keep height = null ("unknown"); real business names are
 * not copied into the game data.
 */
import fs from 'node:fs';
import path from 'node:path';
import proj4 from 'proj4';
import { BENCHMARK, RAW, ROOT, rel } from './lib.mjs';
import { NL_WUSE2_TM, geoToGrid } from '../../packages/shared/src/geo.ts';

const UTM32N = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const read = (f) => JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/geo/manifest.json'), 'utf8')).datasets;
const osm = read('osm-benchmark.json').elements;
const dem = read('dem-benchmark.json');
const heights = new Map(read('building-heights.json').results.map((r) => [r.osmId, r]));
const hWin = read('heights-window.json');
const hBin = fs.readFileSync(path.join(RAW, 'heights-window.bin'));
const presence = new Float32Array(hBin.buffer, hBin.byteOffset, hWin.width * hWin.height);

const nodes = new Map(osm.filter((e) => e.type === 'node').map((n) => [n.id, n]));
const ways = osm.filter((e) => e.type === 'way');
const W = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [Math.round(g.e * 100) / 100, Math.round(-g.n * 100) / 100]; }; // [x, z]
const centre = geoToGrid(BENCHMARK.centre);
const HALF = BENCHMARK.halfSize;
const near = ([x, z]) => Math.abs(x - centre.e) <= HALF && Math.abs(-z - centre.n) <= HALF;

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
const refElevation = Math.round(demAt(BENCHMARK.centre.lat, BENCHMARK.centre.lon) * 100) / 100;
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
const roads = ways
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
  .filter((r) => r.points.some(near));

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
const toUtmPx = (lat, lon) => { const [e, n] = proj4('WGS84', UTM32N, [lon, lat]); return [(e - hWin.originE) / hWin.res, (hWin.originN - n) / hWin.res]; };
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const covered = new Uint8Array(hWin.width * hWin.height);
const buildings = [];
let levelPairs = [];
for (const w of ways.filter((x) => x.tags?.building)) {
  const pts = w.nodes.map((id) => nodes.get(id)).filter(Boolean);
  if (pts.length < 4) continue;
  const footprint = pts.slice(0, -1).map((p) => W(p.lat, p.lon));
  if (!footprint.some(near)) continue;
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
// Footprints confirmed by the independent height model (≥ 50% of the footprint detected).
for (const b of buildings) if ((b.heightModelDetected ?? 0) >= 0.5) b.footprintStatus = 'verified';

// Building pixels the height model sees that no OSM footprint covers (possible unmapped buildings).
let unmappedPx = 0, modelPx = 0;
for (let i = 0; i < presence.length; i++) if (presence[i] >= 0.5) { modelPx++; if (!covered[i]) unmappedPx++; }

// Alignment of OSM footprints against the independent satellite-derived building map: shift the
// OSM mask by up to ±12 m (1 m steps, on a 1 m grid) and find where the two overlap best (IoU).
// A best shift near (0, 0) means the OSM geometry is registered to the imagery-derived data.
const G = 2; // 0.5 m pixels → 1 m cells
const gw = Math.floor(hWin.width / G), gh = Math.floor(hWin.height / G);
const osmM = new Uint8Array(gw * gh), modM = new Uint8Array(gw * gh);
for (let y = 0; y < gh; y++)
  for (let x = 0; x < gw; x++) {
    let o = 0, m = 0;
    for (let dy = 0; dy < G; dy++) for (let dx = 0; dx < G; dx++) { const i = (y * G + dy) * hWin.width + x * G + dx; o += covered[i]; m += presence[i] >= 0.5 ? 1 : 0; }
    osmM[y * gw + x] = o >= 2 ? 1 : 0;
    modM[y * gw + x] = m >= 2 ? 1 : 0;
  }
const iou = (sx, sy) => {
  let inter = 0, uni = 0;
  for (let y = 12; y < gh - 12; y++)
    for (let x = 12; x < gw - 12; x++) {
      const a = osmM[(y - sy) * gw + (x - sx)], b = modM[y * gw + x];
      if (a & b) inter++;
      if (a | b) uni++;
    }
  return uni ? inter / uni : 0;
};
let best = { sx: 0, sy: 0, v: -1 };
for (let sy = -12; sy <= 12; sy++) for (let sx = -12; sx <= 12; sx++) { const v = iou(sx, sy); if (v > best.v) best = { sx, sy, v }; }
const alignment = { iouAtZeroShift: Math.round(iou(0, 0) * 1000) / 1000, bestShiftEastM: best.sx, bestShiftNorthM: -best.sy, iouAtBestShift: Math.round(best.v * 1000) / 1000, searchRangeM: 12, gridM: 1 };
console.log('footprint alignment vs height model:', JSON.stringify(alignment));

// Road corridor check: Aminu Kano Crescent centrelines should run over building-free ground.
let roadSamples = 0, roadOnBuilding = 0;
for (const r of akc)
  for (let k = 1; k < r.points.length; k++) {
    const [ax, az] = r.points[k - 1], [bx, bz] = r.points[k];
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += 1) {
      const x = ax + ((bx - ax) * s) / L, z = az + ((bz - az) * s) / L;
      const [lon, lat] = proj4(NL_WUSE2_TM.proj4, 'WGS84', [x, -z]);
      const [c, rr] = toUtmPx(lat, lon).map(Math.floor);
      if (c < 0 || rr < 0 || c >= hWin.width || rr >= hWin.height) continue;
      roadSamples++;
      if (presence[rr * hWin.width + c] >= 0.5) roadOnBuilding++;
    }
  }
const roadCorridor = { samples: roadSamples, onDetectedBuildingPct: Math.round((roadOnBuilding / Math.max(1, roadSamples)) * 1000) / 10 };
console.log('Aminu Kano Crescent centreline over detected buildings:', JSON.stringify(roadCorridor));

// ---------------------------------------------------------------- outputs
const datasets = Object.values(manifest).map((d) => ({ id: d.id, name: d.name, licence: d.licence, attribution: d.attribution, retrieved: d.retrieved }));
const grey = {
  benchmark: BENCHMARK,
  grid: { ...NL_WUSE2_TM, referenceElevation: refElevation },
  generated: new Date().toISOString(),
  note: 'Geographic grey-box. Verified / approximate / unknown status on every item. Roads are centrelines only (widths unknown). No real business names.',
  datasets,
  terrain,
  roads: roads.map(({ nodeIds, ...r }) => r),
  junctions,
  buildings,
};
const outDir = path.join(ROOT, 'apps/client/src/dev/geo');
fs.mkdirSync(outDir, { recursive: true });
// Imagery for the alignment overlay (Copernicus Sentinel data; attribution in datasets).
fs.copyFileSync(path.join(RAW, 's2-benchmark.png'), path.join(outDir, 's2-benchmark.png'));
grey.imagery = { file: 's2-benchmark.png', scene: s2.scene, datetime: s2.datetime, resolutionM: s2.res };
fs.writeFileSync(path.join(outDir, 'wuse2-benchmark.json'), JSON.stringify(grey));
const count = (arr, k, v) => arr.filter((x) => x[k] === v).length;
const validation = {
  generated: grey.generated,
  grid: NL_WUSE2_TM.name,
  referenceElevation: refElevation,
  roads: { inWindow: roads.length, named: roads.filter((r) => r.name).length, withLanes: roads.filter((r) => r.lanes).length, withWidth: 0, aminuKanoWays: akc.length },
  junctions: junctions.map(({ osmNode, with: w, withHighway, lat, lon }) => ({ osmNode, with: w, withHighway, lat, lon })),
  expectedJunctionsFound: { 'Alexandria Crescent': junctions.some((j) => j.with === 'Alexandria Crescent'), 'Monrovia Street': junctions.some((j) => j.with === 'Monrovia Street') },
  directionChecks,
  alignment,
  roadCorridor,
  buildings: {
    inWindow: buildings.length,
    footprintVerifiedByHeightModel: count(buildings, 'footprintStatus', 'verified'),
    heightFrom: { osmHeight: buildings.filter((b) => b.heightSource === 'osm:height').length, osmLevels: buildings.filter((b) => b.heightSource.startsWith('osm:building:levels')).length, openBuildings: buildings.filter((b) => b.heightSource.startsWith('open-buildings')).length, unknown: count(buildings, 'heightSource', 'unknown') },
    levelsVsModel: levelPairs,
    modelBuildingAreaM2: Math.round(modelPx * hWin.res * hWin.res),
    modelAreaOutsideOsmFootprintsM2: Math.round(unmappedPx * hWin.res * hWin.res),
  },
  terrain: { gridStepM: STEP, rangeM: [Math.min(...terrain.heights), Math.max(...terrain.heights)] },
};
fs.writeFileSync(path.join(ROOT, 'data/geo/validation.json'), JSON.stringify(validation, null, 2) + '\n');
console.log(JSON.stringify(validation, null, 1).slice(0, 3000));
console.log(`grey-box data → ${rel(path.join(outDir, 'wuse2-benchmark.json'))} (${Math.round(fs.statSync(path.join(outDir, 'wuse2-benchmark.json')).size / 1024)} KB)`);
