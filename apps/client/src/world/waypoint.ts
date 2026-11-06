import { useSyncExternalStore } from 'react';

/**
 * Navigation marker set from the Locations app (a destination or a point tapped on the map). Shown
 * on the minimap, with an edge arrow when off-map; cleared on arrival or by the player. Belongs to
 * one district: it is only drawn there.
 */
export interface Waypoint { districtId: string; x: number; z: number; label: string }

let wp: Waypoint | null = null;
const listeners = new Set<() => void>();

export const waypoint = {
  get: () => wp,
  set(next: Waypoint | null) { wp = next; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useWaypoint = () => useSyncExternalStore(waypoint.subscribe, waypoint.get, waypoint.get);
if (import.meta.env?.DEV) (window as unknown as { __waypoint: unknown }).__waypoint = waypoint;

/** Metres at which the marker counts as reached. */
export const ARRIVE_M = 8;
