/**
 * GEO-3C.1 street furniture for one street (dev viewer only): solar streetlights, utility poles
 * with overhead wires, street-name signs, drain grates and driveway crossing slabs. Pure
 * functions, no three.js (tests/geo/street-furniture.test.ts).
 *
 * Truth levels:
 *  - VERIFIED: street names on the signs (OSM `name` of the two roads at a mapped junction node).
 *  - TYPICAL: the object types and the kerb profile (Wuse 2 reference photograph: tall solar
 *    streetlights, slab drain channel); sizes follow common Abuja practice.
 *  - ARTISTIC: every position. No streetlight, pole, sign, grate or driveway is mapped in OSM here,
 *    so they are placed by rule (spacing, clearances), never presented as surveyed.
 *
 * Clearances: everything stands on the estimated GEO-3A sidewalk or drain channel, never on the
 * carriageway; columns stay ≥ 1.0 m from building footprints, keep ≥ 1.2 m of walking width on
 * the sidewalk side, and stay ≥ 10 m from junction nodes (sight lines); wires keep ≥ 1.0 m from
 * every building (horizontally, or above its recorded top) and ≥ 5.5 m above the road.
 */
export type XZ = [number, number];

/** GEO-3A cross-section (wuse2-roads.json crossSection), metres from the carriageway edge. */
export const PROFILE = { edgeKerb: 0.16, gutter: 0.28, drain: 0.45, stoneKerb: 0.2, sidewalk: 2.0, sidewalkHeight: 0.15 };
const KERB_OUT = PROFILE.edgeKerb + PROFILE.gutter + PROFILE.drain + PROFILE.stoneKerb; // 1.09 m

export const FURNITURE = {
  // Solar streetlight proportions as commonly installed in Abuja (8–9 m column, 1.5–2 m arm).
  light: { spacing: 32, offsetBehindKerb: 0.6, height: 8.2, armLength: 1.7 },
  // Low-voltage distribution: spans of 30–40 m are usual on residential streets.
  pole: { spacing: 36, maxSpan: 45, offsetBehindKerb: 0.55, height: 9.0, crossArm: 1.8, wireHeights: [8.75, 8.75, 8.75], wireSpread: [-0.75, 0, 0.75], sagPerM: 0.012 },
  grate: { spacing: 12, length: 0.9, width: 0.42 },
  slab: { length: 3.2 },
  junctionClear: 10,
  /** Columns keep this far (m, along the street) from building entrances and driveways. */
  entranceClear: 2.5,
  footprintClear: 1.0,
  wireBuildingClear: 1.0,
  wireMinHeight: 5.5,
};

export type Truth = 'VERIFIED' | 'TYPICAL' | 'ARTISTIC';
export interface Placed { x: number; z: number; y: number; yaw: number; side: 1 | -1; s: number }
export interface SignPlaced extends Placed {
  names: [string, string];
  /** Heading (rad, same convention as yaw) of the cross street at the junction, for the second blade. */
  crossYaw: number | null;
  truth: { text: 'VERIFIED'; position: 'ARTISTIC' };
}
export interface Wire { points: [number, number, number][] }
export interface StreetFurniturePlan {
  road: string;
  lights: Placed[];
  poles: Placed[];
  wires: Wire[];
  signs: SignPlaced[];
  grates: Placed[];
  /** Driveway slabs: across = offsets (m from the centreline) from the gutter's road edge to the sidewalk edge. */
  slabs: (Placed & { building: number; across: [number, number]; offsetMid: number })[];
  skipped: string[];
  truth: Record<string, Truth>;
}

