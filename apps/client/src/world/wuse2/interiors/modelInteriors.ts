/**
 * The owner's club interiors (uploads of 21 Dec 2026), for the clubs they fit. They are Sketchfab exports, so they exist only
 * in the owner's local game (models/dev-only/interiors, made by tools/asset-pipeline/build-club-interiors.mjs; vite.config.ts
 * lists those present as __DEV_ONLY_INTERIORS__). Without one, a club keeps its own furnished room (roomLayout.ts).
 *
 * Each comes with its walking grid: per 0.25 m cell, the height ranges that are solid (floors, steps, walls, furniture), so
 * the player can walk its floors, climb its stairs and stand on its mezzanine (navGround), and its collider rectangles.
 */
declare const __DEV_ONLY_INTERIORS__: string[];
const PRESENT: ReadonlySet<string> = new Set((!!import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf') && typeof __DEV_ONLY_INTERIORS__ !== 'undefined' ? __DEV_ONLY_INTERIORS__ : []);

/** Which club uses which interior: the largest interior for the largest club building. */
const SITE_INTERIOR: Readonly<Record<string, string>> = {
  'w2-club-1087952152': 'exotic-club', // CAGE CLUB
  'w2-club-1279637584': 'naijalyfe-club', // Nevada Lifestyle
  'w2-club-1087952159': 'elysium-club', // Hustle & Bustle
};

export function interiorFor(siteId: string): string | null {
  const id = SITE_INTERIOR[siteId];
  return id && PRESENT.has(id) ? id : null;
}

export type XZ = [number, number];
export interface Nav {
  cell: number; x0: number; z0: number; nx: number; nz: number;
  offs: Uint32Array; ranges: Int16Array;
  /** x0, z0, x1, z1, lowest y, highest y (model metres) */
  boxes: [number, number, number, number, number, number][];
  bounds: { min: [number, number, number]; max: [number, number, number] };
  spots: { arrive: [number, number, number]; leave: XZ; bar: XZ; floor: number; ceiling: number };
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const cache = new Map<string, Promise<Nav>>();
export function loadNav(id: string): Promise<Nav> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/models/dev-only/interiors/${id}.nav.json`).then((r) => { if (!r.ok) throw new Error(`${id}.nav.json: ${r.status}`); return r.json(); })
      .then((j) => ({ ...j, offs: new Uint32Array(bytes(j.offs).buffer), ranges: new Int16Array(bytes(j.ranges).buffer) }) as Nav);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}
export const interiorUrl = (id: string) => `/models/dev-only/interiors/${id}.glb`;

/** Highest step a walk takes: the physics climbs 0.25 m (collision.ts), a little more for a step taken between frames. */
const STEP = 0.3;

/**
 * The floor under a player standing at model (x, z) with feet at y: the highest solid top at most a step above their feet.
 * Null outside the grid, or where nothing is under them (they fall to the floor below or are put back).
 */
export function navGround(n: Nav, x: number, z: number, y: number): number | null {
  const i = Math.floor((x - n.x0) / n.cell), j = Math.floor((z - n.z0) / n.cell);
  if (i < 0 || j < 0 || i >= n.nx || j >= n.nz) return null;
  const c = j * n.nx + i, lim = (y + STEP) * 100;
  let best = -Infinity;
  for (let k = n.offs[c]; k < n.offs[c + 1]; k++) { const top = n.ranges[2 * k + 1]; if (top <= lim && top > best) best = top; }
  return best === -Infinity ? null : best / 100;
}
