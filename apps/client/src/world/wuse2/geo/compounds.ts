/**
 * Residential compounds (dev viewer only): perimeter walls, gate pillars, sliding or double-leaf
 * vehicle gates, pedestrian gates and driveway aprons around houses. Pure functions, no three.js
 * (tests/geo/district.test.ts).
 *
 * Truth level: parcel boundaries are not mapped, so every wall, gate and apron is ARTISTIC. Walls
 * are placed conservatively around the VERIFIED footprint (a rectangle aligned with the house
 * front, set back by rule) and shrunk wherever they would meet anything:
 *  - never on a road layer, and ≥ 1.2 m behind the sidewalk (room for the boundary hedge strip);
 *  - ≥ 0.5 m from every other footprint; never through another compound (the neighbour's wall
 *    is shared instead);
 *  - clear of placed trees, streetlights, poles, signs and hedges.
 * Sides with less than 0.7 m of room are left open. The gate sits on the front wall where the
 * house front faces a road; the apron runs from the gate to the road or sidewalk.
 */
import { orient, outward, rng, type XZ } from './buildingKit.ts';
import { distToRing } from './streetFurniture.ts';

export const COMPOUND = { sidewalkMargin: 1.2, buildingClear: 0.5, minSide: 0.7, gateWidth: 3.6, pedWidth: 1.0, pillar: 0.45, minRun: 1.5 };
const ROAD_LAYERS = ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'];
export const WALL_COLOURS = ['#e4dccb', '#d9cdb4', '#cfc9bd', '#e8e2d6', '#c9b89a', '#d6d2c2', '#bfb6a6', '#d8c6a8'];
export const GATE_COLOURS = ['#26282b', '#3a3d40', '#1f3b2c', '#4a2626', '#25324a', '#5b5f63'];
export type WallStyle = 'plain' | 'piered' | 'railing' | 'stone-base';

export interface CompoundIn { osmId: number; footprint: XZ[]; frontEdge: number; floor0: number; frontRoadDist: number }
export interface Obstacle { x: number; z: number; r: number }
export interface Gate { centre: XZ; along: XZ; out: XZ; width: number; kind: 'sliding' | 'double'; colour: string; ped: XZ; pedWidth: number }
export interface Compound {
  osmId: number; style: WallStyle; colour: string; height: number; y: number; security: boolean;
  /** Wall runs (after the gate opening is cut out). */
  walls: [XZ, XZ][];
  pillars: XZ[];
  gate: Gate | null;
  /** Driveway apron from the gate to the road (polygon), or null. */
  apron: XZ[] | null;
  /** Front yard depth (m) between the house front and the front wall. */
  frontYard: number;
  /** The compound rectangle (ARTISTIC, not a surveyed parcel). */
  rect: XZ[];
  frame: { o: XZ; u: XZ; v: XZ; u0: number; u1: number; v0: number; v1: number };
  truth: 'ARTISTIC';
}
export interface CompoundCtx {
  onLayer: (layer: string, x: number, z: number) => boolean;
  groundY: (x: number, z: number) => number;
  buildings: { osmId: number; footprint: XZ[] }[];
  obstacles: Obstacle[];
  /** Segments (hedges) the walls and aprons must not cross. */
  hedges: [XZ, XZ][];
  bounds: { min: XZ; max: XZ };
}

const segDist = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
export const pointSegDist = segDist;
function segCross(a: XZ, b: XZ, c: XZ, d: XZ) {
  const o = (p: XZ, q: XZ, r: XZ) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}

