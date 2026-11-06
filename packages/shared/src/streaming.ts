/**
 * Connected-Abuja preparation: one geographic frame (NL-WUSE2-TM), districts placed by their data
 * bounds, and the queries a streaming loader needs. Pure functions (no rendering, no state).
 *
 * Today only Wuse II has data, so the "neighbours" of every edge are unmapped and the player is held
 * at the mapped-area edge (wuse2Physics bounds). When a neighbouring district gets data and bounds,
 * districtsNear() returns it and the loader can stream it in without a travel transition.
 */
import { DISTRICTS, type DistrictDef, type WorldId } from './worldRegistry.ts';

export type XZ = [number, number];
export interface Bounds { min: XZ; max: XZ }
export interface RoadLine { name: string | null; points: XZ[] }
/** A road crossing the edge of a district's data: where streaming will connect to the next district. */
export interface RoadExit { x: number; z: number; road: string | null; side: 'west' | 'east' | 'north' | 'south' }

/** Distance from a point inside the bounds to the nearest edge (negative outside). */
export function edgeDistance(b: Bounds, x: number, z: number): number {
  return Math.min(x - b.min[0], b.max[0] - x, z - b.min[1], b.max[1] - z);
}

/** The edge nearest a point (x east, z south: min z is north). */
export function nearestSide(b: Bounds, x: number, z: number): RoadExit['side'] {
  const d = { west: x - b.min[0], east: b.max[0] - x, north: z - b.min[1], south: b.max[1] - z };
  return (Object.keys(d) as RoadExit['side'][]).reduce((a, k) => (d[k] < d[a] ? k : a), 'west');
}

/** Points where road centrelines cross the bounds edge, merged within `merge` metres per road. */
export function roadExits(roads: RoadLine[], b: Bounds, merge = 20): RoadExit[] {
  const inside = (p: XZ) => p[0] >= b.min[0] && p[0] <= b.max[0] && p[1] >= b.min[1] && p[1] <= b.max[1];
  const out: RoadExit[] = [];
  for (const r of roads) {
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], c = r.points[i];
      if (inside(a) === inside(c)) continue;
      // bisect to the edge (robust for any crossing direction)
      let lo = inside(a) ? a : c, hi = inside(a) ? c : a;
      for (let k = 0; k < 24; k++) {
        const m: XZ = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
        if (inside(m)) lo = m; else hi = m;
      }
      const e: RoadExit = { x: lo[0], z: lo[1], road: r.name, side: nearestSide(b, lo[0], lo[1]) };
      if (!out.some((o) => o.road === e.road && Math.hypot(o.x - e.x, o.z - e.z) < merge)) out.push(e);
    }
  }
  return out;
}

/** Districts of a world whose data bounds come within `margin` metres of a point (streaming set). */
export function districtsNear(world: WorldId, x: number, z: number, margin: number, districts: readonly DistrictDef[] = DISTRICTS): DistrictDef[] {
  return districts.filter((d) => d.world === world && d.bounds && edgeDistance(d.bounds, x, z) > -margin);
}

export type StreamDecision =
  | { kind: 'inside'; district: DistrictDef; edge: number }
  | { kind: 'edge'; district: DistrictDef; edge: number; side: RoadExit['side']; beyond: 'unmapped' | DistrictDef }
  | { kind: 'outside' };

/**
 * What a streaming loader should do at a position: keep the current district, or, within `warn`
 * metres of its edge, report what lies beyond (a district to stream in, or unmapped ground).
 */
export function streamDecision(world: WorldId, x: number, z: number, warn = 20, districts: readonly DistrictDef[] = DISTRICTS): StreamDecision {
  const here = districts.find((d) => d.world === world && d.bounds && edgeDistance(d.bounds, x, z) >= 0);
  if (!here || !here.bounds) return { kind: 'outside' };
  const edge = edgeDistance(here.bounds, x, z);
  if (edge > warn) return { kind: 'inside', district: here, edge };
  const side = nearestSide(here.bounds, x, z);
  const step = warn + 1;
  const probe: XZ = side === 'west' ? [here.bounds.min[0] - step, z] : side === 'east' ? [here.bounds.max[0] + step, z] : side === 'north' ? [x, here.bounds.min[1] - step] : [x, here.bounds.max[1] + step];
  const next = districts.find((d) => d !== here && d.world === world && d.bounds && edgeDistance(d.bounds, probe[0], probe[1]) >= 0);
  return { kind: 'edge', district: here, edge, side, beyond: next && next.status === 'playable' ? next : 'unmapped' };
}
