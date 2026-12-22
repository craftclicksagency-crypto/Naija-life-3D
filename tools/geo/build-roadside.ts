/**
 * Street lights and trees along every built road of Wuse II, and traffic lights at its larger junctions (owner, 19 Dec 2026):
 *   node tools/geo/build-roadside.ts   → apps/client/public/geo/fictional/roadside.json
 *
 * ARTISTIC: OpenStreetMap maps none of these, so they are placed by rule and kept apart from the OpenStreetMap files. The roads they
 * stand by are real. The traffic lights OpenStreetMap does map stay where they are (public/geo/features): none is added near them.
 * The kerbed streets of the window, wuse2-e1 and wuse2-s1 have their own plan (geo/district.ts); only their other roads are done here.
 *
 * Rules (tests/geo/roadside.test.ts): a post or trunk stands off every carriageway and kerb of every section; trees also off the
 * pavement; clear of buildings, junctions, the estate, New Dawn Community, the town, the gate and what already stands there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { layerGrid, type GridLayer } from '../../apps/client/src/world/wuse2/geo/layerGrid.ts';
import { distToRing } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { deriveTile, type LoadedTile, type TileIndexEntry } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { LANE_TILE, withLane } from '../../apps/client/src/world/link/newDawnLane.ts';
import { MOUTH_TILE } from '../../apps/client/src/world/link/estateMouth.ts';
import { D0, T } from '../../apps/client/src/world/link/abujaLink.ts';
import { estateDistance, inEstate } from '../../apps/client/src/world/link/estatePad.ts';
import { PLOT } from '../../apps/client/src/world/community/communityPlan.ts';
import { townPad } from '../../apps/client/src/world/town/townPlan.ts';
import { CITY_GATE_AT } from '../../apps/client/src/world/link/cityGatePlace.ts';
import { MISSION_DESTINATIONS } from '../../apps/client/src/gameplay/missionsCore.ts';
import { TREE_KINDS, type RoadsideFile, type RoadsideSignal } from '../../apps/client/src/world/wuse2/roadside/roadsideData.ts';

type XZ = [number, number];
const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const OUT = 'apps/client/public/geo/fictional/roadside.json';

/** Every built area: the window, then the sections, as the game derives them. */
export interface Area { id: string; t: LoadedTile; planned: boolean; plan: any; features: any[] }
export function areas(): Area[] {
  const G = 'apps/client/src/world/wuse2/geo/';
  const D = read(G + fs.readdirSync(path.join(ROOT, G)).find((f) => /benchmark.*\.json$|grey.*\.json$/.test(f))!), R = read(G + 'wuse2-roads.json');
  const w = D.terrain, span = w.step * (w.size - 1);
  const window = { id: 'wuse-2', name: 'Wuse II', districtId: 'wuse-2', offset: [0, 0], bounds: { min: w.origin, max: [w.origin[0] + span, w.origin[1] + w.step * (w.heights.length / w.size - 1)] }, base: '', files: {}, sides: { w: 'tile', e: 'tile', n: 'tile', s: 'tile' } } as unknown as TileIndexEntry;
  const features = (id: string) => read(`apps/client/public/geo/features/${id}.json`).features;
  const out: Area[] = [{ id: 'wuse-2', t: deriveTile(window, D, R), planned: true, plan: read(G + 'wuse2-district-plan.json'), features: features('wuse-2') }];
  for (const e of read('apps/client/public/geo/tiles/index.json').tiles as TileIndexEntry[]) {
    const dir = `apps/client/public${e.base}`, roads = read(dir + e.files.roads);
    const patch = e.id === LANE_TILE ? 'new-dawn-lane' : e.id === MOUTH_TILE ? 'estate-mouth' : null;
    if (patch) { const l = withLane(roads.layers, read(`apps/client/public/geo/fictional/${patch}.json`)); if (!l) throw new Error(`${patch}.json is for another build of ${e.id}`); roads.layers = l; }
    out.push({ id: e.id, t: deriveTile(e, read(dir + e.files.grey), roads), planned: !!e.files.plan, plan: e.files.plan ? read(dir + e.files.plan) : null, features: features(e.id) });
  }
  return out;
}
/** Point-in-surface tests over all the areas at once (a road runs on into the next section). */
export function surfaces(all: Area[]) {
  const test = (names: string[]) => {
    const grids = all.map((a) => ({ b: a.t.entry.bounds, g: names.filter((n) => a.t.layers[n]).map((n) => layerGrid(a.t.layers[n] as unknown as GridLayer)) }));
    return (x: number, z: number) => grids.some(({ b, g }) => x >= b.min[0] - 6 && x <= b.max[0] + 6 && z >= b.min[1] - 6 && z <= b.max[1] + 6 && g.some((q) => q.covers(x, z)));
  };
  return { road: test(['asphalt', 'markings']), kerb: test(['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb']), any: test(['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk']) };
}
/** Nothing of the test within r of the point. */
export const clearOf = (test: (x: number, z: number) => boolean, x: number, z: number, r: number) => {
  if (test(x, z)) return false;
  for (const k of r > 1.5 ? [r / 2, r] : [r]) for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; if (test(x + Math.cos(a) * k, z + Math.sin(a) * k)) return false; }
  return true;
};
/** Points on a grid, for "is another one within r". */
class Near {
  cells = new Map<string, XZ[]>();
  size: number;
  constructor(size: number) { this.size = size; }
  add(x: number, z: number) { const k = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`; const c = this.cells.get(k); if (c) c.push([x, z]); else this.cells.set(k, [[x, z]]); }
  within(x: number, z: number, r: number) {
    const n = Math.ceil(r / this.size), i0 = Math.floor(x / this.size), j0 = Math.floor(z / this.size);
    for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) for (const p of this.cells.get(`${i},${j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < r) return true;
    return false;
  }
}
const segDist = (x: number, z: number, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u); };
/** Places with their own ground, lights or trees. */
export const reserved = (x: number, z: number) =>
  inEstate(x, z) || estateDistance(x, z, 6) < 5 || segDist(x, z, D0, T) < 16
  || (x > PLOT.x0 - 4 && x < PLOT.x1 + 14 && z > PLOT.z0 - 4 && z < PLOT.z1 + 4)
  || Math.abs(townPad(x, z, 0)) > 1e-6 || Math.abs(townPad(x, z, 100) - 100) > 1e-6
  || Math.hypot(x - CITY_GATE_AT[0], z - CITY_GATE_AT[1]) < 17
  || Object.values(MISSION_DESTINATIONS).some((d) => Math.hypot(d.x - x, d.z - z) < 5);

