/**
 * The New Dawn access lane: a FICTIONAL road from the real Herbert Macaulay Way to the plot of New Dawn Community (H02,
 * docs/abuja/h01/master-plan.md).
 *
 * Evidence: ARTISTIC. Neither the community nor this lane is a real Abuja place, and the map draws the lane as fictional.
 * Nothing real is moved: it starts on the OSM centreline of Herbert Macaulay Way's southbound carriageway (way 28933603,
 * one-way), so cars turn right in and right out, and the real median is not cut. It is never written to the
 * OpenStreetMap road lists: it has its own network id and its own surface file (tools/geo/build-access-lane.mjs).
 *
 * Pure (no three.js, no React): used by the network, the tile loader, the map, the builder and the tests.
 */
type XZ = [number, number];

export const LANE_EVIDENCE = 'ARTISTIC' as const;
export const LANE_NAME = 'New Dawn Access Lane';
/** Its id in the road network (negative: never an OSM way; the Estate Link is -1, the estate street -2). */
export const LANE_ID = -50;
/** The real road it joins, and the built section that holds the whole lane. */
export const LANE_JOINS_OSM_WAY = 28933603;
export const LANE_TILE = 'wuse2-sq2_4';
/** On the OSM centreline of way 28933603 (the approved junction point of the H01 plan). */
export const LANE_JUNCTION: XZ = [-412, 1320.4];
/** On the east edge of the approved plot, 8 m south of its north-east corner (the H01 concept plan). */
export const LANE_END: XZ = [-444.3, 1341.7];
export const LANE_LINE: XZ[] = [LANE_JUNCTION, LANE_END];
/**
 * A two-way residential road: 7 m, as build-roads.mjs gives one. It is also the width a car needs to turn round in the road
 * (turnManeuver.ts), and drives never end in a narrower dead end (routing.ts).
 */
export const LANE_WIDTH = 7;
/**
 * The lane ends in a turning circle round LANE_END (kerb to kerb radius, m). Auto drive parks at a road's end, and a car with
 * its nose on the last metre of a plain dead end cannot turn round (found driving it in the game, 18 Dec 2026).
 */
export const LANE_HEAD_R = 9;
/** The opening in the circle's west kerb, where New Dawn Community's street leaves it (world z, as wide as the lane). */
export const LANE_HEAD_OPENING: [number, number] = [LANE_END[1] - LANE_WIDTH / 2, LANE_END[1] + LANE_WIDTH / 2];

type Layer = { pos: number[]; idx: number[]; height: number; rings?: XZ[][] };
export interface LanePatch {
  tile: string;
  /** Per layer: size of the tile's layer it was made for, the triangles and rings it replaces, and the new ones. */
  layers: Record<string, { base: [number, number, number]; drop: number[]; pos: number[]; idx: number[]; dropRings: number[]; rings: XZ[][] }>;
}

/**
 * The tile's road surfaces with the lane's mouth opened and the lane added. Null if the patch was made for another
 * build of the tile (its layer sizes differ): rebuild it with tools/geo/build-access-lane.mjs.
 */
export function withLane<L extends Layer>(layers: Record<string, L>, patch: LanePatch): Record<string, L> | null {
  for (const [k, p] of Object.entries(patch.layers)) {
    const l = layers[k];
    if (!l || l.pos.length !== p.base[0] || l.idx.length !== p.base[1] || (l.rings?.length ?? 0) !== p.base[2]) return null;
  }
  const out: Record<string, L> = { ...layers };
  for (const [k, p] of Object.entries(patch.layers)) {
    const l = layers[k], drop = new Set(p.drop), dropRings = new Set(p.dropRings), n = l.pos.length / 2;
    const idx: number[] = [];
    for (let t = 0; t < l.idx.length; t += 3) if (!drop.has(t / 3)) idx.push(l.idx[t], l.idx[t + 1], l.idx[t + 2]);
    for (const i of p.idx) idx.push(n + i);
    out[k] = { ...l, pos: [...l.pos, ...p.pos], idx, ...(l.rings ? { rings: [...l.rings.filter((_, i) => !dropRings.has(i)), ...p.rings] } : {}) };
  }
  return out;
}
