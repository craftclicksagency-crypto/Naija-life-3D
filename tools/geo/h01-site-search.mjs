/**
 * H01 (Abuja Estate relocation master plan): search for unbuilt land just outside Wuse II for the fictional starter
 * community, from the OpenStreetMap download that the Wuse II pipeline already uses (data/geo/raw/osm-wuse2-full.json,
 * ODbL; bbox ≈ 330 m beyond the district on every side). Planning evidence only: nothing in the game reads it.
 *
 * A 5 m grid over the download, in the game's world frame (NL-WUSE2-TM, x = east, z = −north). A cell is blocked by:
 *   - the Wuse II district itself (OSM relation 12200353);
 *   - any OSM building (+ 8 m clearance);
 *   - roads, buffered by class (motorway/trunk 45 m, primary 28 m, secondary 18 m, tertiary 12 m, others 7 m);
 *   - waterways (rivers 40 m, streams 30 m: floodplain and riparian setback) and water bodies;
 *   - parks, pitches, pools, places of worship, schools, hospitals and every other amenity area, forest, and the
 *     built-up land uses (residential, commercial, retail, industrial, construction, religious, military).
 * Grass, greenfield, brownfield, scrub and untagged land stay available. OSM building coverage outside the
 * district is incomplete, so every candidate must also be checked against independent footprints (see
 * h01-verify-site.mjs) and imagery before it is used.
 *
 * Usage: node tools/geo/h01-site-search.mjs
 * Output: docs/abuja/h01/site-search.json, docs/abuja/h01/site-search.png (blocked = grey, Wuse II = blue tint,
 * candidates = numbered orange).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { wuse2Ring, inRing } from './wuse2-boundary.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

const OUT_DIR = path.join(ROOT, 'docs/abuja/h01');
const CELL = 5;
const SITE_M = 150; // square plot for the starter community: the 103 m slum model, perimeter lanes and a ~30 m street frontage (home, shop, restaurant)
const { els, bbox: { south: s, west: w, north: n, east: e }, sources } = loadH01Osm();
const xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const c00 = xy(s, w), c11 = xy(n, e);
const X0 = Math.min(c00[0], c11[0]), X1 = Math.max(c00[0], c11[0]), Z0 = Math.min(c00[1], c11[1]), Z1 = Math.max(c00[1], c11[1]);
const W = Math.ceil((X1 - X0) / CELL), H = Math.ceil((Z1 - Z0) / CELL);
// 0 free, 1 Wuse II, 2 building, 3 road, 4 water, 5 protected / institution / built-up land use, 6 outside the data
const grid = new Uint8Array(W * H);
const ring = wuse2Ring();
const cx = (i) => X0 + (i + 0.5) * CELL, cz = (j) => Z0 + (j + 0.5) * CELL;
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (inRing(cx(i), cz(j), ring)) grid[j * W + i] = 1;

const geom = (el) => (el.geometry ?? []).map((g) => xy(g.lat, g.lon));
const mark = (i, j, v) => { if (i < 0 || j < 0 || i >= W || j >= H) return; const k = j * W + i; if (grid[k] === 0 || (grid[k] > v && grid[k] !== 1)) grid[k] = v; };
function bufferLine(pts, r, v) {
  for (let p = 1; p < pts.length; p++) {
    const [ax, az] = pts[p - 1], [bx, bz] = pts[p];
    const i0 = Math.floor((Math.min(ax, bx) - r - X0) / CELL), i1 = Math.ceil((Math.max(ax, bx) + r - X0) / CELL);
    const j0 = Math.floor((Math.min(az, bz) - r - Z0) / CELL), j1 = Math.ceil((Math.max(az, bz) + r - Z0) / CELL);
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = cx(i), pz = cz(j); const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
      if (Math.hypot(px - ax - t * dx, pz - az - t * dz) <= r) mark(i, j, v);
    }
  }
}
function fillPoly(pts, v, r = 0) {
  if (pts.length < 3) return;
  const i0 = Math.floor((Math.min(...pts.map((p) => p[0])) - X0) / CELL), i1 = Math.ceil((Math.max(...pts.map((p) => p[0])) - X0) / CELL);
  const j0 = Math.floor((Math.min(...pts.map((p) => p[1])) - Z0) / CELL), j1 = Math.ceil((Math.max(...pts.map((p) => p[1])) - Z0) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inRing(cx(i), cz(j), pts)) mark(i, j, v);
  if (r) bufferLine(pts, r, v);
}
const ROAD_R = { motorway: 45, motorway_link: 30, trunk: 45, trunk_link: 30, primary: 28, primary_link: 20, secondary: 18, secondary_link: 14, tertiary: 12, tertiary_link: 10 };
const PROTECT_LANDUSE = new Set(['residential', 'commercial', 'retail', 'industrial', 'construction', 'religious', 'military', 'cemetery', 'forest', 'education', 'institutional']);
const counts = { buildings: 0, roads: 0, water: 0, protected: 0 };
for (const el of els) {
  const t = el.tags ?? {};
  const pts = geom(el);
  if (el.type === 'relation' && el.members) {
    // multipolygons: fill each outer member's geometry
    for (const m of el.members) if (m.role !== 'inner' && m.geometry) { const p = m.geometry.map((g) => xy(g.lat, g.lon)); if (t.building) fillPoly(p, 2, 8); else if (t.landuse && PROTECT_LANDUSE.has(t.landuse) || t.leisure || t.amenity) fillPoly(p, 5); }
    continue;
  }
  if (!pts.length) continue;
  if (t.building) { fillPoly(pts, 2, 8); counts.buildings++; }
  else if (t.highway && !['proposed', 'construction', 'raceway'].includes(t.highway)) { bufferLine(pts, ROAD_R[t.highway] ?? 7, 3); counts.roads++; }
  else if (t.waterway) { bufferLine(pts, t.waterway === 'river' ? 40 : 30, 4); counts.water++; }
  else if (t.natural === 'water') { fillPoly(pts, 4, 30); counts.water++; }
  else if ((t.landuse && PROTECT_LANDUSE.has(t.landuse)) || t.leisure || t.amenity || t.historic || t.tourism) { fillPoly(pts, 5); counts.protected++; }
}
// independent buildings: Microsoft ML footprints (h01-fetch-footprints.mjs), the same 8 m clearance as OSM buildings
const MS_FILE = path.join(ROOT, 'data/geo/raw/ms-footprints-h01.json');
if (fs.existsSync(MS_FILE)) {
  const ms = JSON.parse(fs.readFileSync(MS_FILE, 'utf8')).footprints;
  for (const f of ms) fillPoly(f.ring.map(([lon, lat]) => xy(lat, lon)), 2, 8);
  counts.microsoftBuildings = ms.length;
} else console.warn('no Microsoft footprints (run h01-fetch-footprints.mjs): OSM buildings only');

// candidate areas: connected free cells, ≥ 1.2 ha
const label = new Int32Array(W * H).fill(-1);
const comps = [];
for (let k0 = 0; k0 < W * H; k0++) {
  if (grid[k0] !== 0 || label[k0] >= 0) continue;
  const id = comps.length, stack = [k0], cells = [];
  label[k0] = id;
  while (stack.length) {
    const k = stack.pop(); cells.push(k);
    const i = k % W, j = (k / W) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
      const kk = jj * W + ii; if (grid[kk] === 0 && label[kk] < 0) { label[kk] = id; stack.push(kk); }
    }
  }
  comps.push(cells);
}
// largest square of free cells ending at each cell (a free square lies in one component): can the slum model (~103 m) fit?
const sq = new Uint16Array(W * H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (grid[k] !== 0) continue; sq[k] = (i && j) ? 1 + Math.min(sq[k - 1], sq[k - W], sq[k - W - 1]) : 1; }
// distance from a candidate to the district edge and to the nearest road inside Wuse II
const wuseRoads = [];
for (const el of els) { const t = el.tags ?? {}; if (!t.highway || !['residential', 'tertiary', 'unclassified', 'secondary', 'service'].includes(t.highway)) continue; const p = geom(el); if (p.some(([x, z]) => inRing(x, z, ring))) wuseRoads.push({ id: el.id, name: t.name ?? '', highway: t.highway, pts: p }); }
const touchesEdge = (cells) => cells.some((k) => { const i = k % W, j = (k / W) | 0; return i === 0 || j === 0 || i === W - 1 || j === H - 1; });
const cand = comps.map((cells, id) => {
  const area = cells.length * CELL * CELL;
  let sx = 0, sz = 0; for (const k of cells) { sx += cx(k % W); sz += cz((k / W) | 0); }
  const mx = sx / cells.length, mz = sz / cells.length;
  let sqBest = 0, sqAt = 0; for (const k of cells) if (sq[k] > sqBest) { sqBest = sq[k]; sqAt = k; }
  const sqSide = sqBest * CELL, sqCentre = [+(cx(sqAt % W) - sqSide / 2 + CELL / 2).toFixed(1), +(cz((sqAt / W) | 0) - sqSide / 2 + CELL / 2).toFixed(1)];
  // every placement (sampled every 25 m) of a SITE_M square: the slum model (~103 m) with a lane round it
  const need = Math.ceil(SITE_M / CELL), fits = [];
  for (const k of cells) { const i = k % W, j = (k / W) | 0; if (sq[k] >= need && i % 5 === 0 && j % 5 === 0) fits.push([+(cx(i) - SITE_M / 2 + CELL / 2).toFixed(1), +(cz(j) - SITE_M / 2 + CELL / 2).toFixed(1)]); }
  let best = { d: Infinity };
  for (const r of wuseRoads) for (const [x, z] of r.pts) for (const k of cells.length > 4000 ? cells.filter((_, q) => q % 7 === 0) : cells) {
    const d = Math.hypot(cx(k % W) - x, cz((k / W) | 0) - z); if (d < best.d) best = { d, road: r.name || `(${r.highway}, way ${r.id})`, way: r.id, at: [x, z] };
  }
  // the straight connector from the candidate's nearest cell to that road: does it cross a motorway/trunk/water buffer?
  return { id, areaHa: +(area / 1e4).toFixed(2), centre: [+mx.toFixed(1), +mz.toFixed(1)], clippedByDataEdge: touchesEdge(cells), nearestWuseRoad: best.road, nearestWuseWay: best.way, roadGapM: +best.d.toFixed(0), largestSquareM: sqSide, largestSquareCentre: sqCentre, fits, cells };
}).filter((c) => c.areaHa >= 1.2).sort((a, b) => a.roadGapM - b.roadGapM || b.areaHa - a.areaHa);

const { gridToGeo } = await import('../../packages/shared/src/geo.ts');
for (const c of cand) { const g = gridToGeo(c.centre[0], -c.centre[1]); c.centreLatLon = [+g.lat.toFixed(6), +g.lon.toFixed(6)]; }
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'site-search.json'), JSON.stringify({
  note: 'H01 site search (planning evidence). OSM © OpenStreetMap contributors, ODbL 1.0. Candidates have no building in OSM or in Microsoft ML footprints (when data/geo/raw/ms-footprints-h01.json is present); confirm on current imagery before use.',
  sources, bbox: { south: s, west: w, north: n, east: e }, cellM: CELL, counts,
  map: { file: 'site-search.png', originX: X0, originZ: Z0, pxPerMetre: 2 / CELL }, // 2 = S, the px per cell below
  frame: 'NL-WUSE2-TM world metres, x = east, z = -north (packages/shared/src/geo.ts)',
  siteM: SITE_M,
  candidates: cand.map(({ cells, ...c }) => c),
}, null, 1));

// aerial map
const S = 2; // px per cell
const img = Buffer.alloc(W * S * H * S * 3);
const COL = { 0: [236, 232, 214], 1: [200, 214, 236], 2: [90, 90, 96], 3: [150, 150, 150], 4: [110, 170, 230], 5: [176, 196, 160], 6: [255, 255, 255] };
const candSet = new Map(); cand.forEach((c, r) => c.cells.forEach((k) => candSet.set(k, r)));
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const k = j * W + i; let col = COL[grid[k]];
  if (candSet.has(k)) col = [240, 130, 40];
  for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) { const p = ((j * S + a) * W * S + i * S + b) * 3; img[p] = col[0]; img[p + 1] = col[1]; img[p + 2] = col[2]; }
}
// district outline
for (let q = 1; q < ring.length; q++) { const [ax, az] = ring[q - 1], [bx, bz] = ring[q]; const L = Math.hypot(bx - ax, bz - az); for (let t = 0; t <= L; t += 1) { const x = ((ax + (bx - ax) * t / L) - X0) / CELL * S, z = ((az + (bz - az) * t / L) - Z0) / CELL * S; for (let d = -1; d <= 1; d++) { const p = ((Math.round(z) + d) * W * S + Math.round(x)) * 3; if (p >= 0 && p < img.length) { img[p] = 20; img[p + 1] = 60; img[p + 2] = 200; } } } }
const labels = cand.slice(0, 20).map((c, r) => { const x = (c.centre[0] - X0) / CELL * S, y = (c.centre[1] - Z0) / CELL * S; return `<text x="${x}" y="${y}" font-size="26" font-family="Arial" font-weight="bold" fill="#000" stroke="#fff" stroke-width="5" paint-order="stroke">${r + 1}</text>`; }).join('');
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * S}" height="${H * S}">${labels}<text x="12" y="${H * S - 14}" font-size="18" font-family="Arial" fill="#000">Map data © OpenStreetMap contributors (ODbL). North up. Grid ${CELL} m. Blue line: Wuse II boundary. Orange: no building in OSM or Microsoft footprints (candidates). Grey: buildings (OSM + Microsoft, ODbL)/roads. Green: parks, institutions, built-up land use. Light blue: water.</text></svg>`);
await sharp(img, { raw: { width: W * S, height: H * S, channels: 3 } }).composite([{ input: svg }]).png().toFile(path.join(OUT_DIR, 'site-search.png'));
console.log(`grid ${W}×${H} (${CELL} m), OSM: ${JSON.stringify(counts)}`);
cand.slice(0, 20).forEach((c, r) => console.log(`${String(r + 1).padStart(2)}  ${String(c.areaHa).padStart(6)} ha  gap ${String(c.roadGapM).padStart(4)} m to ${c.nearestWuseRoad}  centre ${c.centre} (${c.centreLatLon})${c.clippedByDataEdge ? '  [runs past the data edge]' : ''}`));
