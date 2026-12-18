import { buildingColliders, toLocal, toStreet, type EnterableBuildingDef } from '../buildings/enterable.ts';
import { MAMA_CHIDI } from '../buildings/mamaChidi.ts';
import { RESTAURANT } from '../buildings/restaurant.ts';
import { STARTER_HOME } from '../buildings/starterHome.ts';

/**
 * New Dawn Community (H03; docs/abuja/h01/master-plan.md): a FICTIONAL starter neighbourhood on the approved plot south of
 * Wuse II. Evidence: ARTISTIC. It is not a real Abuja settlement, and the map labels it as fictional.
 *
 * The starter home, Mama Chidi's shop and Iya Bisi's Kitchen stand here from the same definitions as in Abuja Estate
 * (world/buildings/*), so their ids, rooms, counters, stock, storage and saves are the same ones. The estate keeps its own
 * buildings: nothing is removed there in this stage.
 *
 * Their game rules check the player's position in the estate's street frame (demoEconomy.ts, interactions.ts). In here a
 * world point is therefore read as the same point of the same building in the estate: `communityStreetPoint`.
 *
 * Pure (no three.js, no React). World metres, NL-WUSE2-TM: x east, z south. Plot metres: from the plot's north-west corner.
 */
type XZ = [number, number];
/** x0, z0, x1, z1 in plot metres. */
export type PlotRect = [number, number, number, number];

/** The approved plot: 150 × 150 m, centred on (−519.3, 1408.7). */
export const PLOT = { x0: -594.3, z0: 1333.7, x1: -444.3, z1: 1483.7 };
export const COMMUNITY_NAME = 'New Dawn Community';
/** The two built sections the plot lies in: the community is there only while both are loaded (they hold its ground). */
export const COMMUNITY_TILES = ['wuse2-sq2_4', 'wuse2-sq2_5'];
export const plotToWorld = (px: number, pz: number): XZ => [PLOT.x0 + px, PLOT.z0 + pz];
export const inPlot = (x: number, z: number) => x >= PLOT.x0 && x <= PLOT.x1 && z >= PLOT.z0 && z <= PLOT.z1;
const inRect = (r: PlotRect, px: number, pz: number) => px >= r[0] && px <= r[2] && pz >= r[1] && pz <= r[3];

// ---- streets
/** For cars and people: the street from the access lane's turning circle, the main street, and room to turn at its south end. */
export const STREETS: PlotRect[] = [[108, 4.5, 141.8, 11.5], [108, 11.5, 115, 132], [100, 132, 115, 146]];
/** For people only: the lanes between the rooms, and the path that joins them. */
export const FOOT_LANES: PlotRect[] = [[4, 28, 108, 32], [4, 62, 108, 66], [4, 96, 108, 100], [4, 130, 100, 134], [54, 32, 58, 62], [54, 66, 58, 96], [54, 100, 58, 130]];
/** Concrete in front of the shops and the home. */
export const FORECOURT: PlotRect = [115, 31.5, 118.5, 69];
/** Heights over the terrain (m): packed earth over the whole plot, and the surfaces laid on it. */
export const EARTH_H = -0.04, SURFACE_H = 0.02;

export function onCommunityStreet(x: number, z: number) {
  return inPlot(x, z) && STREETS.some((r) => inRect(r, x - PLOT.x0, z - PLOT.z0));
}

// ---- the three buildings
/** The fronts stand on one line, facing west onto the community's main street. */
const FRONT_X = PLOT.x0 + FORECOURT[2];

export interface CommunityBuilding {
  def: EnterableBuildingDef;
  /** World position of the building's centre (its local origin). Local x points east (into the building), local z south. */
  at: XZ;
  /** Its level floor (world y): just over the highest terrain under it (tests/geo/new-dawn-community.test.ts). */
  floorY: number;
}
const place = (def: EnterableBuildingDef, centreZ: number, floorY: number): CommunityBuilding => ({ def, at: [FRONT_X + def.width / 2, PLOT.z0 + centreZ], floorY });

export const COMMUNITY_BUILDINGS: CommunityBuilding[] = [place(MAMA_CHIDI, 37, -30.95), place(RESTAURANT, 48, -30.97), place(STARTER_HOME, 62.5, -31)];

/** World point of a building's local point, and back. */
export const toWorld = (b: CommunityBuilding, x: number, z: number): XZ => [b.at[0] + x, b.at[1] + z];
export const toLocalPoint = (b: CommunityBuilding, X: number, Z: number) => ({ x: X - b.at[0], z: Z - b.at[1] });

/** How far outside its walls a building still answers for a point (its doorstep). */
const DOORSTEP = 1.2;
export function communityBuildingAt(X: number, Z: number, margin = DOORSTEP): CommunityBuilding | null {
  if (!inPlot(X, Z)) return null;
  let best: CommunityBuilding | null = null, bestOut = Infinity;
  for (const b of COMMUNITY_BUILDINGS) {
    const { x, z } = toLocalPoint(b, X, Z);
    const out = Math.max(Math.abs(x) - b.def.width / 2, Math.abs(z) - b.def.depth / 2);
    if (out <= margin && out < bestOut) { best = b; bestOut = out; }
  }
  return best;
}

/** The estate street-frame point that a point in one of these buildings stands for; null anywhere else. */
export function communityStreetPoint(X: number, Z: number): { s: number; u: number } | null {
  const b = communityBuildingAt(X, Z);
  if (!b) return null;
  const { x, z } = toLocalPoint(b, X, Z);
  return toStreet(b.def, x, z);
}

/** A building's walls and solid fixtures in the world: the estate's own colliders (doorways open), moved here. */
export function communityColliders(b: CommunityBuilding): { x0: number; z0: number; x1: number; z1: number; h: number; label?: string }[] {
  return buildingColliders(b.def).map((c) => {
    const p = toLocal(b.def, c.s0, c.u0), q = toLocal(b.def, c.s1, c.u1);
    const [ax, az] = toWorld(b, p.x, p.z), [bx, bz] = toWorld(b, q.x, q.z);
    return { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), h: c.h, label: c.label };
  });
}

/** Walking height at a point of the plot (null outside it). `terrainY`: the bare ground there. */
export function communityGround(x: number, z: number, terrainY: number): number | null {
  if (!inPlot(x, z)) return null;
  const b = communityBuildingAt(x, z, 0);
  if (b) return b.floorY;
  const px = x - PLOT.x0, pz = z - PLOT.z0;
  const laid = inRect(FORECOURT, px, pz) || STREETS.some((r) => inRect(r, px, pz)) || FOOT_LANES.some((r) => inRect(r, px, pz));
  return terrainY + (laid ? SURFACE_H : EARTH_H);
}

/** What the HUD calls the place. */
export function communityPlaceName(x: number, z: number): string | null {
  if (!inPlot(x, z)) return null;
  const b = communityBuildingAt(x, z, 0);
  if (!b) return COMMUNITY_NAME;
  return b.def === STARTER_HOME ? `${COMMUNITY_NAME} · inside your home` : `${COMMUNITY_NAME} · ${b.def.name}`;
}
