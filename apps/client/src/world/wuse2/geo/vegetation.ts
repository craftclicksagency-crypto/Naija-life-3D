/**
 * GEO-3C.2 vegetation for one street (dev viewer only): roadside shade trees, small ornamental
 * trees, palms, shrubs, low hedges and grass patches. Pure functions, no three.js
 * (tests/geo/vegetation.test.ts).
 *
 * Truth level: OSM maps no trees, hedges or planting beds on this street, so every placement is
 * ARTISTIC (types TYPICAL of Abuja streets: neem, Indian almond, flamboyant, frangipani, palms,
 * hedges). Placement follows rules, deterministic in the street and site index:
 *  - trunks stand off every road layer (asphalt, kerbs, gutter, drain, stone kerb), except tree
 *    pits on sidewalks wide enough to keep ≥ 1.2 m of walking width;
 *  - crowns stay ≥ 0.5 m clear of building footprints (no foliage through walls or roofs);
 *  - ≥ 3 m from streetlights, poles and signs, and crowns clear of the streetlight heads;
 *  - under overhead wires only trees that stay ≥ 2 m below the conductors;
 *  - nothing taller than 0.8 m within 15 m of a junction node (sight lines);
 *  - ≥ 3 m (along the street) from building entrances and driveway slabs.
 */
import { FURNITURE, type StreetFurniturePlan } from './streetFurniture.ts';

export type XZ = [number, number];
export type Species = 'neem' | 'almond' | 'flamboyant' | 'frangipani' | 'palm';

/** Species ranges (TYPICAL proportions): height (m), crown radius (m), colour (sRGB). */
export const SPECIES: Record<Species, { height: [number, number]; crown: [number, number]; leaf: string[]; trunk: string; big: boolean; note: string }> = {
  neem: { height: [7.5, 11], crown: [3.0, 4.4], leaf: ['#4a6036', '#506639', '#455a32'], trunk: '#5f564b', big: true, note: 'Azadirachta indica, dense rounded crown, the commonest Abuja street tree' },
  almond: { height: [7, 10], crown: [3.4, 4.8], leaf: ['#566b3d', '#5c7042', '#4f6338'], trunk: '#6a5f52', big: true, note: 'Terminalia catappa, horizontal tiered branches' },
  flamboyant: { height: [5.5, 7.5], crown: [4.0, 5.6], leaf: ['#526838', '#58703d', '#4b6233'], trunk: '#6b6158', big: true, note: 'Delonix regia, broad umbrella crown (not in bloom: dry-season look)' },
  frangipani: { height: [3.0, 4.4], crown: [1.5, 2.2], leaf: ['#58703f', '#5f7545'], trunk: '#857a6c', big: false, note: 'Plumeria, small ornamental tree, few white flowers' },
  palm: { height: [6, 8.5], crown: [2.4, 3.0], leaf: ['#5a6e3e', '#62744a'], trunk: '#8a7d6c', big: false, note: 'royal / foxtail palm at commercial frontages and corners' },
};

export interface TreePlaced { species: Species; x: number; z: number; y: number; height: number; crown: number; trunkScale: number; density: number; yaw: number; tint: number; seed: number; s: number; side: 1 | -1; zone: 'frontage' | 'sidewalk' }
export interface ShrubPlaced { x: number; z: number; y: number; radius: number; height: number; kind: 'shrub' | 'topiary'; seed: number; tint: number }
export interface HedgePlaced { a: [number, number, number]; b: [number, number, number]; height: number; width: number; seed: number }
export interface PatchPlaced { points: [number, number, number][]; seed: number }
export interface VegetationPlan { road: string; trees: TreePlaced[]; shrubs: ShrubPlaced[]; hedges: HedgePlaced[]; patches: PatchPlaced[]; skipped: string[]; truth: 'ARTISTIC' }

