/**
 * The FICTIONAL New Dawn access lane's road surface (H02; apps/client/src/world/link/newDawnLane.ts).
 *
 * The OpenStreetMap tile it lies in is not changed. This writes a separate patch the game applies when it loads the tile:
 * which triangles of the tile's surfaces the lane replaces, and the new ones. The kerb, gutter, drain and sidewalk bands
 * follow build-roads.mjs's rule (successive buffers of the carriageway), so the kerb opens at the mouth and runs on round
 * its corners. Run it again after that tile is rebuilt with other sizes:
 *   node tools/geo/build-access-lane.mjs
 * Output: apps/client/public/geo/fictional/new-dawn-lane.json
 */
import fs from 'node:fs';
import path from 'node:path';
import ClipperLib from 'clipper-lib';
import * as THREE from 'three';
import { ROOT, rel } from './lib.mjs';
import { LANE_EVIDENCE, LANE_HEAD_OPENING, LANE_HEAD_R, LANE_ID, LANE_JOINS_OSM_WAY, LANE_JUNCTION, LANE_LINE, LANE_NAME, LANE_TILE, LANE_WIDTH } from '../../apps/client/src/world/link/newDawnLane.ts';

const S = 100, CELL = 8, CORNER_R = 6, SIDEWALK_W = 2;
const { Clipper, ClipperOffset, ClipType, PolyType, PolyFillType, JoinType, EndType, PolyTree } = ClipperLib;
const road = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public/geo/tiles', LANE_TILE, 'roads.json'), 'utf8'));
const L = road.layers;
const toPath = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));
const op = (type, a, b = [], fill = PolyFillType.pftNonZero) => { const c = new Clipper(); c.AddPaths(a, PolyType.ptSubject, true); if (b.length) c.AddPaths(b, PolyType.ptClip, true); const o = []; c.Execute(type, o, fill, PolyFillType.pftNonZero); return o; };
const union = (a) => op(ClipType.ctUnion, a), diff = (a, b) => op(ClipType.ctDifference, a, b), inter = (a, b) => op(ClipType.ctIntersection, a, b);
const offset = (paths, d, end = EndType.etClosedPolygon, join = JoinType.jtRound) => { const co = new ClipperOffset(2, 0.05 * S); for (const p of paths) co.AddPath(p, join, end); const o = []; co.Execute(o, d * S); return o; };
const area = (p) => p.reduce((s, q) => s + Clipper.Area(q), 0) / (S * S);
const exPolys = (paths) => { const c = new Clipper(); c.AddPaths(paths, PolyType.ptSubject, true); const t = new PolyTree(); c.Execute(ClipType.ctUnion, t, PolyFillType.pftNonZero, PolyFillType.pftNonZero); return ClipperLib.JS.PolyTreeToExPolygons(t); };
const triPath = (l, t) => { const p = toPath([0, 1, 2].map((j) => [l.pos[2 * l.idx[3 * t + j]], l.pos[2 * l.idx[3 * t + j] + 1]])); return Clipper.Orientation(p) ? p : p.reverse(); };
const bb = (paths) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of paths) for (const q of p) { a = Math.min(a, q.X); b = Math.min(b, q.Y); c = Math.max(c, q.X); d = Math.max(d, q.Y); } return [a, b, c, d]; };
const hit = (p, q) => p[0] <= q[2] && p[2] >= q[0] && p[1] <= q[3] && p[3] >= q[1];
const rect = (a, b, c, d) => [{ X: a, Y: b }, { X: c, Y: b }, { X: c, Y: d }, { X: a, Y: d }];

// the tile's surfaces within 45 m of the lane (a point is on one band only; the drawn order is from the road outward)
const BANDS = ['edgeKerb', 'gutter', 'drain', 'stoneKerb'];
const near = (() => { const b = bb([toPath(LANE_LINE)]), m = 45 * S; return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; })();
const old = {}, triBoxes = {};
for (const k of Object.keys(L)) { const tris = []; triBoxes[k] = []; for (let t = 0; t < L[k].idx.length / 3; t++) { const p = triPath(L[k], t), b = bb([p]); triBoxes[k].push(b); if (hit(b, near)) tris.push(p); } old[k] = union(tris); }