interface Way { osmId: number; name: string | null; highway: string; oneway: boolean; points: XZ[]; width: number; kerbed: boolean }
const key = (p: XZ) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
const RANK: Record<string, number> = { primary: 3, secondary: 2, tertiary: 1 };
const random = (seed: number) => { let h = Math.imul(seed ^ 0x9e3779b9, 2654435761); return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; };

export function plan(all = areas()): RoadsideFile & { report: Record<string, unknown> } {
  const on = surfaces(all), ways = new Map<number, Way>();
  for (const a of all) {
    const meta = new Map(a.t.roadData.roads.map((r) => [r.osmId, r]));
    for (const r of a.t.grey.roads as any[]) { const m = meta.get(r.osmId); if (m && !ways.has(r.osmId)) ways.set(r.osmId, { osmId: r.osmId, name: r.name ?? null, highway: r.highway, oneway: !!r.oneway, points: r.points, width: m.widthM, kerbed: m.kerbed }); }
  }
  const roads = [...ways.values()].sort((a, b) => a.osmId - b.osmId);
  // junction nodes: where three or more road arms meet
  const arms = new Map<string, { w: Way; i: number; d: 1 | -1 }[]>();
  for (const w of roads) w.points.forEach((p, i) => { const l = arms.get(key(p)) ?? []; if (i > 0) l.push({ w, i, d: -1 }); if (i < w.points.length - 1) l.push({ w, i, d: 1 }); arms.set(key(p), l); });
  const junctions = new Near(20);
  for (const [k, l] of arms) if (l.length >= 3) { const [x, z] = k.split(',').map(Number); junctions.add(x, z); }
  const areaAt = (x: number, z: number) => all.find(({ t }) => t.inside(x, z));

  // ---- traffic lights: where two differently named larger roads meet, away from the mapped ones
  const mapped = all.flatMap((a) => a.features.filter((f) => f.kind === 'signals').map((f) => f.world as XZ));
  const nodes = [...arms].filter(([, l]) => {
    const big = l.filter((a) => RANK[a.w.highway]);
    return l.length >= 3 && !l.some((a) => /motorway|trunk/.test(a.w.highway)) && new Set(big.filter((a) => a.w.name).map((a) => a.w.name)).size >= 2;
  }).map(([k, l]) => ({ p: k.split(',').map(Number) as XZ, l, rank: l.reduce((s, a) => s + (RANK[a.w.highway] ?? 0), 0) })).sort((a, b) => b.rank - a.rank || a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  const used = new Set<number>(), signals: (RoadsideSignal & { area: string })[] = [], crossings: { at: XZ; roads: string[]; heads: number }[] = [], notes: string[] = [];
  nodes.forEach((n, i) => {
    if (used.has(i)) return;
    const group = nodes.filter((m, j) => !used.has(j) && Math.hypot(m.p[0] - n.p[0], m.p[1] - n.p[1]) < 45 && (used.add(j), true));
    const c: XZ = [group.reduce((s, m) => s + m.p[0], 0) / group.length, group.reduce((s, m) => s + m.p[1], 0) / group.length];
    const label = [...new Set(group.flatMap((m) => m.l.map((a) => a.w.name)).filter(Boolean))].join(' / ');
    if (mapped.some((m) => Math.hypot(m[0] - c[0], m[1] - c[1]) < 130)) { notes.push(`${label}: has mapped signals`); return; }
    if (crossings.some((m) => Math.hypot(m.at[0] - c[0], m.at[1] - c[1]) < 130)) { notes.push(`${label}: next to another`); return; }
    const inGroup = new Set(group.map((m) => key(m.p))); let heads: { at: XZ; into: XZ; w: Way; rank: number }[] = [];
    for (const m of group) for (const a of m.l) {
      if (a.w.highway === 'service' || (a.w.oneway && a.d === 1)) continue; // (a one-way road leaving)
      const back = 4 + Math.max(...m.l.filter((b) => b.w.name !== a.w.name).map((b) => b.w.width), 6) / 2;
      let left = back, q = a.w.points[a.i], at: XZ | null = null, into: XZ = [0, 0], inner = false;
      for (let k = a.i + a.d; k >= 0 && k < a.w.points.length; k += a.d) {
        const r = a.w.points[k], L = Math.hypot(r[0] - q[0], r[1] - q[1]);
        if (L >= left) { at = [q[0] + ((r[0] - q[0]) * left) / L, q[1] + ((r[1] - q[1]) * left) / L]; into = [(q[0] - r[0]) / L, (q[1] - r[1]) / L]; break; }
        if (inGroup.has(key(r))) { inner = true; break; }
        left -= L; q = r;
      }
      if (!at || inner) continue;
      // between the two carriageways of one crossing: not an approach
      const far = Math.hypot(at[0] - c[0], at[1] - c[1]);
      if (group.some((g) => g !== m && Math.hypot(g.p[0] - c[0], g.p[1] - c[1]) > far + 2 && (at![0] - g.p[0]) * into[0] + (at![1] - g.p[1]) * into[1] > 0 && segDist(g.p[0], g.p[1], at!, [at![0] - into[0] * 40, at![1] - into[1] * 40]) < 6)) continue;
      if (!heads.some((h) => Math.hypot(h.at[0] - at![0], h.at[1] - at![1]) < 3)) heads.push({ at, into, w: a.w, rank: RANK[a.w.highway] ?? 0 });
    }
    // a second line past the first one, between the two carriageways of a wide road, would hold cars in the middle of the crossing
    heads = heads.filter((h) => !heads.some((o) => {
      const x = h.at[0] - o.at[0], z = h.at[1] - o.at[1], along = x * o.into[0] + z * o.into[1];
      return o !== h && h.into[0] * o.into[0] + h.into[1] * o.into[1] > 0.85 && along > 3 && along < 50 && Math.abs(x * o.into[1] - z * o.into[0]) < 6;
    }));
    const main = [...heads].sort((a, b) => b.rank - a.rank || a.w.osmId - b.w.osmId)[0];
    const side = heads.map((h) => (Math.abs(h.into[0] * main.into[0] + h.into[1] * main.into[1]) > 0.7 ? 'main' : 'cross'));
    if (heads.length < 3 || new Set(side).size < 2) { notes.push(`${label}: ${heads.length} approaches, one direction`); return; }
    const area = areaAt(...c);
    if (!area || heads.some((h) => !area.t.inside(h.at[0], h.at[1]) || reserved(h.at[0], h.at[1]))) { notes.push(`${label}: across two sections`); return; }
    const made = heads.map((h, k): (RoadsideSignal & { area: string }) | null => {
      // the pole on the right of the traffic it stops, behind the kerb; where the corner is cut away, up to 8 m before the line
      for (const sg of [1, -1]) for (let back = 0; back <= 8; back += 1) for (let o = h.w.width / 2 + 0.7; o < h.w.width / 2 + (sg > 0 ? 3.5 : 9); o += 0.3) {
        const x = h.at[0] - h.into[1] * o * sg - h.into[0] * back, z = h.at[1] + h.into[0] * o * sg - h.into[1] * back;
        if (area.t.inside(x, z) && clearOf(on.road, x, z, 0.6)) return { area: area.id, osmNode: -(800000 + signals.length + k), world: [+h.at[0].toFixed(2), +h.at[1].toFixed(2)], pole: [+x.toFixed(2), +z.toFixed(2)], phase: side[k], road: { name: h.w.name, dir: [+h.into[0].toFixed(4), +h.into[1].toFixed(4)], widthM: h.w.width, oneway: h.w.oneway } };
      }
      return null;
    });
    if (made.some((m) => !m)) { notes.push(`${label}: no room for a pole`); return; }
    signals.push(...(made as (RoadsideSignal & { area: string })[]));
    crossings.push({ at: [Math.round(c[0]), Math.round(c[1])], roads: label.split(' / '), heads: heads.length });
  });

  // ---- what already stands by the roads
  const posts = new Near(10), lights = new Near(10), trees = new Near(10), walls: XZ[][] = [], lines: [XZ, XZ][] = [];
  for (const s of signals) posts.add(...s.pole);
  for (const a of all) {
    for (const f of a.features) posts.add(f.world[0], f.world[1]);
    for (const b of a.t.grey.buildings) walls.push(b.footprint as XZ[]);
    if (!a.plan) continue;
    for (const st of [...a.plan.streets, a.plan.ajesa]) {
      for (const l of st.furniture.lights) { lights.add(l.x, l.z); posts.add(l.x, l.z); }
      for (const p of [...st.furniture.poles, ...st.furniture.signs]) posts.add(p.x, p.z);
      for (const t of st.veg.trees) trees.add(t.x, t.z);
    }
    for (const c of a.plan.compounds) { for (const [p, q] of c.walls) lines.push([p, q]); if (c.apron) walls.push(c.apron); if (c.gate) posts.add(c.gate.centre[0], c.gate.centre[1]); }
    for (const f of a.plan.frontages) walls.push(f.paved);
  }
  const boxes = walls.map((r) => ({ r, x0: Math.min(...r.map((p) => p[0])), x1: Math.max(...r.map((p) => p[0])), z0: Math.min(...r.map((p) => p[1])), z1: Math.max(...r.map((p) => p[1])) }));
  const built = (x: number, z: number, r: number) => boxes.some((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && distToRing([x, z], b.r) < r) || lines.some(([p, q]) => Math.abs(p[0] - x) < 60 && Math.abs(p[1] - z) < 60 && segDist(x, z, p, q) < Math.min(r, 1.5));

  // ---- lights and trees, road by road, the larger roads first
  const out = new Map(all.map((a) => [a.id, { lights: [] as number[], trees: [] as number[] }]));
  const tally: Record<string, { m: number; lights: number; trees: number }> = {};
  const order = [...roads].sort((a, b) => +/service/.test(a.highway) - +/service/.test(b.highway) || (RANK[b.highway] ?? 0) - (RANK[a.highway] ?? 0) || a.osmId - b.osmId);
  for (const pass of ['lights', 'trees'] as const) for (const w of order) {
    const rnd = random(w.osmId + (pass === 'trees' ? 7 : 0)), small = w.highway === 'service', fast = /motorway|trunk/.test(w.highway);
    const palms = rnd() < 0.3, cum = [0];
    for (let k = 1; k < w.points.length; k++) cum.push(cum[k - 1] + Math.hypot(w.points[k][0] - w.points[k - 1][0], w.points[k][1] - w.points[k - 1][1]));
    const total = cum[cum.length - 1], count = (tally[w.highway] ??= { m: 0, lights: 0, trees: 0 });
    const at = (s: number) => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const a = w.points[k - 1], b = w.points[k], L = cum[k] - cum[k - 1] || 1, f = (s - cum[k - 1]) / L; return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as XZ, d: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as XZ }; };
    /** Out from the road's middle to the first spot off the surfaces. */
    const spot = (s: number, sg: number) => {
      if (s < 1 || s > total - 1) return null;
      const { p, d } = at(s), area = areaAt(...p), half = w.width / 2;
      if (!area || (area.planned && w.kerbed)) return null;
      const light = pass === 'lights', off = light ? (w.kerbed ? on.kerb : on.road) : on.any, gap = light ? (w.kerbed ? 0.5 : small ? 0.9 : 1.6) : w.kerbed ? 0.9 : small ? 1.9 : 3.2;
      for (let o = half + gap; o < half + (light ? 6 : 10); o += 0.3) {
        const x = Math.round((p[0] - d[1] * sg * o) * 10) / 10, z = Math.round((p[1] + d[0] * sg * o) * 10) / 10; // (as stored: to 10 cm)
        if (!clearOf(off, x, z, gap)) continue;
        if (!area.t.inside(x, z) || reserved(x, z) || junctions.within(x, z, light ? 8 : small ? 9 : 14) || posts.within(x, z, light ? 5 : 4.5)) return null;
        return { x, z, o, area, yaw: Math.atan2(d[1] * sg, -d[0] * sg) };
      }
      return null;
    };
    if (pass === 'lights') {
      const gap = small ? 40 : fast ? 36 : 32;
      for (let s0 = total < gap ? total / 2 : 8 + rnd() * 8, n = 0; s0 < total; s0 += gap, n++) {
        search: for (const sg of w.oneway ? [1, -1] : n % 2 && !small ? [-1, 1] : [1, -1]) for (const ds of [0, 3, -3, 6, -6, 9, -9]) {
          const q = spot(s0 + ds, sg);
          if (!q || lights.within(q.x, q.z, small ? 20 : 15) || trees.within(q.x, q.z, 4) || built(q.x, q.z, 1)) continue;
          lights.add(q.x, q.z); posts.add(q.x, q.z); count.lights++;
          out.get(q.area.id)!.lights.push(Math.round(q.x * 10), Math.round(q.z * 10), Math.round(q.area.t.ground(q.x, q.z) * 100), Math.round((q.yaw * 180) / Math.PI));
          break search;
        }
      }
      for (let s = 1; s < total; s += 2) { const a = areaAt(...at(s).p); if (a && !(a.planned && w.kerbed)) count.m += 2; }
    } else for (const sg of [1, -1]) {
      for (let s = 5 + rnd() * 9; s < total; s += (small ? 24 : fast ? 18 : 14) + rnd() * 8) {
        const q = [0, 2.5, -2.5].map((ds) => spot(s + ds, sg)).find((v) => v && !trees.within(v.x, v.z, 8));
        if (!q) continue;
        const r = rnd(), kind = palms ? (r < 0.75 ? 1 : 0) : r < 0.68 ? 0 : r < 0.8 ? 1 : r < 0.9 ? 2 : 3;
        // as tall as its place allows: the crown stays off buildings and mostly off the road
        const h = Math.min((small ? 4.4 : 6) + rnd() * (small ? 1.8 : 3), (q.o - w.width / 2) * 1.3 + 3.6);
        if (built(q.x, q.z, h * 0.42 + 0.3)) continue;
        trees.add(q.x, q.z); count.trees++;
        out.get(q.area.id)!.trees.push(Math.round(q.x * 10), Math.round(q.z * 10), Math.round((q.area.t.ground(q.x, q.z) - 0.05) * 100), Math.round(h * 10), kind, Math.floor(rnd() * 360));
      }
    }
  }
  const file: RoadsideFile = {
    note: `ARTISTIC: placed by rule (tools/geo/build-roadside.ts) along roads from OpenStreetMap, which maps none of these objects. Road data © OpenStreetMap contributors (ODbL).`,
    format: `lights: x dm, z dm, y cm, yaw deg; trees: x dm, z dm, y cm, height dm, kind (${TREE_KINDS.join(', ')}), yaw deg`,
    areas: Object.fromEntries(all.map((a) => [a.id, { ...out.get(a.id)!, signals: signals.filter((s) => s.area === a.id).map(({ area: _, ...s }) => s) }])),
  };
  return { ...file, report: { tally, crossings, notes } };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const t0 = Date.now(), { report, ...file } = plan(), text = JSON.stringify(file);
  fs.writeFileSync(path.join(ROOT, OUT), text);
  console.table(report.tally);
  console.log(JSON.stringify(report.crossings, null, 0).replaceAll('},{', '},\n{'));
  console.log((report.notes as string[]).join('\n'));
  const A = Object.values(file.areas);
  console.log(`${A.reduce((s, a) => s + a.lights.length / 4, 0)} lights, ${A.reduce((s, a) => s + a.trees.length / 6, 0)} trees, ${A.reduce((s, a) => s + a.signals.length, 0)} signal heads; ${(text.length / 1024).toFixed(0)} KB in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
