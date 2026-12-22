import { COMMUNITY_BUILDINGS, FOOT_LANES, FORECOURT, PARCEL_DESK, PAVEMENT, PLOT, STREETS, SURFACE_H, plotToWorld, type PlotRect } from './communityPlan.ts';
import { PART_SIZE, SHANTY, wallRect } from './shanty.ts';
import type { RoadLayer } from '../wuse2/geo/roadLayers.ts';

/**
 * The street of New Dawn Community: kerbs, side drain, paint, solar street lights and trees. ARTISTIC, like the rest of the
 * community: no real place is copied. The surfaces are handed to the city's own road renderer (GeoRoads), so the asphalt,
 * the painted kerbs and the paving are the same materials as in Wuse II.
 *
 * Pure (no three.js, no React): plot metres in, world metres out. Checked by tests/geo/new-dawn-community.test.ts.
 */
const KERB = 0.2, KERB_H = 0.1;
/** The gaps in a run from z0 to z1 (or x0 to x1), as the pieces that are left. */
const pieces = (from: number, to: number, gaps: [number, number][]): [number, number][] => {
  const out: [number, number][] = [];
  let a = from;
  for (const [g0, g1] of gaps) { if (g0 > a) out.push([a, g0]); a = Math.max(a, g1); }
  if (to > a) out.push([a, to]);
  return out;
};
/** Where the foot lanes open onto the main street's west side (plot z). */
const LANE_MOUTHS = FOOT_LANES.filter((r) => r[2] === STREETS[1][0]).map((r): [number, number] => [r[1], r[3]]);
/** Lowered kerb on the shops' side: at the shop, and at the crossing in front of the home (plot z). */
export const CROSSING: [number, number] = [62, 66];
const SHOP_DROP: [number, number] = [36, 39];

const WEST = STREETS[1][0], EAST = STREETS[1][2], NORTH = STREETS[0][1], SOUTH = STREETS[0][3], END = STREETS[0][2], TURN = STREETS[2];
const west = pieces(NORTH, TURN[1] - KERB, LANE_MOUTHS);
export const KERBS: PlotRect[] = [
  [WEST - KERB, NORTH - KERB, END, NORTH],
  [EAST + KERB, SOUTH, END, SOUTH + KERB],
  ...west.map(([a, b]): PlotRect => [WEST - KERB, a, WEST, b]),
  ...pieces(SOUTH, TURN[3], [SHOP_DROP, CROSSING]).map(([a, b]): PlotRect => [EAST, a, EAST + KERB, b]),
  [TURN[0], TURN[1] - KERB, WEST, TURN[1]],
  [TURN[0] - KERB, FOOT_LANES[3][3], TURN[0], TURN[3]],
  [TURN[0] - KERB, TURN[3], EAST + KERB, TURN[3] + KERB],
];
/** An open side drain along the west kerb, broken where the lanes cross it. */
const DRAIN_X: [number, number] = [WEST - 1, WEST - KERB];
const drain = west.map(([a, b]): PlotRect => [DRAIN_X[0], a, DRAIN_X[1], b]);
const channel = drain.map(([x0, z0, x1, z1]): PlotRect => [x0 + 0.2, z0 + 0.1, x1 - 0.2, z1 - 0.1]);

const MID_X = (WEST + EAST) / 2, MID_Z = (NORTH + SOUTH) / 2, LINE = 0.06;
const dashes = (from: number, to: number): [number, number][] => { const o: [number, number][] = []; for (let a = from; a + 3 <= to; a += 7) o.push([a, a + 3]); return o; };
export const PAINT: PlotRect[] = [
  ...[...dashes(16, 60), ...dashes(69, 130)].map(([a, b]): PlotRect => [MID_X - LINE, a, MID_X + LINE, b]),
  ...dashes(119, 141).map(([a, b]): PlotRect => [a, MID_Z - LINE, b, MID_Z + LINE]),
  // the crossing between the middle lane and the home
  ...Array.from({ length: 7 }, (_, i): PlotRect => [WEST + 0.25 + i, CROSSING[0] + 0.5, WEST + 0.75 + i, CROSSING[1] - 0.5]),
];