// the carriageway: the lane, and the corners of its mouth rounded to CORNER_R (a closing of both roads, near the mouth only)
// from the junction to the turning circle at the plot's edge, whose neck is rounded the same way
const disc = ([x, z], radius, n = 96) => toPath(Array.from({ length: n }, (_, i) => [x + radius * Math.cos((i / n) * 2 * Math.PI), z + radius * Math.sin((i / n) * 2 * Math.PI)]));
const head = disc(LANE_LINE.at(-1), LANE_HEAD_R);
const laneOnly = ((raw) => union([...raw, ...offset(offset(raw, CORNER_R), -CORNER_R)]))(union([...offset([toPath(LANE_LINE)], LANE_WIDTH / 2, EndType.etOpenButt), head]));
const both = union([...old.asphalt, ...laneOnly]);
const [jx, jz] = LANE_JUNCTION, r = 18;
const mouth = [toPath(Array.from({ length: 32 }, (_, i) => [jx + r * Math.cos((i / 16) * Math.PI), jz + r * Math.sin((i / 16) * Math.PI)]))];
// only on the lane's side of Herbert Macaulay Way: the corners touch the lane
const fillets = exPolys(diff(inter(offset(offset(both, CORNER_R), -CORNER_R), mouth), both)).map((e) => [e.outer, ...e.holes]).filter((p) => area(p) > 0.05 && area(inter(offset(p, 0.05), laneOnly)) > 0).flat();
const lane = union([...laneOnly, ...fillets]);

// the circle is open to the west (H03's street runs on from it). The opening reaches 0.3 m into the asphalt: cut exactly
// on its edge, rounding leaves a sliver of kerb across it, which the game draws as a whole kerb.
const [a, b] = LANE_LINE, len = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
const westEdge = b[0] - Math.sqrt(LANE_HEAD_R ** 2 - (LANE_WIDTH / 2) ** 2) + 0.3;
let open = [toPath([[b[0] - 20, LANE_HEAD_OPENING[0]], [westEdge, LANE_HEAD_OPENING[0]], [westEdge, LANE_HEAD_OPENING[1]], [b[0] - 20, LANE_HEAD_OPENING[1]]])];
open = open.map((p) => (Clipper.Orientation(p) ? p : p.reverse()));

const next = { asphalt: union([...old.asphalt, ...lane]) };
let acc = 0, oldOuter = old.asphalt, inner = next.asphalt;
const newOuter = (w) => diff(offset(lane, w), open);
for (const k of BANDS) {
  acc += road.crossSection.profile.find((p) => p.id === k).width;
  oldOuter = union([...oldOuter, ...old[k]]);
  const outer = union([...oldOuter, ...newOuter(acc), ...inner]);
  next[k] = diff(outer, inner); inner = outer;
}
next.sidewalk = diff(union([...oldOuter, ...old.sidewalk, ...newOuter(acc + SIDEWALK_W), ...inner]), inner);
// markings: none in the junction (build-roads.mjs: half the widest road + 1.5 m) nor across the mouth; centre dashes on the lane
const zone = toPath(Array.from({ length: 24 }, (_, i) => [jx + 5 * Math.cos((i / 12) * Math.PI), jz + 5 * Math.sin((i / 12) * Math.PI)]));
const dashes = []; for (let s = 9; s + 2 <= len - LANE_HEAD_R; s += 6) dashes.push(...offset([toPath([[a[0] + d[0] * s, a[1] + d[1] * s], [a[0] + d[0] * (s + 2), a[1] + d[1] * (s + 2)]])], 0.06, EndType.etOpenButt));
next.markings = union([...diff(old.markings, [zone, ...lane]), ...dashes]);