export interface VegInput {
  name: string;
  points: XZ[];
  widthM: number;
  junctionIndices: number[];
  buildings: { osmId: number; footprint: XZ[]; archetype: string; facesStreet: boolean; frontS: number | null; frontSide: 1 | -1 | null }[];
  /** Street furniture to keep clear of (GEO-3C.1). */
  columns: { x: number; z: number; kind: 'light' | 'pole' | 'sign' }[];
  lightHeads: { x: number; z: number; y: number }[];
  wires: [number, number, number][][];
  entrances: { s: number; side: 1 | -1 }[];
  groundY: (x: number, z: number) => number;
  onLayer: (layer: string, x: number, z: number) => boolean;
  /** District-wide planning; omitted = the approved Ajesa Street behaviour (identical output). */
  opts?: VegOpts;
}
export interface VegOpts {
  /** Mixed into the street seed. */
  seed?: number;
  /** Street-tree spacing range (m); default [9, 16]. */
  spacing?: [number, number];
  /** Planting already placed (other streets): trunks and hedges keep clear of these discs. */
  occupied?: { x: number; z: number; r: number }[];
  /** Compound walls (segments): trunks ≥ 0.8 m, hedges and shrubs ≥ 0.6 m away. */
  walls?: [XZ, XZ][];
  /** Forecourts and parking (polygons): no trees, hedges, shrubs or grass inside. */
  paved?: XZ[][];
  /** Species mix: 'major' roads lean on neem and almond shade trees. */
  mix?: 'major';
}

export const VEG = { junctionClear: 15, columnClear: 3, crownWallClear: 0.5, wireClear: 2, entranceClear: 3, walkWidth: 1.2 };
const ROAD_LAYERS = ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'];

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function inside(p: XZ, f: XZ[]) {
  let r = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) { const [xi, zi] = f[i], [xj, zj] = f[j]; if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r; }
  return r;
}
export function ringDistance(p: XZ, f: XZ[]) {
  let d = Infinity;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length], dx = bx - ax, dz = bz - az;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz));
  }
  return inside(p, f) ? -d : d;
}
const segDist = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };

/** Lowest wire height (absolute y) within `reach` m horizontally of p, or null. */
export function wireAbove(p: XZ, reach: number, wires: [number, number, number][][]) {
  let low: number | null = null;
  for (const w of wires) for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i];
    if (segDist(p, [a[0], a[2]], [b[0], b[2]]) < reach) low = Math.min(low ?? Infinity, Math.min(a[1], b[1]));
  }
  return low;
}

