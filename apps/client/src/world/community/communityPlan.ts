import { buildingColliders, toLocal, toStreet, type EnterableBuildingDef } from '../buildings/enterable.ts';
import { MAMA_CHIDI, SHOP_STATIONS } from '../buildings/mamaChidi.ts';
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
/** Paved footway on the shops' side of the main street, either side of the forecourt. */
export const PAVEMENT: PlotRect[] = [[115, 11.5, 118.5, 31.5], [115, 69, 118.5, 126]];
/** Heights over the terrain (m): packed earth over the whole plot, and the surfaces laid on it. */
export const EARTH_H = -0.04, SURFACE_H = 0.02;

export function onCommunityStreet(x: number, z: number) {
  return inPlot(x, z) && STREETS.some((r) => inRect(r, x - PLOT.x0, z - PLOT.z0));
}

// ---- the three buildings
/** The fronts stand on one line, facing west onto the community's main street. */
export const HOME_FRONT_X = FORECOURT[2];
const FRONT_X = PLOT.x0 + HOME_FRONT_X;

export interface CommunityBuilding {
  def: EnterableBuildingDef;
  /** World position of the building's centre (its local origin). Local x points east (into the building), local z south. */
  at: XZ;
  /** Its level floor (world y): just over the highest terrain under it (tests/geo/new-dawn-community.test.ts). */
  floorY: number;
}
const place = (def: EnterableBuildingDef, centreZ: number, floorY: number): CommunityBuilding => ({ def, at: [FRONT_X + def.width / 2, PLOT.z0 + centreZ], floorY });

export const COMMUNITY_BUILDINGS: CommunityBuilding[] = [place(MAMA_CHIDI, 37, -30.95), place(RESTAURANT, 48, -30.97), place(STARTER_HOME, 62.5, -31)];

// ---- a new player's start, and the first job
const at = (px: number, pz: number) => { const [x, z] = plotToWorld(px, pz); return { x, z }; };
/**
 * Where every new player starts (owner, 19 Dec 2026): on the main street in front of their home, looking west down the
 * middle lane. The height is the street's own, set again from the ground when the player is placed.
 */
export const COMMUNITY_START = { ...at(109.5, 64), y: -30.9, yaw: -Math.PI / 2 };
/** The parcel desk at the south end of the main street: the second place Mama Chidi's parcel can be delivered. */
export const PARCEL_DESK: [number, number] = [118, 122];
export const PARCEL_DESK_POINT = at(PARCEL_DESK[0] - 1.2, PARCEL_DESK[1]);
/** Mama Chidi's counter in the community, in world metres. */
export const communityCounter = (): XZ => toWorld(COMMUNITY_BUILDINGS[0], SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z);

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

/** Flat floors of rooms built in code (slumRoomPlan.ts), set while they are drawn. */
const roomFloors = new Set<{ x0: number; z0: number; x1: number; z1: number; y: number }>();
export function addRoomFloor(f: { x0: number; z0: number; x1: number; z1: number; y: number }) { roomFloors.add(f); return () => { roomFloors.delete(f); }; }

/** Walking height at a point of the plot (null outside it). `terrainY`: the bare ground there. */
export function communityGround(x: number, z: number, terrainY: number): number | null {
  if (!inPlot(x, z)) return null;
  for (const f of roomFloors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.y;
  const b = communityBuildingAt(x, z, 0);
  if (b) return b.floorY;
  const px = x - PLOT.x0, pz = z - PLOT.z0;
  const laid = inRect(FORECOURT, px, pz) || PAVEMENT.some((r) => inRect(r, px, pz)) || STREETS.some((r) => inRect(r, px, pz)) || FOOT_LANES.some((r) => inRect(r, px, pz));
  return terrainY + (laid ? SURFACE_H : EARTH_H);
}

/** What the HUD calls the place. */
/** `homeHeld`: the player rents or owns No. 12 (gameplay/housing.ts). */
export function communityPlaceName(x: number, z: number, homeHeld = true): string | null {
  if (!inPlot(x, z)) return null;
  const b = communityBuildingAt(x, z, 0);
  if (!b) return COMMUNITY_NAME;
  return b.def === STARTER_HOME ? `${COMMUNITY_NAME} · ${homeHeld ? 'inside your home' : 'No. 12, for sale or rent'}` : `${COMMUNITY_NAME} · ${b.def.name}`;
}
