/**
 * Commercial frontages (dev viewer only): paved forecourts, marked parking bays with parked
 * vehicles, entrance planters, bins, benches and entrance canopies, plus cars parked in residential
 * compound yards. Pure functions, no three.js (tests/geo/district.test.ts).
 *
 * Truth level: ARTISTIC throughout (no forecourt, bay, bench or vehicle is mapped). Only buildings
 * whose archetype is commercial (OSM commercial/retail tags, or plaza/office by height, see
 * buildingKit.classify) get a forecourt; storefronts themselves stay the building kit's (OSM tags
 * only), and no business names are used. Forecourts run from the building front to the sidewalk or
 * road edge and stop at other buildings, compound walls, trees, hedges and street furniture.
 * Parked vehicles never stand on a road layer or sidewalk, in front of an entrance or at a junction.
 */
import { orient, outward, rng, type XZ } from './buildingKit.ts';
import { distToRing } from './streetFurniture.ts';
import { pointSegDist, type Compound, type Obstacle } from './compounds.ts';

export type VehicleType = 'sedan' | 'suv' | 'compact' | 'van';
/** Vehicle proportions (TYPICAL of Abuja traffic): length, width, height (m). */
export const VEHICLES: Record<VehicleType, { l: number; w: number; h: number }> = {
  sedan: { l: 4.65, w: 1.8, h: 1.45 }, suv: { l: 4.8, w: 1.95, h: 1.8 }, compact: { l: 3.95, w: 1.7, h: 1.48 }, van: { l: 5.1, w: 1.95, h: 2.2 },
};
/** Body colours with weights: white, silver and black dominate, as in Abuja traffic. */
export const CAR_COLOURS: [string, number][] = [['#e9e9e6', 30], ['#b9bcc0', 18], ['#1d1e20', 16], ['#5d6166', 11], ['#c8b79a', 6], ['#26344f', 6], ['#6b1f24', 5], ['#3e4a3c', 3], ['#8a8f95', 5]];
export const PARK = { bayW: 2.5, bayD: 5.0, walk: 1.5, aisle: 6.0, entranceClear: 2.2, maxDepth: 24 };
const COMPOUND_PED = 1.6; // pedestrian gate and pillars beside the vehicle gate
const ROAD_LAYERS = ['asphalt', 'edgeKerb', 'gutter', 'drain', 'stoneKerb'];

export interface CommercialIn { osmId: number; footprint: XZ[]; frontEdge: number; floor0: number; archetype: string; storefront: boolean }
export interface Vehicle { x: number; z: number; y: number; yaw: number; type: VehicleType; colour: string; where: 'forecourt' | 'compound'; truth: 'ARTISTIC' }
export interface Frontage {
  osmId: number; archetype: string; paved: XZ[]; depth: number; width: number; y: number;
  bays: { a: XZ; b: XZ; c: XZ; d: XZ }[];
  planters: { x: number; z: number; yaw: number }[]; bins: { x: number; z: number; yaw: number }[]; benches: { x: number; z: number; yaw: number }[];
  canopy: { centre: XZ; yaw: number; w: number; d: number; y: number } | null;
  lamps: { x: number; z: number; y: number; yaw: number }[];
  truth: 'ARTISTIC';
}
export interface CommercialCtx {
  onLayer: (layer: string, x: number, z: number) => boolean;
  groundY: (x: number, z: number) => number;
  buildings: { osmId: number; footprint: XZ[] }[];
  compounds: Compound[];
  obstacles: Obstacle[];
  hedges: [XZ, XZ][];
  junctions: XZ[];
}