export function planVegetation(inp: VegInput): VegetationPlan {
  const pts = inp.points;
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const total = cum[cum.length - 1];
  const at = (s: number, side: 1 | -1, off: number) => {
    const t = Math.max(0, Math.min(total, s));
    let k = 1;
    while (k < pts.length - 1 && cum[k] < t) k++;
    const a = pts[k - 1], b = pts[k], L = cum[k] - cum[k - 1] || 1, f = (t - cum[k - 1]) / L;
    const dir: XZ = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], left: XZ = [-dir[1], dir[0]];
    return { x: a[0] + (b[0] - a[0]) * f + left[0] * off * side, z: a[1] + (b[1] - a[1]) * f + left[1] * off * side, dir, left };
  };
  const bandAt = (s: number, side: 1 | -1, layer: string, from: number, to: number): [number, number] | null => {
    let start: number | null = null;
    for (let off = from; off <= to; off += 0.1) { const q = at(s, side, off); const hit = inp.onLayer(layer, q.x, q.z); if (hit && start == null) start = off; if (!hit && start != null) return [start, off]; }
    return start == null ? null : [start, to];
  };
  const half = inp.widthM / 2;
  const junctionS = inp.junctionIndices.map((i) => cum[i]);
  const nearJunction = (s: number) => junctionS.some((js) => Math.abs(js - s) < VEG.junctionClear);
  const nearEntrance = (s: number, side: 1 | -1, extra = 0) => inp.entrances.some((e) => e.side === side && Math.abs(e.s - s) < VEG.entranceClear + extra);
  const onRoad = (x: number, z: number) => ROAD_LAYERS.some((l) => inp.onLayer(l, x, z));
  const plan: VegetationPlan = { road: inp.name, trees: [], shrubs: [], hedges: [], patches: [], skipped: [], truth: 'ARTISTIC' };
  // District context lists, reduced to what lies within 40 m of this street's bounding box.
  const o: VegOpts = (() => {
    const src = inp.opts ?? {};
    if (!src.occupied && !src.walls && !src.paved) return src;
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]), M = 40;
    const x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, z0 = Math.min(...zs) - M, z1 = Math.max(...zs) + M;
    const inBox = (q: XZ) => q[0] >= x0 && q[0] <= x1 && q[1] >= z0 && q[1] <= z1;
    return { ...src, occupied: src.occupied?.filter((c) => inBox([c.x, c.z])), walls: src.walls?.filter(([a, b]) => inBox(a) || inBox(b)), paved: src.paved?.filter((f) => f.some(inBox)) };
  })();
  const r = rngOf((0xa1e5a ^ Math.round(total * 10)) ^ (o.seed ?? 0));
  const [sp0, sp1] = o.spacing ?? [9, 16];
  const nearWall = (x: number, z: number, d: number) => (o.walls ?? []).some(([a, b]) => segDist([x, z], a, b) < d);
  const inPaved = (x: number, z: number, m = 0) => (o.paved ?? []).some((f) => ringDistance([x, z], f) < m);
  const occupiedAt = (x: number, z: number, d: number) => (o.occupied ?? []).some((c) => Math.hypot(c.x - x, c.z - z) < c.r + d);
  /** Clear of the district context (other streets' planting, walls, paving). */
  const siteFree = (x: number, z: number, d: number, wall: number) => !occupiedAt(x, z, d) && !nearWall(x, z, wall) && !inPaved(x, z, 0.3);
  const pick = <T,>(items: [T, number][]) => { const tot = items.reduce((s, [, w]) => s + w, 0); let x = r() * tot; for (const [v, w] of items) if ((x -= w) < 0) return v; return items[items.length - 1][0]; };
  const range = ([a, b]: [number, number]) => a + r() * (b - a);
  const nearest = (x: number, z: number) => { let best = { b: null as VegInput['buildings'][number] | null, d: Infinity }; for (const b of inp.buildings) { const d = ringDistance([x, z], b.footprint); if (d < best.d) best = { b, d }; } return best; };
  /** Commercial context: retail, commercial, plaza and office archetypes (H = house, U = unknown height). */
  const isCommercial = (a: string) => a === 'R' || a === 'C' || a === 'P' || a === 'O';

  /** Can a tree of this species/height/crown stand at (x, z)? Returns a reason if not. */
  const treeOk = (x: number, z: number, height: number, crown: number, sidewalk: boolean, big: boolean) => {
    if (!sidewalk && (onRoad(x, z) || inp.onLayer('sidewalk', x, z))) return 'trunk on a road layer';
    for (const b of inp.buildings) if (ringDistance([x, z], b.footprint) < crown + VEG.crownWallClear) return 'crown into a building';
    for (const c of inp.columns) if (Math.hypot(c.x - x, c.z - z) < VEG.columnClear) return `too close to a ${c.kind}`;
    for (const h of inp.lightHeads) if (Math.hypot(h.x - x, h.z - z) < crown + 1.2 && height > h.y - 1.5 - inp.groundY(x, z)) return 'crown into a streetlight';
    const w = wireAbove([x, z], crown + 1.0, inp.wires);
    if (w != null && (big || inp.groundY(x, z) + height > w - VEG.wireClear)) return 'under the overhead wires';
    for (const t of plan.trees) if (Math.hypot(t.x - x, t.z - z) < (t.crown + crown) * 0.75) return 'crowded';
    if (!siteFree(x, z, crown * 0.6, 0.8)) return 'occupied (other street, wall or paving)';
    return null;
  };

  // ---- street trees, both sides, irregular spacing (9–16 m), frontage strip or wide-sidewalk pits.
  let tries = 0;
  for (const side of [1, -1] as const) {
    for (let s = 6 + r() * 6; s < total - 4; s += sp0 + r() * (sp1 - sp0)) {
      if (nearJunction(s) || nearEntrance(s, side, 1)) continue;
      const sw = bandAt(s, side, 'sidewalk', half - 1, half + 9);
      const q0 = at(s, side, (sw?.[1] ?? half + 4) + 2), nb = nearest(q0.x, q0.z);
      const commercial = !!nb.b && nb.d < 25 && isCommercial(nb.b.archetype);
      let placed = false;
      for (let attempt = 0; attempt < 4 && !placed; attempt++) {
        tries++;
        // species by context: palms and almonds at commercial frontages, flamboyant and neem at homes
        let species: Species = commercial ? pick<Species>([['almond', 35], ['neem', 30], ['palm', 25], ['frangipani', 10]]) : o.mix === 'major' ? pick<Species>([['neem', 42], ['almond', 26], ['flamboyant', 12], ['frangipani', 12], ['palm', 8]]) : pick<Species>([['neem', 40], ['flamboyant', 25], ['almond', 15], ['frangipani', 12], ['palm', 8]]);
        if (attempt >= 2) species = 'frangipani'; // a smaller tree where a big one does not fit (wires, walls)
        const sp = SPECIES[species];
        const height = range(sp.height), crown = range(sp.crown);
        // Wide sidewalk (≥ 1.2 m walking width left): tree pit 0.7 m behind the kerb; else the frontage strip.
        let off: number, zone: 'frontage' | 'sidewalk';
        if (sw && sw[1] - sw[0] - 0.7 - 0.35 >= VEG.walkWidth && attempt === 0 && r() < 0.5) { off = sw[0] + 0.7; zone = 'sidewalk'; }
        else { off = (sw ? sw[1] : half + 3.5) + 0.8 + r() * 2.2 + (sp.big ? 1.0 : 0); zone = 'frontage'; }
        const ds = (r() - 0.5) * 2;
        const q = at(s + ds, side, off);
        const why = treeOk(q.x, q.z, height, crown, zone === 'sidewalk', sp.big);
        if (why) { if (attempt === 3) plan.skipped.push(`tree near s=${s.toFixed(0)} side ${side}: ${why}`); continue; }
        plan.trees.push({ species, x: q.x, z: q.z, y: inp.groundY(q.x, q.z) + (zone === 'sidewalk' ? 0.15 : 0), height, crown, trunkScale: 0.85 + r() * 0.3, density: 0.75 + r() * 0.25, yaw: r() * Math.PI * 2, tint: r(), seed: Math.floor(r() * 1e9), s: s + ds, side, zone });
        placed = true;
      }
    }
  }

  // ---- frontages: along each side, the strip behind the sidewalk is assigned to the nearest building.
  // Houses: low clipped hedge on the boundary (gaps at entrances, columns and trunks), shrubs and a
  // grass patch where the strip is deep enough. Commercial entrances: a pair of topiaries in planters.
  // Unknown-height placeholders get nothing.
  for (const side of [1, -1] as const) {
    type Sample = { s: number; off: number; b: VegInput['buildings'][number]; depth: number; ok: boolean };
    const samples: Sample[] = [];
    for (let st = 2; st < total - 2; st += 0.5) {
      const sw = bandAt(st, side, 'sidewalk', half - 1, half + 9);
      if (!sw) continue;
      const off = sw[1] + 0.45, q = at(st, side, off);
      if (onRoad(q.x, q.z) || inp.onLayer('sidewalk', q.x, q.z)) continue;
      const nb = nearest(q.x, q.z);
      if (!nb.b || nb.d > 30 || nb.b.archetype === 'U') continue;
      // hedges stay under the 0.8 m sight-line limit, so they may run to 6 m from the junction node
      const ok = nb.d >= 0.9 && !junctionS.some((js) => Math.abs(js - st) < 6) && !nearEntrance(st, side, -0.8)
        && !inp.columns.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.0)
        && !plan.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 0.7)
        && !inp.buildings.some((o) => ringDistance([q.x, q.z], o.footprint) < 0.6) && siteFree(q.x, q.z, 0.4, 0.6);
      samples.push({ s: st, off, b: nb.b, depth: nb.d, ok });
    }
    // Runs of consecutive samples on the same building.
    const runs: Sample[][] = [];
    for (const sm of samples) {
      const last = runs[runs.length - 1], prev = last?.[last.length - 1];
      if (prev && prev.b === sm.b && sm.s - prev.s < 0.75) last.push(sm); else runs.push([sm]);
    }
    const why = { junction: 0, entrance: 0, column: 0, tree: 0, wall: 0 };
    for (const sm of samples) if (!sm.ok) {
      const q = at(sm.s, side, sm.off);
      if (junctionS.some((js) => Math.abs(js - sm.s) < 6)) why.junction++; else if (nearEntrance(sm.s, side, -0.8)) why.entrance++; else if (inp.columns.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.0)) why.column++; else if (plan.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 0.7)) why.tree++; else why.wall++;
    }
    plan.skipped.push(`frontage side ${side}: ${samples.length / 2} m of strip, ${samples.filter((x) => x.ok).length / 2} m clear; blocked by junction ${why.junction / 2} m, entrance ${why.entrance / 2} m, column ${why.column / 2} m, trunk ${why.tree / 2} m, wall ${why.wall / 2} m; houses ${runs.filter((r) => r[0].b.archetype === 'H').length} runs`);
    for (const run of runs) {
      const bld = run[0].b;
      if (isCommercial(bld.archetype)) {
        if (!bld.facesStreet || bld.frontS == null || bld.frontSide !== side) continue;
        for (const u of [-3.2, 3.2]) {
          const st = bld.frontS + u, sm = run.find((x) => Math.abs(x.s - st) < 0.3);
          if (!sm || nearJunction(st)) continue;
          const q = at(st, side, sm.off + 0.45);
          if (onRoad(q.x, q.z) || inp.buildings.some((o) => ringDistance([q.x, q.z], o.footprint) < 0.8)) continue;
          if (inp.columns.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.5) || occupiedAt(q.x, q.z, 0.6) || nearWall(q.x, q.z, 0.6)) continue;
          plan.shrubs.push({ x: q.x, z: q.z, y: inp.groundY(q.x, q.z), radius: 0.45, height: 1.5 + r() * 0.4, kind: 'topiary', seed: Math.floor(r() * 1e9), tint: r() });
        }
        continue;
      }
      // Hedge pieces: consecutive ok samples, at most 8 m long (they follow the street's bends).
      let piece: Sample[] = [];
      const flush = () => {
        if (piece.length >= 5) {
          const p0 = piece[0], p1 = piece[piece.length - 1], off = piece.reduce((t, x) => t + x.off, 0) / piece.length;
          const A = at(p0.s, side, off), C = at(p1.s, side, off);
          plan.hedges.push({ a: [A.x, inp.groundY(A.x, A.z), A.z], b: [C.x, inp.groundY(C.x, C.z), C.z], height: 0.6 + r() * 0.18, width: 0.5, seed: Math.floor(r() * 1e9) });
        }
        piece = [];
      };
      for (const sm of run) { if (!sm.ok) { flush(); continue; } piece.push(sm); if (piece.length >= 17) { const last = piece[piece.length - 1]; flush(); piece = [last]; } }
      flush();
      // Shrubs every 5–8 m behind the hedge, and grass patches where the strip is ≥ 3 m deep.
      for (let k = 2 + Math.floor(r() * 4); k < run.length - 2; k += 10 + Math.floor(r() * 6)) {
        const sm = run[k];
        if (nearJunction(sm.s)) continue;
        const radius = 0.45 + r() * 0.35, height = 0.6 + r() * 0.5;
        const q = at(sm.s + (r() - 0.5), side, sm.off + 0.6 + radius);
        if (onRoad(q.x, q.z) || inp.buildings.some((o) => ringDistance([q.x, q.z], o.footprint) < radius + 0.3)) continue;
        if (plan.trees.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 1.2) || inp.columns.some((c) => Math.hypot(c.x - q.x, c.z - q.z) < 1.2) || !siteFree(q.x, q.z, radius, radius + 0.3)) continue;
        plan.shrubs.push({ x: q.x, z: q.z, y: inp.groundY(q.x, q.z), radius, height, kind: 'shrub', seed: Math.floor(r() * 1e9), tint: r() });
      }
      for (let k = 0; k + 8 < run.length; k += 14 + Math.floor(r() * 8)) {
        const seg = run.slice(k, k + 8 + Math.floor(r() * 8));
        const depth = Math.min(...seg.map((x) => x.depth));
        if (depth < 3) continue;
        const d0 = seg[0].off + 0.4, d1 = seg[0].off + Math.min(depth - 0.8, 3.5);
        if (d1 - d0 < 1) continue;
        const s0 = seg[0].s, s1 = seg[seg.length - 1].s;
        const cs = [at(s0, side, d0), at(s1, side, d0), at(s1, side, d1), at(s0, side, d1)];
        if (cs.some((c) => onRoad(c.x, c.z) || inp.onLayer('sidewalk', c.x, c.z) || inp.buildings.some((o) => ringDistance([c.x, c.z], o.footprint) < 0.5))) continue;
        if (o.walls || o.paved || o.occupied) {
          // no patch across a wall, into paving or over other planting (3 × 3 samples)
          let bad = false;
          for (const u of [0.1, 0.5, 0.9]) for (const w of [0.1, 0.5, 0.9]) {
            const x = cs[0].x + (cs[1].x - cs[0].x) * u + (cs[3].x - cs[0].x) * w, z = cs[0].z + (cs[1].z - cs[0].z) * u + (cs[3].z - cs[0].z) * w;
            if (!siteFree(x, z, 0, 0.3)) bad = true;
          }
          if (bad) continue;
        }
        plan.patches.push({ points: cs.map((c) => [c.x, inp.groundY(c.x, c.z) + 0.04, c.z] as [number, number, number]), seed: Math.floor(r() * 1e9) });
      }
    }
  }
  if (tries === 0) plan.skipped.push('no tree sites');
  return plan;
}

