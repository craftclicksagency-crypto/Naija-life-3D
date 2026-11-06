import type { LoadedTile } from './tileData';

/**
 * The expansion tiles loaded right now (world/wuse2/tiles/GeoTiles.tsx streams them in and out). The
 * physics ground, the drivable area, the road network, the map and the HUD read it, so a tile is part of
 * the world while it is loaded and gone without a trace once it is not.
 */
const loaded = new Map<string, LoadedTile>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version++; listeners.forEach((l) => l()); };

export const tileStore = {
  list: () => [...loaded.values()],
  has: (id: string) => loaded.has(id),
  add(t: LoadedTile) { loaded.set(t.entry.id, t); changed(); },
  remove(id: string) { if (loaded.delete(id)) changed(); },
  clear() { if (loaded.size) { loaded.clear(); changed(); } },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  version: () => version,
};

/** The loaded tile that decides the ground at (x, z), if any. */
export function tileAt(x: number, z: number): LoadedTile | null {
  for (const t of loaded.values()) if (t.claims(x, z)) return t;
  return null;
}
/** May a car drive here on a loaded tile? */
export const tileDrivable = (x: number, z: number) => { for (const t of loaded.values()) if (t.drivable(x, z)) return true; return false; };

/**
 * Where the player will arrive in the area being loaded (a saved position, a road arrival): the area waits
 * for the tiles near it before it hands over, so nobody is placed on ground that is not there yet.
 */
let arrivalPoint: { x: number; z: number } | null = null;
export const arrival = { set: (p: { x: number; z: number } | null) => { arrivalPoint = p ? { x: p.x, z: p.z } : null; }, get: () => arrivalPoint };
