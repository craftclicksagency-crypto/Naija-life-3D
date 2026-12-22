/**
 * Adzope Crescent: the owner's town model, on open ground beside the real Adzope Crescent in the north of the map (owner, 19 Dec 2026).
 * Evidence: ARTISTIC. The place is real and nothing mapped stands on it; the buildings are the owner's model, not real buildings.
 * (OpenStreetMap's district outline puts the middle of this ground about 44 m outside Wuse II, in Maitama; the street is in Wuse II.)
 *
 * The model is for the owner's own game only (a bought asset pack): like the rooms of New Dawn it is in models/dev-only, which is never
 * committed and never in a release, and without it neither the town, its lane nor its levelled ground exist (TOWN_ALLOWED).
 *
 * Town metres: u to the right and v down the model's plan, from its middle. World metres: NL-WUSE2-TM. Pure (no three.js, no React).
 * The heights, walls and colliders are measured from the model by tools/asset-pipeline/build-adzope-town.mjs.
 */
type XZ = [number, number];
/** Set by vite.config.ts: the model's files are on this machine. */
declare const __TOWN_MODEL__: boolean;
export const TOWN_ALLOWED = (!!import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf') && typeof __TOWN_MODEL__ !== 'undefined' && __TOWN_MODEL__;
export const TOWN_NAME = 'Adzope Crescent';
export const TOWN_TILE = 'wuse2-sq2_0';
export const TOWN_MODEL = '/models/dev-only/adzope-town.glb', TOWN_DATA = '/models/dev-only/adzope-town.json';

export const TOWN_CENTRE: XZ = [-434, -1440];
const ROT = (15 * Math.PI) / 180, C = Math.cos(ROT), S = Math.sin(ROT);
/** The model's yaw in the world (about y). */
export const TOWN_YAW = -ROT;
export const townToWorld = (u: number, v: number): XZ => [TOWN_CENTRE[0] + u * C - v * S, TOWN_CENTRE[1] + u * S + v * C];
export const worldToTown = (x: number, z: number): XZ => { const a = x - TOWN_CENTRE[0], b = z - TOWN_CENTRE[1]; return [a * C + b * S, b * C - a * S]; };

/** The town's level ground (u0, v0, u1, v1), and its height: the real ground there is between −2.5 and −6.9 m. */
export const TOWN_RECT: [number, number, number, number] = [-50, -60, 50, 64];
export const TOWN_Y = -6.2;
/** The bank from the level ground back to the real ground. */
export const TOWN_BANK = 20;

// ---- its streets
/** On the OpenStreetMap centreline of an unnamed service road (no kerbs), straight on from the town's cross street. */
export const TOWN_JOINS_OSM_WAY = 586456075;
export const TOWN_STREET_V = 21.6, TOWN_LANE_WIDTH = 6;
const OSM_A: XZ = [-326.49, -1432.56], OSM_B: XZ = [-359.03, -1385.1];
export const TOWN_JUNCTION: XZ = (() => {
  const [px, pz] = townToWorld(0, TOWN_STREET_V), dx = OSM_B[0] - OSM_A[0], dz = OSM_B[1] - OSM_A[1];
  const t = ((px - OSM_A[0]) * S - (pz - OSM_A[1]) * C) / (dx * S - dz * C);
  return [OSM_A[0] + dx * t, OSM_A[1] + dz * t];
})();
/** The lane's length in town metres: from the cross street's end to the real road. */
export const TOWN_LANE: [number, number] = [43, worldToTown(...TOWN_JUNCTION)[0]];
const MAIN_U = -12.7, SOUTH_U = 2.4, SOUTH_V = 59;
/** Streets for the network, the map and auto drive (they share exact points). */
export const TOWN_STREETS: { id: number; name: string; width: number; line: XZ[] }[] = [
  { id: -60, name: `${TOWN_NAME} town street`, width: 7, line: [TOWN_JUNCTION, townToWorld(SOUTH_U, TOWN_STREET_V), townToWorld(MAIN_U, TOWN_STREET_V), townToWorld(-21, TOWN_STREET_V)] },
  { id: -61, name: `${TOWN_NAME} town hill`, width: 7, line: [townToWorld(MAIN_U, TOWN_STREET_V), townToWorld(MAIN_U, -36)] },
  { id: -62, name: `${TOWN_NAME} town lane`, width: 7, line: [townToWorld(SOUTH_U, TOWN_STREET_V), townToWorld(SOUTH_U, SOUTH_V)] },
];

const outside = (u: number, v: number) => Math.hypot(Math.max(TOWN_RECT[0] - u, 0, u - TOWN_RECT[2]), Math.max(TOWN_RECT[1] - v, 0, v - TOWN_RECT[3]));
export const inTown = (x: number, z: number) => outside(...worldToTown(x, z)) === 0;
export const onTownLane = (x: number, z: number) => { const [u, v] = worldToTown(x, z); return u >= TOWN_LANE[0] && u <= TOWN_LANE[1] && Math.abs(v - TOWN_STREET_V) <= TOWN_LANE_WIDTH / 2; };
const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/** The real ground `base` at a point, levelled for the town. */
export function townPad(x: number, z: number, base: number): number {
  if (Math.abs(x - TOWN_CENTRE[0]) > 110 || Math.abs(z - TOWN_CENTRE[1]) > 110) return base;
  const d = outside(...worldToTown(x, z));
  return d >= TOWN_BANK ? base : TOWN_Y + (base - TOWN_Y) * smooth(d / TOWN_BANK);
}

/** Measured from the model. Heights in cm over TOWN_Y, row by row from u0, v0; `road`: 1 on the streets. */
export interface TownData {
  grid: { u0: number; v0: number; step: number; nu: number; nv: number; h: number[]; road: string };
  /** Convex outlines in town metres with their bottom and top over TOWN_Y. */
  solids: { p: XZ[]; y0: number; y1: number; n: string }[];
  /** Steps in the ground too high to walk up: [u, v, u, v, bottom, top]. */
  ledges: [number, number, number, number, number, number][];
}
/** Walking height at a point of the town or its lane; null elsewhere. `groundY`: the bare ground there. */
export function townGround(d: TownData, x: number, z: number, groundY: number): number | null {
  const [u, v] = worldToTown(x, z), g = d.grid;
  const lane = u >= TOWN_LANE[0] && u <= TOWN_LANE[1] && Math.abs(v - TOWN_STREET_V) <= TOWN_LANE_WIDTH / 2 ? groundY + LANE_H : null;
  if (outside(u, v) > 0) return lane;
  const fu = (u - g.u0) / g.step - 0.5, fv = (v - g.v0) / g.step - 0.5;
  const at = (i: number, j: number) => g.h[Math.max(0, Math.min(g.nv - 1, j)) * g.nu + Math.max(0, Math.min(g.nu - 1, i))];
  const i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j, q = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)];
  // smooth on slopes, sharp at a ledge
  const h = Math.max(...q) - Math.min(...q) > LEDGE * 100 ? at(Math.round(fu), Math.round(fv)) : (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b;
  return Math.max(TOWN_Y + h / 100, lane ?? -Infinity);
}
export const LANE_H = 0.08, LEDGE = 0.45;
export function onTownRoad(d: TownData, x: number, z: number): boolean {
  if (onTownLane(x, z)) return true;
  const [u, v] = worldToTown(x, z), g = d.grid, i = Math.floor((u - g.u0) / g.step), j = Math.floor((v - g.v0) / g.step);
  return i >= 0 && j >= 0 && i < g.nu && j < g.nv && g.road[j * g.nu + i] === '1';
}
