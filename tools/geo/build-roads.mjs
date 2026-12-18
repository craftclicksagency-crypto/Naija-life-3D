/**
 * GEO-3A: realistic road surfaces for the Wuse II benchmark, built from the OSM centrelines in
 * the grey-box data (apps/client/src/world/wuse2/geo/wuse2-benchmark.json). Nothing is moved: every
 * surface is derived from the verified centreline coordinates.
 *
 * Widths are NOT surveyed. They are estimates from the OSM road class and lane count, recorded
 * per road with their basis. The kerb / gutter / drain / sidewalk profile follows the measured
 * cross-section of the project's Wuse 2 reference photograph (docs/street-life-reconstruction.md),
 * applied here as an estimate for this street.
 *
 * Method (all in NL-WUSE2-TM metres, Clipper polygon offsets at 1 cm precision):
 *  - each centreline is buffered to its estimated half-width with round joins and ends;
 *    the union of all buffers is the carriageway, so junctions join without overlaps;
 *  - kerb, gutter, drain, stone kerb and sidewalk are successive buffers minus the inner ones,
 *    and the sidewalk is clipped by building footprints (footprints are never moved);
 *  - lane markings are bands/dashes clipped to the carriageway and kept out of junctions;
 *  - polygons are densified (≤ 3 m edges) and triangulated (earcut via three.js) so the viewer
 *    can drape them on the terrain. Raised layers get vertical faces.
 *
 * Usage: node tools/geo/build-roads.mjs  → apps/client/src/world/wuse2/geo/wuse2-roads.json
 */
import fs from 'node:fs';
import path from 'node:path';
import ClipperLib from 'clipper-lib';
import * as THREE from 'three';
import { OUT as OUT_FILES, ROOT, TILE } from './lib.mjs';
import { TILES } from './tiles.mjs';
import { LW as LINK_LW, PROFILE as LINK_PROFILE, corridorPolygons } from '../../apps/client/src/world/link/abujaLink.ts';
import { JUNCTION_RANGE, fromLocal, junctionPolygon } from '../../apps/client/src/world/link/linkJunction.ts';

const GREY = path.join(OUT_FILES.dir, OUT_FILES.grey);
// Wuse II Stage C.4-A.1 (dev preview): GEO_CUT names a file of road stretches that leave the ground onto a structure
// (tools/geo/pilot-ground-roads.mjs); the surfaces are then built without them, into GEO_CUT_OUT, never over the game's.
const CUT = process.env.GEO_CUT ? JSON.parse(fs.readFileSync(process.env.GEO_CUT, 'utf8')) : null;
if (CUT && !process.env.GEO_CUT_OUT) throw new Error('GEO_CUT needs GEO_CUT_OUT');
const OUT = CUT ? process.env.GEO_CUT_OUT : path.join(OUT_FILES.dir, OUT_FILES.roads);
const grey = JSON.parse(fs.readFileSync(GREY, 'utf8'));
const S = 100; // Clipper integer scale: 1 unit = 1 cm

