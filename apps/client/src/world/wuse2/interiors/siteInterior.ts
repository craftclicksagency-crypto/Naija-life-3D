/**
 * Which Wuse II place the player is inside (modelSites.ts room; SiteInterior.tsx draws it), and the spot by its door they came
 * in from. Saving while inside keeps that door spot (App.tsx saveNow), so a loaded game never starts inside a closed room.
 */
export interface InsideSite {
  siteId: string;
  /** Where the player stood outside, by the door, facing the building. */
  door: { x: number; y: number; z: number; yaw: number };
}

let current: InsideSite | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const siteInterior = {
  get: () => current,
  enter(i: InsideSite) { current = i; changed(); },
  leave() { const was = current; current = null; changed(); return was; },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};

/** The spot to save while the player is inside a place: its door outside, else null. */
export const interiorSavePoint = () => (current ? { x: current.door.x, y: current.door.y, z: current.door.z } : null);