/** Plot rectangles as a road layer: a vertex at least every 3 m, so that it lies on the ground. */
function layer(rects: PlotRect[], height: number): RoadLayer {
  const pos: number[] = [], idx: number[] = [], rings: [number, number][][] = [];
  const cuts = (a: number, b: number) => { const n = Math.max(1, Math.ceil((b - a) / 3)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  for (const [x0, z0, x1, z1] of rects) {
    const xs = cuts(x0, x1), zs = cuts(z0, z1), base = pos.length / 2, w = xs.length;
    for (const z of zs) for (const x of xs) pos.push(...plotToWorld(x, z));
    for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < w; i++) { const a = base + j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    const ring: [number, number][] = [...xs.map((x): [number, number] => [x, z0]), ...zs.slice(1).map((z): [number, number] => [x1, z]), ...xs.slice(0, -1).reverse().map((x): [number, number] => [x, z1]), ...zs.slice(1, -1).reverse().map((z): [number, number] => [x0, z])];
    rings.push(ring.map(([x, z]) => plotToWorld(x, z)));
  }
  return { pos, idx, height, rings };
}
const flat = (rects: PlotRect[], height: number): RoadLayer => ({ ...layer(rects, height), rings: [] });
/** The layers GeoRoads draws. */
export const STREET_LAYERS: Record<string, RoadLayer> = {
  asphalt: flat(STREETS, SURFACE_H),
  markings: flat(PAINT, SURFACE_H + 0.012),
  edgeKerb: layer(KERBS, KERB_H),
  drain: flat(drain, SURFACE_H + 0.01),
  gutter: flat(channel, SURFACE_H + 0.02),
  stoneKerb: flat([], 0),
  sidewalk: flat(PAVEMENT, SURFACE_H),
};

// ---- street lights
/** [plot x, plot z, yaw]: the arm reaches over the street or lane it lights. */
const E = Math.PI / 2, S = 0, N = Math.PI;
export const LIGHTS: [number, number, number][] = [
  ...[20, 45, 70, 94.5, 119].map((z): [number, number, number] => [WEST - 1.5, z, E]),
  [TURN[0] - 1, 140, E],
  [123, SOUTH + 1, N], [137, SOUTH + 1, N],
  ...[FOOT_LANES[0], FOOT_LANES[1], FOOT_LANES[2]].flatMap((r) => [18, 59, 92].map((x): [number, number, number] => [x, r[1] - 0.5, S])),
  ...[18, 56, 88].map((x): [number, number, number] => [x, FOOT_LANES[3][3] + 0.6, N]),
];

// ---- trees
export interface CommunityTree { px: number; pz: number; height: number; yaw: number; model: 'urban' | 'palm' }
/** Planted between the street and the rooms: [plot z]. */
const STREET_TREES = [38, 57, 76, 88, 106, 125];
/** Where trees may grow on their own, and how far apart (m): the plot's edges and its open ground. */
const GROVES: { rect: PlotRect; step: number }[] = [
  { rect: [3, 3, 102, 24], step: 11 }, { rect: [1.2, 26, 2.6, 130], step: 10 }, { rect: [3, 138, 96, 147.5], step: 10 },
  { rect: [131, 15, 147.5, 146], step: 10 }, { rect: [121, 84, 131, 146], step: 11 },
  { rect: [104, 1, 140, 2.4], step: 8 }, { rect: [98, 148, 130, 149], step: 8 },
];
/** Things a trunk keeps away from, and by how much (m). */
const far = (r: PlotRect, x: number, z: number) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
const local = (r: { x0: number; z0: number; x1: number; z1: number }): PlotRect => [r.x0 - PLOT.x0, r.z0 - PLOT.z0, r.x1 - PLOT.x0, r.z1 - PLOT.z0];
const KEEP: [PlotRect, number][] = [
  ...[...STREETS, ...FOOT_LANES, FORECOURT, ...PAVEMENT].map((r): [PlotRect, number] => [r, 1.2]),
  ...COMMUNITY_BUILDINGS.map((b): [PlotRect, number] => [local({ x0: b.at[0] - b.def.width / 2, z0: b.at[1] - b.def.depth / 2, x1: b.at[0] + b.def.width / 2, z1: b.at[1] + b.def.depth / 2 }), 4]),
  ...SHANTY.filter((p) => !PART_SIZE[p.part].round).map((p): [PlotRect, number] => [local(wallRect(p)), 2.5]),
  ...LIGHTS.map(([x, z]): [PlotRect, number] => [[x, z, x, z], 5]),
  [[PARCEL_DESK[0], PARCEL_DESK[1], PARCEL_DESK[0], PARCEL_DESK[1]], 5],
  [[119.5, 74, 123.5, 78], 4], [[116, 14, 120, 25], 4],
];
export const mayPlant = (x: number, z: number) => KEEP.every(([r, gap]) => far(r, x, z) >= gap);

function plant(): CommunityTree[] {
  let seed = 2026;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const out: CommunityTree[] = STREET_TREES.map((pz) => ({ px: WEST - 4, pz, height: 6 + r() * 1.2, yaw: r() * 6.28, model: 'urban' }));
  for (const { rect: [x0, z0, x1, z1], step } of GROVES) {
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = x0 + ((i + 0.15 + r() * 0.7) * (x1 - x0)) / nx, pz = z0 + ((j + 0.15 + r() * 0.7) * (z1 - z0)) / nz, palm = r() < 0.35, size = r(), yaw = r() * 6.28, gone = r() < 0.2;
      if (gone || !mayPlant(px, pz) || out.some((t) => Math.hypot(t.px - px, t.pz - pz) < 5)) continue;
      out.push({ px, pz, height: palm ? 8.5 + size * 3 : 6.5 + size * 3, yaw, model: palm ? 'palm' : 'urban' });
    }
  }
  return out;
}
export const TREES: CommunityTree[] = plant();