// ---------------------------------------------------------------- estimated cross-sections
const LANE = 3.5;
/** Carriageway width estimate per road, with the reason. Never a surveyed value. */
function widthEstimate(r) {
  const lanes = r.lanes;
  const h = r.highway.replace('_link', '');
  if (r.highway.endsWith('_link')) return { w: 4.5, basis: 'estimate: slip road, 1 lane + clearance' };
  if (h === 'motorway' || h === 'trunk') return lanes ? { w: lanes * 3.65, basis: `estimate: ${lanes} lanes × 3.65 m` } : { w: 3 * 3.65, basis: 'estimate: lanes unknown, assumed 3 × 3.65 m' };
  if (h === 'primary' || h === 'secondary' || h === 'tertiary') {
    const n = lanes ?? 2;
    return { w: n * LANE, basis: `estimate: ${n} lanes${lanes ? '' : ' (assumed)'} × ${LANE} m` };
  }
  if (h === 'residential') return { w: 7.0, basis: 'estimate: two-way residential, 7.0 m as measured between kerbs on the Wuse 2 reference photograph' };
  if (h === 'unclassified') return { w: 6.0, basis: 'estimate: minor two-way road' };
  return { w: 4.0, basis: 'estimate: service road / driveway' };
}
const KERBED = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified']);
const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
// Wuse 2 reference-photo kerb ensemble, from the road outward (metres; heights above road).
const PROFILE = [
  { id: 'edgeKerb', width: 0.16, height: 0.12, note: 'cream edge kerb, faces painted black and white' },
  { id: 'gutter', width: 0.28, height: 0.03, note: 'dark gutter' },
  { id: 'drain', width: 0.45, height: 0.05, note: 'slab drain channel with trench' },
  { id: 'stoneKerb', width: 0.2, height: 0.18, note: 'dark stone kerb' },
];
const SIDEWALK = { major: 2.5, minor: 2.0, height: 0.15, note: 'estimate; slabs ~0.6 × 0.5 m as on the reference photo' };