export function planCommercial(items: CommercialIn[], ctx: CommercialCtx, opts: { maxVehicles?: number } = {}) {
  const frontages: Frontage[] = [], vehicles: Vehicle[] = [], skipped: string[] = [];
  const paved: XZ[][] = [];
  const walls = ctx.compounds.flatMap((c) => c.walls);
  const onRoad = (x: number, z: number) => ROAD_LAYERS.some((l) => ctx.onLayer(l, x, z));
  // Local lists (within 60 m of the building being planned), refreshed per building.
  let near = { buildings: ctx.buildings, walls, hedges: ctx.hedges, obstacles: ctx.obstacles, paved };
  const blocked = (p: XZ, self: number, obstacleScale = 1) =>
    onRoad(p[0], p[1]) || ctx.onLayer('sidewalk', p[0], p[1])
    || near.buildings.some((b) => b.osmId !== self && distToRing(p, b.footprint) < 0.3)
    || near.walls.some(([a, b]) => pointSegDist(p, a, b) < 0.4)
    || near.hedges.some(([a, b]) => pointSegDist(p, a, b) < 0.4)
    || near.obstacles.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.r * obstacleScale)
    || near.paved.some((f) => distToRing(p, f) < 0);
  const pickColour = (r: () => number) => { const tot = CAR_COLOURS.reduce((s, [, w]) => s + w, 0); let x = r() * tot; for (const [c, w] of CAR_COLOURS) if ((x -= w) < 0) return c; return CAR_COLOURS[0][0]; };
  const pickType = (r: () => number, commercial: boolean): VehicleType => { const x = r(); return commercial ? (x < 0.4 ? 'sedan' : x < 0.7 ? 'suv' : x < 0.9 ? 'compact' : 'van') : (x < 0.45 ? 'sedan' : x < 0.8 ? 'suv' : 'compact'); };
  const cap = opts.maxVehicles ?? 140;
  for (const it of [...items].sort((a, b) => a.osmId - b.osmId)) {
    const r = rng(it.osmId ^ 0xc0f1);
    {
      const cx = it.footprint.reduce((t, q) => t + q[0], 0) / it.footprint.length, cz = it.footprint.reduce((t, q) => t + q[1], 0) / it.footprint.length;
      const R = 60 + Math.max(...it.footprint.map((q) => Math.hypot(q[0] - cx, q[1] - cz)));
      const close = (q: XZ) => Math.hypot(q[0] - cx, q[1] - cz) < R;
      near = { buildings: ctx.buildings.filter((b) => b.footprint.some(close)), walls: walls.filter(([a, b]) => close(a) || close(b)), hedges: ctx.hedges.filter(([a, b]) => close(a) || close(b)), obstacles: ctx.obstacles.filter((o) => close([o.x, o.z])), paved: paved.filter((f) => f.some(close)) };
    }
    const f = orient(it.footprint), i = it.frontEdge, A = f[i], B = f[(i + 1) % f.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 6) { skipped.push(`forecourt ${it.osmId}: front edge ${L.toFixed(1)} m`); continue; }
    const u: XZ = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], v = outward(A, B);
    const P = (uu: number, vv: number): XZ => [A[0] + u[0] * uu + v[0] * vv, A[1] + u[1] * uu + v[1] * vv];
    // forecourt depth: walk out from the front until the sidewalk, road or anything else
    let depth = 0;
    for (let t = 0.25; t <= PARK.maxDepth; t += 0.25) {
      const row: XZ[] = [];
      for (let x = 0.2; x <= L - 0.2 + 1e-6; x += 1) row.push(P(x, t));
      row.push(P(L - 0.2, t));
      if (row.some((p) => blocked(p, it.osmId))) break;
      depth = t;
    }
    if (depth < 1.5) { skipped.push(`forecourt ${it.osmId}: no room (${depth.toFixed(1)} m)`); continue; }
    const y = it.floor0;
    const fr: Frontage = { osmId: it.osmId, archetype: it.archetype, paved: [P(0, 0.02), P(L, 0.02), P(L, depth), P(0, depth)], depth, width: L, y, bays: [], planters: [], bins: [], benches: [], canopy: null, lamps: [], truth: 'ARTISTIC' };
    const mid = L / 2;
    const nearJunction = (p: XZ) => ctx.junctions.some((j) => Math.hypot(j[0] - p[0], j[1] - p[1]) < 12);
    // Parking: one row of bays (nose to the building) if ≥ 7.5 m deep, a second facing row across an aisle if ≥ 18 m.
    const rows: { v0: number; facing: 1 | -1 }[] = [];
    if (depth >= PARK.walk + PARK.bayD + 1) rows.push({ v0: PARK.walk, facing: 1 });
    if (depth >= PARK.walk + 2 * PARK.bayD + PARK.aisle + 0.5) rows.push({ v0: PARK.walk + PARK.bayD + PARK.aisle, facing: -1 });
    const n = Math.floor((L - 1) / PARK.bayW);
    const start = (L - n * PARK.bayW) / 2;
    for (const row of rows) for (let k = 0; k < n; k++) {
      const a = start + k * PARK.bayW, b = a + PARK.bayW;
      if (row.facing === 1 && b > mid - PARK.entranceClear && a < mid + PARK.entranceClear) continue; // entrance walkway
      const corners = [P(a, row.v0), P(b, row.v0), P(b, row.v0 + PARK.bayD), P(a, row.v0 + PARK.bayD)];
      const centre = P((a + b) / 2, row.v0 + PARK.bayD / 2);
      if (corners.some((p) => near.obstacles.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < Math.max(0.6, o.r * 0.6))) || nearJunction(centre)) continue;
      fr.bays.push({ a: corners[0], b: corners[1], c: corners[2], d: corners[3] });
      if (vehicles.length < cap && r() < 0.62) {
        const type = pickType(r, true), yaw = Math.atan2(-v[0] * row.facing, -v[1] * row.facing) + (r() - 0.5) * 0.06; // nose toward the building (row 1)
        const c = P((a + b) / 2 + (r() - 0.5) * 0.25, row.v0 + PARK.bayD / 2 + (row.facing === 1 ? -0.1 : 0.1) * 0 + (r() - 0.5) * 0.2);
        vehicles.push({ x: c[0], z: c[1], y: ctx.groundY(c[0], c[1]), yaw, type, colour: pickColour(r), where: 'forecourt', truth: 'ARTISTIC' });
      }
    }
    // Entrance furniture: two planters beside the entrance, a bin, a bench where there is room.
    if (depth >= 2.5) {
      for (const d of [-2.0, 2.0]) { const p = P(mid + d, 0.8); if (!blocked(p, it.osmId, 0.5)) fr.planters.push({ x: p[0], z: p[1], yaw: Math.atan2(v[0], v[1]) }); }
      const pb = P(mid + 3.2, 0.6); if (!blocked(pb, it.osmId, 0.5)) fr.bins.push({ x: pb[0], z: pb[1], yaw: Math.atan2(v[0], v[1]) });
    }
    if (depth >= 3.5 && L >= 12) { const p = P(mid - 4.5, 0.9); if (!blocked(p, it.osmId, 0.5)) fr.benches.push({ x: p[0], z: p[1], yaw: Math.atan2(v[0], v[1]) }); }
    // Entrance canopy on plazas and offices without storefront bays (storefront sign bands are the kit's).
    if (!it.storefront && (it.archetype === 'P' || it.archetype === 'O')) {
      fr.canopy = { centre: P(mid, 0.65), yaw: Math.atan2(v[0], v[1]), w: 3.6, d: 1.3, y: y + 2.75 }; // local z = out of the wall, width along it
      fr.lamps.push({ ...xz(P(mid - 2.2, 0.05)), y: y + 2.3, yaw: Math.atan2(v[0], v[1]) }, { ...xz(P(mid + 2.2, 0.05)), y: y + 2.3, yaw: Math.atan2(v[0], v[1]) });
    } else if (it.storefront) {
      // wall lamps between shop bays (small, under the sign bands)
      for (const d of [-L / 4, L / 4]) fr.lamps.push({ ...xz(P(mid + d, 0.05)), y: y + 2.2, yaw: Math.atan2(v[0], v[1]) });
    }
    frontages.push(fr);
    paved.push(fr.paved);
  }
  return { frontages, vehicles, paved, skipped };
}
const xz = (p: XZ) => ({ x: p[0], z: p[1] });