/** Plan compounds for houses (deterministic in OSM id). Later compounds share earlier walls. */
export function planCompounds(houses: CompoundIn[], ctx: CompoundCtx): { compounds: Compound[]; skipped: string[] } {
  const out: Compound[] = [], skipped: string[] = [];
  const placedWalls: [XZ, XZ][] = [];
  const onRoad = (x: number, z: number) => ROAD_LAYERS.some((l) => ctx.onLayer(l, x, z));
  // Per-house local lists (within 45 m of the house), refreshed for each house.
  let near = { buildings: ctx.buildings, obstacles: ctx.obstacles, hedges: ctx.hedges, walls: placedWalls };
  /** Can a wall stand at p (n = outward direction of that side, for the sidewalk margin)? */
  const wallOk = (p: XZ, n: XZ, self: number) => {
    const [x, z] = p;
    if (x < ctx.bounds.min[0] || z < ctx.bounds.min[1] || x > ctx.bounds.max[0] || z > ctx.bounds.max[1]) return false;
    if (onRoad(x, z) || ctx.onLayer('sidewalk', x, z)) return false;
    for (const t of [0.6, COMPOUND.sidewalkMargin]) if (ctx.onLayer('sidewalk', x + n[0] * t, z + n[1] * t) || onRoad(x + n[0] * t, z + n[1] * t)) return false;
    for (const b of near.buildings) if (b.osmId !== self && distToRing(p, b.footprint) < COMPOUND.buildingClear) return false;
    for (const o of near.obstacles) if (Math.hypot(o.x - x, o.z - z) < o.r) return false;
    for (const [a, c] of near.hedges) if (segDist(p, a, c) < 0.5) return false;
    for (const [a, c] of near.walls) if (segDist(p, a, c) < 0.4) return false;
    return true;
  };
  for (const h of [...houses].sort((a, b) => a.osmId - b.osmId)) {
    const r = rng(h.osmId ^ 0x5c0b);
    const cx = h.footprint.reduce((t, q) => t + q[0], 0) / h.footprint.length, cz = h.footprint.reduce((t, q) => t + q[1], 0) / h.footprint.length;
    const R = 45 + Math.max(...h.footprint.map((q) => Math.hypot(q[0] - cx, q[1] - cz)));
    const close = (q: XZ) => Math.hypot(q[0] - cx, q[1] - cz) < R;
    near = { buildings: ctx.buildings.filter((b) => b.footprint.some(close)), obstacles: ctx.obstacles.filter((o) => close([o.x, o.z])), hedges: ctx.hedges.filter(([a, b]) => close(a) || close(b)), walls: placedWalls.filter(([a, b]) => close(a) || close(b)) };
    const f = orient(h.footprint), i = h.frontEdge, A = f[i], B = f[(i + 1) % f.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const u: XZ = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = outward(A, B); // v: out of the front
    const o = A;
    const U = f.map((p) => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]), V = f.map((p) => (p[0] - o[0]) * v[0] + (p[1] - o[1]) * v[1]);
    const base = { u0: Math.min(...U), u1: Math.max(...U), v0: Math.min(...V), v1: Math.max(...V) };
    const P = (uu: number, vv: number): XZ => [o[0] + u[0] * uu + v[0] * vv, o[1] + u[1] * uu + v[1] * vv];
    // desired setbacks: front 3.5–7 m (driveway), sides 1.2–3 m, back 1–2.5 m
    const want = { front: 3.5 + r() * 3.5, back: 1.0 + r() * 1.5, right: 1.2 + r() * 1.8, left: 1.2 + r() * 1.8 };
    const got = { front: 0, back: 0, right: 0, left: 0 };
    const sideLine = (k: keyof typeof got, t: number, ext: typeof want): { pts: XZ[]; n: XZ } => {
      const pts: XZ[] = [];
      const a0 = base.u0 - ext.left, a1 = base.u1 + ext.right, b0 = base.v0 - ext.back, b1 = base.v1 + ext.front;
      if (k === 'front' || k === 'back') { const vv = k === 'front' ? base.v1 + t : base.v0 - t; for (let x = a0; x <= a1 + 1e-6; x += 0.8) pts.push(P(x, vv)); pts.push(P(a1, vv)); return { pts, n: k === 'front' ? v : [-v[0], -v[1]] }; }
      const uu = k === 'right' ? base.u1 + t : base.u0 - t; for (let y = b0; y <= b1 + 1e-6; y += 0.8) pts.push(P(uu, y)); pts.push(P(uu, b1));
      return { pts, n: k === 'right' ? u : [-u[0], -u[1]] };
    };
    for (const k of ['front', 'back', 'right', 'left'] as const) {
      let last = 0;
      for (let t = 0.3; t <= want[k] + 1e-6; t += 0.25) {
        const { pts, n } = sideLine(k, t, { ...want, [k]: 0 } as typeof want);
        // only the middle part of the side (corners are checked in the final pass)
        const mid = pts.slice(1, -1);
        if (!mid.every((p) => wallOk(p, n, h.osmId))) break;
        last = t;
      }
      got[k] = last;
    }
    // Final pass: walls along each side at the chosen setbacks, split where anything conflicts.
    const ext = { front: got.front, back: got.back, right: got.right, left: got.left };
    const runs: { k: keyof typeof got; a: XZ; b: XZ; n: XZ }[] = [];
    for (const k of ['front', 'back', 'right', 'left'] as const) {
      if (got[k] < COMPOUND.minSide) continue;
      const { pts, n } = sideLine(k, got[k], ext);
      let start: XZ | null = null, prev: XZ | null = null;
      const flush = () => { if (start && prev && Math.hypot(prev[0] - start[0], prev[1] - start[1]) >= COMPOUND.minRun) runs.push({ k, a: start, b: prev, n }); start = null; };
      for (const p of pts) { if (wallOk(p, n, h.osmId)) { if (!start) start = p; prev = p; } else { flush(); prev = null; } }
      flush();
    }
    if (!runs.length) { skipped.push(`compound ${h.osmId}: no room for walls`); continue; }
    const style: WallStyle = (['plain', 'piered', 'railing', 'stone-base'] as const)[Math.floor(r() * 4)];
    const colour = WALL_COLOURS[Math.floor(r() * WALL_COLOURS.length)];
    const height = style === 'railing' ? 2.2 : 1.9 + r() * 0.7;
    const security = style !== 'railing' && r() < 0.35;
    // Gate: on the front wall first (nearest the house front middle), else on any other wall run;
    // the apron must reach the sidewalk or road (≤ 25 m) through a clear corridor.
    let gate: Gate | null = null, apron: XZ[] | null = null;
    const walls: [XZ, XZ][] = [], pillars: XZ[] = [];
    const W = COMPOUND.gateWidth, PW = COMPOUND.pedWidth, PL = COMPOUND.pillar, open = W + PW + 3 * PL;
    const fm: XZ = P((base.u0 + base.u1) / 2, base.v1);
    const runLen = (x: (typeof runs)[number]) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]);
    const order = runs.filter((x) => runLen(x) >= open + 1.2).sort((x, y) => (x.k === 'front' ? 0 : 1) - (y.k === 'front' ? 0 : 1) || runLen(y) - runLen(x));
    let gateRun: (typeof runs)[number] | null = null, gc = 0;
    for (const run of order) {
      const Lr = runLen(run), al: XZ = [(run.b[0] - run.a[0]) / Lr, (run.b[1] - run.a[1]) / Lr], n = run.n;
      const Q = (c: number, t: number): XZ => [run.a[0] + al[0] * c + n[0] * t, run.a[1] + al[1] * c + n[1] * t];
      const lo = 0.6 + open / 2, hi = Lr - 0.6 - open / 2;
      const proj = (fm[0] - run.a[0]) * al[0] + (fm[1] - run.a[1]) * al[1];
      const target = Math.max(lo, Math.min(hi, run.k === 'front' ? proj : Lr / 2));
      for (const ds of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 8, -8]) {
        const c = target + ds;
        if (c < lo || c > hi) continue;
        let depth = 0, hitRoad = false, blocked = false;
        for (let t = 0.25; t <= 25; t += 0.25) {
          const across = [-open / 2, -open / 4, 0, open / 4, open / 2].map((d) => Q(c + d, t));
          if (across.some(([x, z]) => onRoad(x, z) || ctx.onLayer('sidewalk', x, z))) { hitRoad = true; break; }
          if (across.some((q) => near.buildings.some((bd) => distToRing(q, bd.footprint) < 0.3) || near.obstacles.some((ob) => Math.hypot(ob.x - q[0], ob.z - q[1]) < Math.min(ob.r, 1.0)) || near.walls.some(([w0, w1]) => segDist(q, w0, w1) < 0.3))) { blocked = true; break; }
          depth = t;
        }
        const g0 = Q(c - open / 2, 0), g1 = Q(c + open / 2, 0), e0 = Q(c - open / 2, depth + 0.3), e1 = Q(c + open / 2, depth + 0.3);
        if (near.hedges.some(([h0, h1]) => segCross(g0, e0, h0, h1) || segCross(g1, e1, h0, h1) || segCross(Q(c, 0), Q(c, depth + 0.3), h0, h1))) blocked = true;
        if (blocked || !hitRoad) continue;
        gateRun = run; gc = c;
        apron = depth > 0.2 ? [g0, g1, e1, e0] : null;
        break;
      }
      if (gateRun) break;
    }
    for (const run of runs) {
      if (run !== gateRun) { walls.push([run.a, run.b]); continue; }
      const Lr = runLen(run), al: XZ = [(run.b[0] - run.a[0]) / Lr, (run.b[1] - run.a[1]) / Lr];
      const Q = (c: number): XZ => [run.a[0] + al[0] * c, run.a[1] + al[1] * c];
      const pedLeft = gc > Lr - gc; // pedestrian gate on the side with more wall
      const vehC = pedLeft ? gc + (PW + PL) / 2 : gc - (PW + PL) / 2;
      const pedC = pedLeft ? vehC - W / 2 - PL - PW / 2 : vehC + W / 2 + PL + PW / 2;
      const o0 = gc - open / 2, o1 = gc + open / 2;
      if (o0 >= 0.3) walls.push([run.a, Q(o0)]);
      if (Lr - o1 >= 0.3) walls.push([Q(o1), run.b]);
      pillars.push(Q(o0 + PL / 2), Q(o1 - PL / 2), Q(pedLeft ? vehC - W / 2 - PL / 2 : vehC + W / 2 + PL / 2));
      gate = { centre: Q(vehC), along: al, out: run.n, width: W, kind: r() < 0.55 ? 'sliding' : 'double', colour: GATE_COLOURS[Math.floor(r() * GATE_COLOURS.length)], ped: Q(pedC), pedWidth: PW };
    }
    if (style === 'piered') for (const [a, b] of walls) {
      const Lw = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(Lw / 3));
      for (let k = 0; k <= n; k++) pillars.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    placedWalls.push(...walls);
    const rect = [P(base.u0 - ext.left, base.v0 - ext.back), P(base.u1 + ext.right, base.v0 - ext.back), P(base.u1 + ext.right, base.v1 + ext.front), P(base.u0 - ext.left, base.v1 + ext.front)];
    out.push({ osmId: h.osmId, style, colour, height, y: h.floor0, security, walls, pillars, gate, apron, frontYard: got.front, rect, frame: { o, u, v, u0: base.u0 - ext.left, u1: base.u1 + ext.right, v0: base.v0 - ext.back, v1: base.v1 + ext.front }, truth: 'ARTISTIC' });
    if (!gate) skipped.push(`compound ${h.osmId}: no gate site with a clear approach (front open or too short)`);
  }
  return { compounds: out, skipped };
}