// ---------------------------------------------------------------- Clipper helpers
const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType, PolyTree } = ClipperLib;
const toPath = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));
function buffer(paths, delta, end = EndType.etOpenRound) {
  const co = new ClipperOffset(2, 0.05 * S);
  for (const p of paths) co.AddPath(p, JoinType.jtRound, end);
  const out = [];
  co.Execute(out, delta * S);
  return out;
}
function op(type, subj, clip) {
  const c = new Clipper();
  c.AddPaths(subj, PolyType.ptSubject, true);
  if (clip?.length) c.AddPaths(clip, PolyType.ptClip, true);
  const out = [];
  c.Execute(type, out, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return out;
}
const union = (a) => op(ClipType.ctUnion, a, []);
const diff = (a, b) => op(ClipType.ctDifference, a, b);
const inter = (a, b) => op(ClipType.ctIntersection, a, b);
const areaM2 = (paths) => paths.reduce((s, p) => s + Clipper.Area(p), 0) / (S * S);
function exPolys(paths) {
  const c = new Clipper();
  c.AddPaths(paths, PolyType.ptSubject, true);
  const tree = new PolyTree();
  c.Execute(ClipType.ctUnion, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return ClipperLib.JS.PolyTreeToExPolygons(tree);
}

// ---------------------------------------------------------------- inputs
const wuse2Grey = TILE ? JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json'), 'utf8')) : null;
// Next to Wuse II, also Wuse II's own roads that come within 30 m of the tile: a road running along the shared edge
// (Ajesa Street comes to 3 m from the south edge) has no node in the tile's download, yet its surface reaches into the
// 5 m strip the tile draws on Wuse II's side. They shape the surfaces only; the tile's road list stays its own ways.
const nearTile = (r) => {
  const t = grey.terrain, x0 = t.origin[0] - 30, z0 = t.origin[1] - 30, x1 = t.origin[0] + (t.size - 1) * t.step + 30, z1 = t.origin[1] + (t.heights.length / t.size - 1) * t.step + 30;
  return r.points.some((a, i) => { const b = r.points[i + 1] ?? a; return Math.max(a[0], b[0]) >= x0 && Math.min(a[0], b[0]) <= x1 && Math.max(a[1], b[1]) >= z0 && Math.min(a[1], b[1]) <= z1; });
};
// Wuse II Stage C.1: the other built sections next to this one (tiles.mjs) count as neighbours too, so a road along a
// seam between two tiles is drawn whole on both sides of it
const tileGrey = (t) => { const p = path.join(ROOT, 'apps/client/public/geo/tiles', t.id, 'tile.json'); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
const neighbourTiles = TILE ? Object.values(TILES).filter((t) => t.id !== TILE.id && Math.abs(t.offset[0] - TILE.offset[0]) <= 1 && Math.abs(t.offset[1] - TILE.offset[1]) <= 1).map(tileGrey).filter(Boolean) : [];
const seen = new Set(grey.roads.map((r) => r.osmId));
const neighbourRoads = [];
for (const src of [wuse2Grey, ...neighbourTiles]) if (src) for (const r of src.roads) if (!seen.has(r.osmId) && nearTile(r)) { seen.add(r.osmId); neighbourRoads.push(r); }
const tileRoads = grey.roads.map((r) => ({ ...r, est: widthEstimate(r), path: toPath(r.points) }));
const roads = [...tileRoads, ...neighbourRoads.map((r) => ({ ...r, est: widthEstimate(r), path: toPath(r.points) }))];
const [ox, oz] = grey.terrain.origin;
const sizeM = (grey.terrain.size - 1) * grey.terrain.step;
// The surface stops 5 m inside the data window. An expansion tile's side that faces the Wuse II window
// reaches 5 m into it instead, so its surfaces meet Wuse II's exactly (same centrelines, same estimates).
// Wuse II Stage C.1: a side facing another built section (tiles.mjs) ends exactly on the shared edge, where that section's
// surface starts, so neighbouring tiles meet with no gap and no overlap (the window's own surfaces are unchanged).
const sideNeighbour = (dx, dz) => TILE && Object.values(TILES).some((t) => t.offset[0] === TILE.offset[0] - dx && t.offset[1] === TILE.offset[1] - dz);
const seam = (dx, dz) => (TILE && TILE.offset[0] === dx && TILE.offset[1] === dz ? -5 : sideNeighbour(dx, dz) ? 0 : 5);
const WIN = [[ox + seam(1, 0), oz + seam(0, 1)], [ox + sizeM - seam(-1, 0), oz + seam(0, 1)], [ox + sizeM - seam(-1, 0), oz + sizeM - seam(0, -1)], [ox + seam(1, 0), oz + sizeM - seam(0, -1)]];
// The fictional Estate Link (apps/client/src/world/link/abujaLink.ts, ARTISTIC) runs from the OSM end of
// Dokolo Close south through the square below the window (tile wuse2-s1) on its own walled corridor,
// drawn by LinkRoad. A tile draws no road surface inside that corridor (walls included), so nothing real
// is drawn through the fictional road; the OSM centrelines themselves are unchanged.
// Wuse II Stage B: where Ahmadu Bello Way crosses the link the corridor opens (linkJunction.ts), so the real
// road's surfaces run through to the link's own carriageway, which LinkRoad draws (the junction box).
const linkCorridorWalled = TILE ? buffer(corridorPolygons('wuse').map(toPath), LINK_PROFILE.wall + 0.25, EndType.etClosedPolygon) : [];
const junctionOpening = TILE ? [toPath(junctionPolygon(0.6))] : [];
const linkStrip = TILE ? [toPath([fromLocal(JUNCTION_RANGE[0] - 1, -LINK_PROFILE.road), fromLocal(LINK_LW, -LINK_PROFILE.road), fromLocal(LINK_LW, LINK_PROFILE.road), fromLocal(JUNCTION_RANGE[0] - 1, LINK_PROFILE.road)])] : [];
const linkCorridor = TILE ? union([...diff(linkCorridorWalled, junctionOpening), ...inter(linkStrip, linkCorridorWalled)]) : [];
const windowAll = linkCorridor.length ? diff([toPath(WIN)], linkCorridor) : [toPath(WIN)];
// next to Wuse II, its buildings by the seam also stop the sidewalks
const wuse2Buildings = [...(wuse2Grey ? wuse2Grey.buildings : []), ...neighbourTiles.flatMap((t) => t.buildings ?? [])];
const buildings = union([...grey.buildings, ...wuse2Buildings].map((b) => toPath(b.footprint)));

/** a road's surface to half-width d: its whole centreline, or with GEO_CUT the parts still on the ground, cut square */
const surfaceOf = (r, d) => { const c = CUT?.roads[r.osmId]; return !c ? buffer([r.path], d) : c.paths.length ? diff(buffer(c.paths.map(toPath), d), c.caps.map(toPath)) : []; };
const partsOf = (r) => CUT?.roads[r.osmId]?.paths ?? [r.points];
const footprints = CUT ? union(CUT.footprints.map(toPath).map((p) => (Clipper.Orientation(p) ? p : [...p].reverse()))) : [];
const windowPath = footprints.length ? diff(windowAll, footprints) : windowAll;
const byWidth = (extra, filter = () => true) => union(roads.filter(filter).flatMap((r) => surfaceOf(r, r.est.w / 2 + extra(r))));
const kerbed = (r) => KERBED.has(r.highway.replace('_link', ''));
const swWidth = (r) => (MAJOR.has(r.highway.replace('_link', '')) ? SIDEWALK.major : SIDEWALK.minor);

// Estimated widths yield to building footprints (footprints are evidence; widths are guesses).
// Measured overlap before trimming: ~61 m², mostly service roads at the estimated 4 m width.
const carriagewayUntrimmed = inter(byWidth(() => 0), windowPath);
const carriageway = diff(carriagewayUntrimmed, buildings);
// Successive bands of the kerb profile around kerbed roads.
let inner = carriageway;
let acc = 0;
const bands = {};
for (const b of PROFILE) {
  acc += b.width;
  const outer = inter(union([...byWidth(() => acc, kerbed), ...carriageway]), windowPath);
  bands[b.id] = diff(outer, inner);
  inner = outer;
}
const sidewalkOuter = inter(union([...roads.filter(kerbed).flatMap((r) => surfaceOf(r, r.est.w / 2 + acc + swWidth(r))), ...inner]), windowPath);
const sidewalkUnclipped = diff(sidewalkOuter, inner);
const sidewalk = diff(sidewalkUnclipped, buildings);
// Kerb bands also stop at buildings (a building edge closer than the estimated profile).
for (const k of Object.keys(bands)) bands[k] = diff(bands[k], buildings);

// ---------------------------------------------------------------- markings
// Junctions: points shared by two or more non-service roads. Markings stop 1.5 m short of the
// junction area (half the widest road there).
const key = ([x, z]) => `${Math.round(x * 10)},${Math.round(z * 10)}`;
const nodeRoads = new Map();
for (const r of roads) {
  if (r.highway === 'service') continue;
  for (const p of r.points) nodeRoads.set(key(p), [...(nodeRoads.get(key(p)) ?? []), r]);
}
const junctionNodes = [...nodeRoads.entries()].filter(([, rs]) => new Set(rs.map((r) => r.osmId)).size >= 2);
const junctionZones = union(
  junctionNodes.map(([k, rs]) => {
    const [x, z] = k.split(',').map((v) => Number(v) / 10);
    const rad = Math.max(...rs.map((r) => r.est.w)) / 2 + 1.5;
    return toPath(Array.from({ length: 24 }, (_, i) => [x + rad * Math.cos((i / 24) * Math.PI * 2), z + rad * Math.sin((i / 24) * Math.PI * 2)]));
  })
);
function dashes(points, dash, gap) {
  const out = [];
  let s = 0, on = true, run = 0, cur = [points[0]];
  for (let k = 1; k < points.length; k++) {
    let [ax, az] = points[k - 1];
    const [bx, bz] = points[k];
    let L = Math.hypot(bx - ax, bz - az);
    while (L > 0) {
      const need = (on ? dash : gap) - run;
      if (L >= need) {
        const t = need / L;
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        if (on) { cur.push([px, pz]); out.push(cur); }
        cur = [[px, pz]];
        on = !on; run = 0; L -= need; ax = px; az = pz;
      } else {
        if (on) cur.push([bx, bz]);
        run += L; L = 0;
      }
    }
    s += Math.hypot(bx - points[k - 1][0], bz - points[k - 1][1]);
  }
  if (on && cur.length > 1) out.push(cur);
  return out;
}
const markingParts = [];
const markingInfo = [];
for (const r of roads) {
  const h = r.highway.replace('_link', '');
  if (r.highway === 'service' || r.highway.endsWith('_link')) continue;
  if (r.oneway && MAJOR.has(h)) {
    // Edge lines (solid, 0.15 m, 0.3 m inside the edge) and lane dividers (dashed 3 m / 9 m).
    const outerB = surfaceOf(r, r.est.w / 2 - 0.3), innerB = surfaceOf(r, r.est.w / 2 - 0.45);
    markingParts.push(...diff(outerB, innerB));
    const lanes = Math.max(1, Math.round(r.est.w / LANE));
    if (lanes === 2) markingParts.push(...buffer(partsOf(r).flatMap((p) => dashes(p, 3, 9)).map(toPath), 0.06, EndType.etOpenButt));
    markingInfo.push({ osmId: r.osmId, name: r.name, type: 'edge lines + lane divider (estimate: typical Nigerian urban dual carriageway)' });
  } else if (!r.oneway && (h === 'residential' || h === 'unclassified')) {
    // Two-way residential: centre dashes, as seen on the Wuse 2 reference photograph.
    markingParts.push(...buffer(partsOf(r).flatMap((p) => dashes(p, 2, 4)).map(toPath), 0.06, EndType.etOpenButt));
    markingInfo.push({ osmId: r.osmId, name: r.name, type: 'centre dashes (reference photograph shows centre dashes on a Wuse 2 residential street)' });
  }
}
const markings = diff(inter(union(markingParts), carriageway), junctionZones);

// ---------------------------------------------------------------- triangulation
function densify(ring, max = 3) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    out.push(a);
    const L = Math.hypot(b.X - a.X, b.Y - a.Y) / S;
    const n = Math.floor(L / max);
    for (let k = 1; k <= n; k++) out.push({ X: a.X + ((b.X - a.X) * k) / (n + 1), Y: a.Y + ((b.Y - a.Y) * k) / (n + 1) });
  }
  return out;
}
/**
 * Flat mesh: positions [x, z, ...] (metres, 2 dp) and triangle indices; rings for walls.
 *
 * Each polygon is sliced into CELL × CELL grid cells before triangulation (vertical strips
 * first, then cells, to keep the clipping cheap). Without this, the triangulator joins far-apart
 * vertices (triangles up to 261 m long, measured) and the draped surface strays up to 3 m from
 * the ground. Adjacent cells share identical cut points, so no cracks appear.
 */
// (a road-only section, Wuse II Stage C.1: 8 m cells, half the triangles; the terrain under it is a 30 m grid)
const CELL = TILE?.roadsOnly ? 8 : 4;
function rect(x0, z0, x1, z1) {
  return [{ X: Math.round(x0 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z0 * S) }, { X: Math.round(x1 * S), Y: Math.round(z1 * S) }, { X: Math.round(x0 * S), Y: Math.round(z1 * S) }];
}
const bboxOf = (paths) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of paths) for (const q of p) { x0 = Math.min(x0, q.X); z0 = Math.min(z0, q.Y); x1 = Math.max(x1, q.X); z1 = Math.max(z1, q.Y); }
  return [x0 / S, z0 / S, x1 / S, z1 / S];
};
function mesh(paths, { walls = false } = {}) {
  const pos = [], idx = [], rings = [];
  const v2 = (r) => r.map((p) => new THREE.Vector2(p.X / S, p.Y / S));
  const emit = (ex) => {
    const contour = v2(ex.outer), holesV = ex.holes.map(v2);
    const tris = THREE.ShapeUtils.triangulateShape(contour, holesV);
    const base = pos.length / 2;
    for (const p of [...contour, ...holesV.flat()]) pos.push(Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100);
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  };
  for (const ex of exPolys(paths)) {
    const polyPaths = [ex.outer, ...ex.holes];
    if (walls) for (const r of polyPaths) rings.push(densify(r).map((p) => [Math.round(p.X) / S, Math.round(p.Y) / S]));
    const [x0, z0, x1, z1] = bboxOf(polyPaths);
    const gx0 = Math.floor(x0 / CELL) * CELL, gz0 = Math.floor(z0 / CELL) * CELL;
    for (let sx = gx0; sx < x1; sx += CELL) {
      const strip = inter(polyPaths, [rect(sx, z0 - 1, sx + CELL, z1 + 1)]);
      if (!strip.length) continue;
      const [, sz0, , sz1] = bboxOf(strip);
      for (let cz = gz0 + Math.floor((sz0 - gz0) / CELL) * CELL; cz < sz1; cz += CELL) {
        const cell = inter(strip, [rect(sx, cz, sx + CELL, cz + CELL)]);
        if (cell.length) for (const piece of exPolys(cell)) emit(piece);
      }
    }
  }
  return { pos, idx, ...(walls ? { rings } : {}) };
}
const layers = {
  asphalt: { ...mesh(carriageway), height: 0, note: 'carriageway (estimated widths)' },
  markings: { ...mesh(markings), height: 0.012, note: 'lane markings (estimated pattern)' },
  edgeKerb: { ...mesh(bands.edgeKerb, { walls: true }), height: PROFILE[0].height, note: PROFILE[0].note },
  gutter: { ...mesh(bands.gutter), height: PROFILE[1].height, note: PROFILE[1].note },
  drain: { ...mesh(bands.drain), height: PROFILE[2].height, note: PROFILE[2].note },
  stoneKerb: { ...mesh(bands.stoneKerb, { walls: true }), height: PROFILE[3].height, note: PROFILE[3].note },
  sidewalk: { ...mesh(sidewalk, { walls: true }), height: SIDEWALK.height, note: SIDEWALK.note },
};