export interface StreetInput {
  name: string;
  points: XZ[];
  widthM: number;
  /** Junction nodes on this road (indices into points) with the other roads' names (null if unnamed). */
  junctions: { index: number; with: (string | null)[]; withDirs?: (XZ | null)[] }[];
  buildings: { osmId: number; footprint: XZ[]; top: number | null; groundY: number; frontToward: XZ | null }[];
  groundY: (x: number, z: number) => number;
  /** Point on a named GEO-3A layer ('sidewalk', 'drain', 'asphalt', ...). */
  onLayer: (layer: string, x: number, z: number) => boolean;
  /** Per-street adaptation (district-wide planning); omitted = the approved Ajesa Street defaults. */
  opts?: StreetOpts;
}
export interface StreetOpts {
  lightSpacing?: number;
  lightPhase?: number;
  /** false: no utility poles or wires (major roads). */
  poles?: boolean;
  poleSpacing?: number;
  polePhase?: number;
  /** Columns already placed on other streets: keep ≥ 6 m away (junction corners, dual carriageways). */
  avoid?: { x: number; z: number }[];
  /** Extra entrances (e.g. compound gates) facing this street. */
  entrances?: { at: XZ; building: number }[];
  /** Signs already placed on other streets (same name pair within 60 m is not repeated). */
  signsPlaced?: { x: number; z: number; names: string[] }[];
}

const sub = (a: XZ, b: XZ): XZ => [a[0] - b[0], a[1] - b[1]];
const len = (a: XZ) => Math.hypot(a[0], a[1]);
function inside(p: XZ, f: XZ[]) {
  let r = false;
  for (let i = 0, j = f.length - 1; i < f.length; j = i++) {
    const [xi, zi] = f[i], [xj, zj] = f[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
}
export function distToRing(p: XZ, f: XZ[]) {
  let d = Infinity;
  for (let i = 0; i < f.length; i++) {
    const [ax, az] = f[i], [bx, bz] = f[(i + 1) % f.length];
    const dx = bx - ax, dz = bz - az;
    const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(p[0] - ax - u * dx, p[1] - az - u * dz));
  }
  return inside(p, f) ? -d : d;
}

/** Arc-length parametrisation of a polyline: point, unit tangent and left normal at distance s. */
function sampler(points: XZ[]) {
  const cum = [0];
  for (let k = 1; k < points.length; k++) cum.push(cum[k - 1] + len(sub(points[k], points[k - 1])));
  const total = cum[cum.length - 1];
  const at = (s: number) => {
    const t = Math.max(0, Math.min(total, s));
    let k = 1;
    while (k < points.length - 1 && cum[k] < t) k++;
    const a = points[k - 1], b = points[k], L = cum[k] - cum[k - 1] || 1;
    const f = (t - cum[k - 1]) / L;
    const dir: XZ = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] as XZ, dir, left: [-dir[1], dir[0]] as XZ };
  };
  return { at, total, cum };
}

