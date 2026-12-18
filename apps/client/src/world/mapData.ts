import { useSyncExternalStore } from 'react';
import type { Bounds, RoadExit, XZ } from '@naija-life/shared';

/**
 * Map data of the loaded geographic district, published by its world while mounted (Wuse2World) and
 * read by the minimap and the phone's Locations app: one source, no duplicated map state. Null in
 * Abuja Estate, whose street-aligned minimap reads the estate layout directly.
 */
export interface MapRoad { name: string | null; highway: string; widthM: number; points: XZ[] }
export interface MapMarker { id: string; label: string; icon: string; colour: string; x: number; z: number; note: string; /** Destination category (packages/shared/src/destinations.ts). */ category: import('@naija-life/shared').DestCategory }
export interface DistrictMap {
  districtId: string;
  /** Extent of the district's data (the mapped, playable area). Roads continue beyond it in the source data. */
  bounds: Bounds;
  roads: MapRoad[];
  /**
   * Wuse II Stage C.3: the built sections (the window and every expansion tile). When set, the maps draw a road as drivable
   * only inside them, and its parts beyond them as "mapped only" (as the full map does).
   */
  sections?: Bounds[];
  /** Roads mapped in OSM around the built sections but not built or drivable (drawn as "mapped only"). */
  mapped?: MapRoad[];
  markers: MapMarker[];
  exits: RoadExit[];
  source: string;
  /** Plan a route on the area's road graph (null if either end is off the network or unconnected). */
  route?: (ax: number, az: number, bx: number, bz: number, mode: 'walk' | 'drive') => { points: XZ[]; length: number; streets: (string | null)[]; edgeAt?: number[] } | null;
  /** Right-hand lane path of a drive route (auto drive). */
  lanePath?: (route: { points: XZ[]; edgeAt?: number[] }) => XZ[];
}

let current: DistrictMap | null = null;
const listeners = new Set<() => void>();

export const districtMap = {
  get: () => current,
  set(m: DistrictMap | null) { current = m; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useDistrictMap = () => useSyncExternalStore(districtMap.subscribe, districtMap.get, districtMap.get);
if (import.meta.env?.DEV) (window as unknown as { __districtMap: unknown }).__districtMap = districtMap;

function segDist(px: number, pz: number, a: XZ, b: XZ): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}

/** Nearest road to a point within `max` metres, by centreline distance. */
export function nearestRoad(m: DistrictMap, x: number, z: number, max = 25): { road: MapRoad; dist: number } | null {
  let best: { road: MapRoad; dist: number } | null = null;
  for (const r of m.roads) {
    for (let i = 1; i < r.points.length; i++) {
      const d = segDist(x, z, r.points[i - 1], r.points[i]);
      if (d <= max && (!best || d < best.dist)) best = { road: r, dist: d };
    }
  }
  return best;
}

/** Closest point of a polyline to (x, z), with the segment direction there. */
export function closestOnRoad(r: MapRoad, x: number, z: number): { p: XZ; dir: XZ; dist: number } {
  let best = { p: r.points[0], dir: [1, 0] as XZ, dist: Infinity };
  for (let i = 1; i < r.points.length; i++) {
    const a = r.points[i - 1], b = r.points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (len * len)));
    const p: XZ = [a[0] + dx * t, a[1] + dz * t];
    const d = Math.hypot(x - p[0], z - p[1]);
    if (d < best.dist) best = { p, dir: [dx / len, dz / len], dist: d };
  }
  return best;
}