// ---------------------------------------------------------------- validation
const components = exPolys(carriageway).length;
const validation = {
  carriagewayAreaM2: Math.round(areaM2(carriageway)),
  carriagewayComponents: components,
  carriagewayTrimmedByBuildingsM2: Math.round(areaM2(inter(carriagewayUntrimmed, buildings)) * 10) / 10,
  carriagewayOverlapWithBuildingsM2: Math.round(areaM2(inter(carriageway, buildings)) * 10) / 10,
  sidewalkRemovedByBuildingsM2: Math.round(areaM2(sidewalkUnclipped) - areaM2(sidewalk)),
  markingsAreaM2: Math.round(areaM2(markings) * 10) / 10,
  junctionNodes: junctionNodes.length,
  triangles: Object.fromEntries(Object.entries(layers).map(([k, l]) => [k, l.idx.length / 3])),
  vertices: Object.values(layers).reduce((a, l) => a + l.pos.length / 2, 0),
};
const out = {
  generated: new Date().toISOString(),
  source: 'derived from OSM centrelines in wuse2-benchmark.json (© OpenStreetMap contributors, ODbL); widths and profile are estimates',
  crossSection: { laneWidthM: LANE, profile: PROFILE, sidewalk: SIDEWALK, reference: 'docs/street-life-reconstruction.md (Wuse 2 reference photograph); not surveyed on this street', status: 'estimate' },
  roads: tileRoads.map((r) => ({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, widthM: r.est.w, widthStatus: 'estimate', widthBasis: r.est.basis, kerbed: kerbed(r) })),
  markings: markingInfo,
  layers,
  validation,
};
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(JSON.stringify(validation, null, 1));
console.log(`→ ${path.relative(ROOT, OUT)} (${Math.round(fs.statSync(OUT).size / 1024)} KB)`);