/** Plan GEO-3C.1 furniture along one street (deterministic). */
export function planStreetFurniture(inp: StreetInput): StreetFurniturePlan {
  const S = sampler(inp.points);
  const half = inp.widthM / 2;
  const plan: StreetFurniturePlan = {
    road: inp.name, lights: [], poles: [], wires: [], signs: [], grates: [], slabs: [], skipped: [],
    truth: { lights: 'ARTISTIC', poles: 'ARTISTIC', wires: 'ARTISTIC', signText: 'VERIFIED', signPosition: 'ARTISTIC', grates: 'ARTISTIC', slabs: 'ARTISTIC', types: 'TYPICAL' },
  };
  const junctionS = inp.junctions.map((j) => S.cum[j.index]);
  const nearJunction = (s: number, clear: number) => junctionS.some((js) => Math.abs(js - s) < clear);
  const at = (s: number, side: 1 | -1, offset: number) => { const q = S.at(s); return { q, x: q.p[0] + q.left[0] * offset * side, z: q.p[1] + q.left[1] * offset * side }; };
  const yawOf = (dir: XZ, side: 1 | -1) => Math.atan2(dir[0] * -side, dir[1] * -side); // facing the road
  /** First continuous run of a layer when walking out from the centreline at s (0.1 m steps), or null. */
  const bandAt = (s: number, side: 1 | -1, layer: string, from = half - 1, to = half + 9): [number, number] | null => {
    let start: number | null = null;
    for (let off = from; off <= to; off += 0.1) {
      const { x, z } = at(s, side, off);
      const hit = inp.onLayer(layer, x, z);
      if (hit && start == null) start = off;
      if (!hit && start != null) return [start, off];
    }
    return start == null ? null : [start, to];
  };
  const footprintOk = (x: number, z: number, clear: number) => inp.buildings.every((b) => distToRing([x, z], b.footprint) >= clear);
  /** A column on the sidewalk: its base and a 0.3 m ring around it on the sidewalk, and walking room behind. */
  const columnOk = (x: number, z: number, q: { left: XZ }, side: 1 | -1) => {
    if (!inp.onLayer('sidewalk', x, z)) return false;
    for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (!inp.onLayer('sidewalk', x + dx, z + dz) && !inp.onLayer('stoneKerb', x + dx, z + dz)) return false;
    // walking width: 1.2 m of sidewalk beyond the column, away from the road
    const bx = x + q.left[0] * side * 1.3, bz = z + q.left[1] * side * 1.3;
    if (!inp.onLayer('sidewalk', bx, bz)) return false;
    return footprintOk(x, z, FURNITURE.footprintClear);
  };
  // Entrances: where a building's front faces this street (its driveway crosses the drain there).
  const entrances: { s: number; side: 1 | -1; building: number }[] = [];
  const fronts = [...inp.buildings.filter((b) => b.frontToward).map((b) => ({ osmId: b.osmId, frontToward: b.frontToward! })), ...(inp.opts?.entrances ?? []).map((e) => ({ osmId: e.building, frontToward: e.at }))];
  for (const b of fronts) {
    let best = { d: Infinity, s: 0, side: 1 as 1 | -1 };
    for (let s = 0; s <= S.total; s += 0.5) {
      const q = S.at(s);
      const d = Math.hypot(q.p[0] - b.frontToward[0], q.p[1] - b.frontToward[1]);
      if (d < best.d) best = { d, s, side: ((b.frontToward[0] - q.p[0]) * q.left[0] + (b.frontToward[1] - q.p[1]) * q.left[1]) >= 0 ? 1 : -1 };
    }
    if (best.d <= half + KERB_OUT + PROFILE.sidewalk + 12) entrances.push({ s: best.s, side: best.side, building: b.osmId });
  }
  const nearEntrance = (s: number, side: 1 | -1) => entrances.some((e) => e.side === side && Math.abs(e.s - s) < FURNITURE.entranceClear + FURNITURE.slab.length / 2);
  /** A column site at s on one side: offsetBehindKerb into the actual sidewalk band (≥ 1.8 m wide). */
  const siteAt = (s: number, side: 1 | -1, offsetBehindKerb: number) => {
    const band = bandAt(s, side, 'sidewalk');
    if (!band || band[1] - band[0] < 1.8 || nearEntrance(s, side)) return null;
    const { q, x, z } = at(s, side, band[0] + offsetBehindKerb);
    return columnOk(x, z, q, side) ? { q, x, z } : null;
  };
  const place = (kind: 'light' | 'pole', sides: (1 | -1)[], spacing: number, phase: number, offsetBehindKerb: number, avoid: Placed[] = []) => {
    const out: Placed[] = [];
    for (let s0 = phase; s0 < S.total; s0 += spacing) {
      let done = false;
      for (const side of sides) {
        for (const ds of [0, 2, -2, 4, -4, 6, -6]) {
          const s = s0 + ds;
          if (s < 3 || s > S.total - 3 || nearJunction(s, FURNITURE.junctionClear)) continue;
          const site = siteAt(s, side, offsetBehindKerb);
          if (!site || avoid.some((a) => Math.hypot(a.x - site.x, a.z - site.z) < 4) || (inp.opts?.avoid ?? []).some((a) => Math.hypot(a.x - site.x, a.z - site.z) < 6)) continue;
          out.push({ x: site.x, z: site.z, y: inp.groundY(site.x, site.z) + PROFILE.sidewalkHeight, yaw: yawOf(site.q.dir, side), side, s });
          done = true;
          break;
        }
        if (done) break;
      }
      if (!done) plan.skipped.push(`${kind} near s=${s0.toFixed(0)} m: no clear sidewalk spot on either side`);
    }
    return out;
  };
  // Poles on the right; lights preferably on the left, on the right where the left has no sidewalk.
  const o = inp.opts ?? {};
  plan.poles = o.poles === false ? [] : place('pole', [-1], o.poleSpacing ?? FURNITURE.pole.spacing, o.polePhase ?? 20, FURNITURE.pole.offsetBehindKerb);
  plan.lights = place('light', [1, -1], o.lightSpacing ?? FURNITURE.light.spacing, o.lightPhase ?? 12, FURNITURE.light.offsetBehindKerb, plan.poles);

  // Overhead wires between neighbouring poles: three conductors, slight sag, building clearance.
  for (let k = 1; k < plan.poles.length; k++) {
    const a = plan.poles[k - 1], b = plan.poles[k];
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    if (span > FURNITURE.pole.maxSpan) { plan.skipped.push(`wire span ${span.toFixed(0)} m too long (no wires drawn)`); continue; }
    const dir: XZ = [(b.x - a.x) / span, (b.z - a.z) / span], perp: XZ = [-dir[1], dir[0]];
    const sag = FURNITURE.pole.sagPerM * span;
    let clear = true;
    const wires: Wire[] = FURNITURE.pole.wireSpread.map((o, w) => {
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const x = a.x + (b.x - a.x) * t + perp[0] * o, z = a.z + (b.z - a.z) * t + perp[1] * o;
        const y = a.y + (b.y - a.y) * t + FURNITURE.pole.wireHeights[w] - 4 * sag * t * (1 - t);
        pts.push([x, y, z]);
        for (const bd of inp.buildings) {
          const d = distToRing([x, z], bd.footprint);
          const topY = bd.top == null ? Infinity : bd.groundY + bd.top;
          if (d < FURNITURE.wireBuildingClear && y < topY + FURNITURE.wireBuildingClear) clear = false;
        }
        if (y - inp.groundY(x, z) < FURNITURE.wireMinHeight) clear = false;
      }
      return { points: pts };
    });
    if (clear) plan.wires.push(...wires); else plan.skipped.push(`wire span at s=${a.s.toFixed(0)}–${b.s.toFixed(0)} m: building clearance`);
  }

  // Street-name signs at junctions with named roads: one post per junction, on the corner sidewalk.
  const seen = new Set<string>();
  for (const j of inp.junctions) {
    for (const other of j.with) {
      const s0 = S.cum[j.index];
      if (!other || !inp.name || other === inp.name || plan.signs.some((g) => g.names[1] === other && Math.abs(g.s - s0) < 25) || seen.has(`${other}@${j.index}`)) continue;
      const jp = inp.points[j.index];
      if ((inp.opts?.signsPlaced ?? []).some((g) => g.names.includes(other) && g.names.includes(inp.name) && Math.hypot(g.x - jp[0], g.z - jp[1]) < 60)) continue;
      let done = false;
      for (const side of [1, -1] as const) {
        for (const ds of [8, -8, 10, -10, 12, -12, 14, -14]) {
          const s = s0 + ds;
          if (s < 1 || s > S.total - 1) continue;
          const site = siteAt(s, side, 0.5);
          if (!site) continue;
          // district-wide: keep clear of columns on this and other streets (Ajesa: no opts, unchanged)
          if (inp.opts && [...plan.lights, ...plan.poles, ...(inp.opts.avoid ?? [])].some((a) => Math.hypot(a.x - site.x, a.z - site.z) < 4)) continue;
          const { q, x, z } = site;
          const wd = j.withDirs?.[j.with.indexOf(other)] ?? null;
          plan.signs.push({ x, z, y: inp.groundY(x, z) + PROFILE.sidewalkHeight, yaw: yawOf(q.dir, side), side, s, names: [inp.name, other], crossYaw: wd ? Math.atan2(wd[0], wd[1]) : null, truth: { text: 'VERIFIED', position: 'ARTISTIC' } });
          done = true;
          break;
        }
        if (done) break;
      }
      seen.add(`${other}@${j.index}`);
      if (!done) plan.skipped.push(`sign ${inp.name} / ${other}: no clear corner`);
    }
  }

  // Driveway slabs where a building's front faces this street: across gutter, drain and stone kerb.
  for (const e of entrances) {
    const best = { s: e.s, side: e.side };
    const b = { osmId: e.building };
    if (nearJunction(best.s, 8)) continue;
    const db = bandAt(best.s, best.side, 'drain');
    const sw = bandAt(best.s, best.side, 'sidewalk');
    if (!db || !sw) { plan.skipped.push(`slab for ${b.osmId}: drain or sidewalk not found`); continue; }
    // From the road edge of the gutter to the sidewalk edge, so the crossing meets the sidewalk flush.
    const across: [number, number] = [Math.max(half, db[0] - PROFILE.gutter), sw[0]];
    const mid = (across[0] + across[1]) / 2;
    const { q, x, z } = at(best.s, best.side, mid);
    plan.slabs.push({ x, z, y: inp.groundY(x, z), yaw: Math.atan2(q.dir[0], q.dir[1]), side: best.side, s: best.s, building: b.osmId, across, offsetMid: mid });
  }

  // Drain grates both sides every 12 m on the drain channel, not under a slab or at junctions.
  for (const side of [1, -1] as const) {
    for (let s = 6; s < S.total - 2; s += FURNITURE.grate.spacing) {
      if (nearJunction(s, 6)) continue;
      if (plan.slabs.some((sl) => sl.side === side && Math.abs(sl.s - s) < FURNITURE.slab.length / 2 + 0.8)) continue;
      const db = bandAt(s, side, 'drain');
      if (!db) continue;
      const { q, x, z } = at(s, side, (db[0] + db[1]) / 2);
      plan.grates.push({ x, z, y: inp.groundY(x, z), yaw: Math.atan2(q.dir[0], q.dir[1]), side, s });
    }
  }
  return plan;
}

