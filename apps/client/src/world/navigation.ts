import { useSyncExternalStore } from 'react';

type XZ = [number, number];

/**
 * Route guidance to a destination (walking or driving), planned on the area's road graph. The
 * minimap and the full-screen map draw it; it is re-planned when the player strays from it and
 * cleared on arrival (with the destination marker, world/waypoint.ts).
 */
export interface Guidance {
  districtId: string;
  mode: 'walk' | 'drive';
  label: string;
  points: XZ[];
  length: number;
  target: { x: number; z: number };
}

let g: Guidance | null = null;
const listeners = new Set<() => void>();
export const navigation = {
  get: () => g,
  set(next: Guidance | null) { g = next; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useGuidance = () => useSyncExternalStore(navigation.subscribe, navigation.get, navigation.get);

/** Distance from a point to the guidance polyline. */
export function offRoute(points: XZ[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
    d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return d;
}