/** Cars in residential compound yards (0–2 per gated compound), parked just inside the gate. */
export function compoundVehicles(compounds: Compound[], houses: Map<number, XZ[]>, ctx: { groundY: (x: number, z: number) => number }, already: number, cap = 140): Vehicle[] {
  const out: Vehicle[] = [];
  for (const c of compounds) {
    if (!c.gate || already + out.length >= cap) continue;
    const r = rng(c.osmId ^ 0x7ca2);
    const n = r() < 0.4 ? 0 : r() < 0.75 ? 1 : 2;
    const g = c.gate, fp = houses.get(c.osmId)!;
    for (let k = 0; k < n; k++) {
      const type: VehicleType = r() < 0.5 ? 'suv' : r() < 0.7 ? 'sedan' : 'compact';
      const V = VEHICLES[type];
      // Try nose-in just inside the gate, then parallel to the front wall beside the gate.
      const side = k === 0 ? 0 : (r() < 0.5 ? -1 : 1) * (V.w + 0.9);
      const sideP = (r() < 0.5 ? -1 : 1) * (g.width / 2 + COMPOUND_PED + V.l / 2 + 0.8);
      const sites: { p: XZ; f: XZ }[] = [
        { p: [g.centre[0] - g.out[0] * (V.l / 2 + 0.9) + g.along[0] * side, g.centre[1] - g.out[1] * (V.l / 2 + 0.9) + g.along[1] * side], f: [-g.out[0], -g.out[1]] },
        { p: [g.centre[0] - g.out[0] * (V.w / 2 + 0.9) + g.along[0] * sideP, g.centre[1] - g.out[1] * (V.w / 2 + 0.9) + g.along[1] * sideP], f: g.along },
        { p: [g.centre[0] - g.out[0] * (V.w / 2 + 0.9) - g.along[0] * sideP, g.centre[1] - g.out[1] * (V.w / 2 + 0.9) - g.along[1] * sideP], f: [-g.along[0], -g.along[1]] },
      ];
      for (const { p, f } of sites) {
        // whole car inside the compound, ≥ 0.6 m from the house and the walls
        const rt: XZ = [f[1], -f[0]];
        const corners: XZ[] = [[-V.w / 2, -V.l / 2], [V.w / 2, -V.l / 2], [V.w / 2, V.l / 2], [-V.w / 2, V.l / 2]].map(([a, b]) => [p[0] + rt[0] * a + f[0] * b, p[1] + rt[1] * a + f[1] * b] as XZ);
        if (corners.some((q) => distToRing(q, fp) < 0.6 || c.walls.some(([a, b]) => pointSegDist(q, a, b) < 0.6) || distToRing(q, c.rect) > -0.3) || out.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < 3.0)) continue;
        out.push({ x: p[0], z: p[1], y: ctx.groundY(p[0], p[1]), yaw: Math.atan2(f[0], f[1]), type, colour: pickColourStatic(r), where: 'compound', truth: 'ARTISTIC' });
        break;
      }
    }
  }
  return out;
}
function pickColourStatic(r: () => number) { const tot = CAR_COLOURS.reduce((s, [, w]) => s + w, 0); let x = r() * tot; for (const [c, w] of CAR_COLOURS) if ((x -= w) < 0) return c; return CAR_COLOURS[0][0]; }