/**
 * Vegetation input from the street-furniture context (same street, junctions and nearby buildings):
 * building fronts projected on the street, furniture columns, streetlight heads and wires to avoid.
 */
export function vegInputFrom(a: {
  name: string; points: XZ[]; widthM: number; junctionIndices: number[];
  near: { osmId: number; footprint: XZ[]; frontToward: XZ | null; archetype: string }[];
  furniture: StreetFurniturePlan;
  groundY: (x: number, z: number) => number;
  onLayer: (layer: string, x: number, z: number) => boolean;
}): VegInput {
  const pts = a.points;
  const project = (q: XZ) => {
    let best = { d: Infinity, s: 0, side: 1 as 1 | -1 }, acc = 0;
    for (let k = 1; k < pts.length; k++) {
      const p0 = pts[k - 1], p1 = pts[k], dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz) || 1;
      const u = Math.max(0, Math.min(L, ((q[0] - p0[0]) * dx + (q[1] - p0[1]) * dz) / L));
      const px = p0[0] + (dx / L) * u, pz = p0[1] + (dz / L) * u, d = Math.hypot(q[0] - px, q[1] - pz);
      if (d < best.d) best = { d, s: acc + u, side: ((q[0] - px) * -dz + (q[1] - pz) * dx) >= 0 ? 1 : -1 };
      acc += L;
    }
    return best;
  };
  const buildings = a.near.map((n) => {
    const fr = n.frontToward ? project(n.frontToward) : null;
    const facesStreet = !!fr && fr.d < 20;
    return { osmId: n.osmId, footprint: n.footprint, archetype: n.archetype, facesStreet, frontS: facesStreet ? fr!.s : null, frontSide: facesStreet ? fr!.side : null };
  });
  const f = a.furniture;
  const head = (it: { x: number; z: number; y: number; yaw: number }) => ({ x: it.x + Math.sin(it.yaw) * (FURNITURE.light.armLength + 0.3), z: it.z + Math.cos(it.yaw) * (FURNITURE.light.armLength + 0.3), y: it.y + FURNITURE.light.height - 0.3 });
  return {
    name: a.name, points: pts, widthM: a.widthM, junctionIndices: a.junctionIndices, buildings,
    columns: [...f.lights.map((l) => ({ x: l.x, z: l.z, kind: 'light' as const })), ...f.poles.map((l) => ({ x: l.x, z: l.z, kind: 'pole' as const })), ...f.signs.map((l) => ({ x: l.x, z: l.z, kind: 'sign' as const }))],
    lightHeads: f.lights.map(head),
    wires: f.wires.map((w) => w.points),
    entrances: [...buildings.filter((b) => b.facesStreet).map((b) => ({ s: b.frontS!, side: b.frontSide! })), ...f.slabs.map((x) => ({ s: x.s, side: x.side }))],
    groundY: a.groundY, onLayer: a.onLayer,
  };
}