/** Point-in-layer test per GEO-3A layer (triangles bucketed on a 5 m grid), e.g. ('sidewalk', x, z). */
export function makeLayerTest(layers: Record<string, { pos: number[]; idx: number[] }>) {
  const G = 5;
  const index = new Map<string, Map<string, number[][]>>();
  for (const [name, L] of Object.entries(layers)) {
    const grid = new Map<string, number[][]>();
    const p = L.pos;
    for (let t = 0; t < L.idx.length; t += 3) {
      const a = L.idx[t] * 2, b = L.idx[t + 1] * 2, c = L.idx[t + 2] * 2;
      const tri = [p[a], p[a + 1], p[b], p[b + 1], p[c], p[c + 1]];
      const x0 = Math.floor(Math.min(tri[0], tri[2], tri[4]) / G), x1 = Math.floor(Math.max(tri[0], tri[2], tri[4]) / G);
      const z0 = Math.floor(Math.min(tri[1], tri[3], tri[5]) / G), z1 = Math.floor(Math.max(tri[1], tri[3], tri[5]) / G);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = `${i},${j}`; const l = grid.get(k); if (l) l.push(tri); else grid.set(k, [tri]); }
    }
    index.set(name, grid);
  }
  return (layer: string, x: number, z: number) => {
    for (const [ax, az, bx, bz, cx, cz] of index.get(layer)?.get(`${Math.floor(x / G)},${Math.floor(z / G)}`) ?? []) {
      const d1 = (x - bx) * (az - bz) - (ax - bx) * (z - bz), d2 = (x - cx) * (bz - cz) - (bx - cx) * (z - cz), d3 = (x - ax) * (cz - az) - (cx - ax) * (z - az);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    }
    return false;
  };
}