const densify = (ring, max = 3) => ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length], k = Math.floor(Math.hypot(q.X - p.X, q.Y - p.Y) / S / max); return Array.from({ length: k + 1 }, (_, j) => ({ X: p.X + ((q.X - p.X) * j) / (k + 1), Y: p.Y + ((q.Y - p.Y) * j) / (k + 1) })); });
function mesh(paths) {
  const pos = [], idx = [], C = CELL * S;
  if (!paths.length) return { pos, idx };
  const [x0, z0, x1, z1] = bb(paths);
  for (let x = Math.floor(x0 / C) * C; x < x1; x += C) for (let z = Math.floor(z0 / C) * C; z < z1; z += C) for (const ex of exPolys(inter(paths, [rect(x, z, x + C, z + C)]))) {
    const v = (q) => q.map((p) => new THREE.Vector2(p.X / S, p.Y / S)), c = v(ex.outer), h = ex.holes.map(v), base = pos.length / 2;
    const tris = THREE.ShapeUtils.triangulateShape(c, h);
    for (const p of [...c, ...h.flat()]) pos.push(Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100);
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  }
  return { pos, idx };
}
const changedZone = offset([...lane, zone], acc + SIDEWALK_W + 0.1);
const layers = {}, report = {};
for (const k of Object.keys(L)) {
  const l = L[k];
  // replaced: the tile's triangles that touch the lane's zone; what they covered is redrawn with the lane in it
  const drop = [];
  const cz = bb(changedZone);
  triBoxes[k].forEach((box, t) => { if (hit(box, cz) && Math.abs(area(inter([triPath(l, t)], changedZone))) > 1e-4) drop.push(t); });
  const region = union([...drop.map((t) => triPath(l, t)), ...changedZone]);
  // tile triangles that stay must not be drawn twice
  const kept = union(triBoxes[k].flatMap((box, t) => (hit(box, near) && !drop.includes(t) ? [triPath(l, t)] : [])));
  const fresh = diff(inter(next[k], region), kept);
  const mm = mesh(fresh);
  const dropRings = [], rings = [];
  if (l.rings) {
    const ringPaths = l.rings.map(toPath), touched = ringPaths.map((p, i) => i).filter((i) => hit(bb([ringPaths[i]]), cz));
    // whole outlines, with the part inside the zone replaced by the new band's
    const whole = op(ClipType.ctUnion, touched.map((i) => ringPaths[i]), [], PolyFillType.pftEvenOdd);
    const now = union([...diff(whole, changedZone), ...inter(next[k], changedZone)]);
    dropRings.push(...touched);
    for (const ex of exPolys(now)) for (const q of [ex.outer, ...ex.holes]) if (Math.abs(Clipper.Area(q)) / (S * S) > 0.01) rings.push(densify(q).map((p) => [Math.round(p.X) / S, Math.round(p.Y) / S]));
    report[`${k} outline m²`] = [+area(whole).toFixed(1), +area(now).toFixed(1)];
  }
  layers[k] = { base: [l.pos.length, l.idx.length, l.rings?.length ?? 0], drop, pos: mm.pos, idx: mm.idx, dropRings, rings };
  report[k] = { dropped: drop.length, added: mm.idx.length / 3, addedM2: +area(fresh).toFixed(1) };
}
const out = { evidence: LANE_EVIDENCE, note: 'FICTIONAL road (H02, New Dawn Community): not OpenStreetMap data. It replaces a few triangles of the OSM-derived tile around its mouth (© OpenStreetMap contributors, ODbL 1.0).', id: LANE_ID, name: LANE_NAME, joinsOsmWay: LANE_JOINS_OSM_WAY, tile: LANE_TILE, line: LANE_LINE, widthM: LANE_WIDTH, turningCircleRadiusM: LANE_HEAD_R, lengthM: +len.toFixed(1), layers };
const file = path.join(ROOT, 'apps/client/public/geo/fictional/new-dawn-lane.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out));
console.log(JSON.stringify(report, null, 1));
console.log(`${len.toFixed(1)} m from the centreline, corners ${area(fillets).toFixed(1)} m² → ${rel(file)} (${Math.round(fs.statSync(file).size / 1024)} KB)`);
