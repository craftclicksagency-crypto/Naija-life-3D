/**
 * The Estate Link: a FICTIONAL road joining Abuja Estate (a fictional neighbourhood) to Wuse II.
 *
 * Evidence: ARTISTIC (development metadata). Abuja Estate has no real-world position. Its placement
 * here, and the link road, exist only so the game's two areas join by road. Neither is a real Abuja
 * road or place, and the map draws both as fictional. Nothing real is moved or altered: the link
 * starts at the OSM end of Dokolo Close (way 995454713), 6 m past the edge of the Wuse II data,
 * turns away from the real house at the end of the close, and runs outside the data area, at least
 * 13 m from every real building (tests/geo/estate-link.test.ts).
 *
 * Centreline (shared "Abuja frame" = NL-WUSE2-TM world metres, x east, z south):
 *   E (data edge) ─ D0 (OSM end of Dokolo Close) ─ Wuse II side ─ T (gate) ─ estate side ─ G ─ Abuja Estate
 * Each world renders its own side plus a short stub past the gate. Crossing the gate line swaps
 * the loaded world (road-aligned transition), keeping the player's position and heading.
 *
 * Pure (no three.js, no React): used by both worlds, the map, routing and tests.
 */
export type XZ = [number, number];

export const LINK_EVIDENCE = 'ARTISTIC' as const;
export const LINK_NAME = 'Estate Link Road';

/** Where Dokolo Close crosses the edge of the Wuse II data, and its OSM end point just beyond. */
export const E: XZ = [-1836.069, -1005.137];
export const D0: XZ = [-1840.67, -1001.18];
/** Dokolo Close's heading as it leaves the data (unit, outward). */
export const dW: XZ = ((x: number, z: number): XZ => { const L = Math.hypot(x, z); return [x / L, z / L]; })(-0.75821, 0.65201);
const rot = ([x, z]: XZ, deg: number): XZ => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, -x * s + z * c]; };
/** Turn at D0 (away from the house at the end of the close), and at the gate (hides each side from the other). */
export const TURN_DEG = 50, BEND_DEG = -30;
/** Lengths: Wuse II side (D0 → gate), estate side (gate → the estate street at s = −36). */
export const LW = 85, LE = 110;
/** Road surface height of the whole link (= the Wuse II ground at E; the estate street sits at y = 0). */
export const LINK_Y = -8.44;

/** Unit directions of the Wuse II side (after the turn) and the estate side. */
export const dK: XZ = rot(dW, TURN_DEG);
export const dE: XZ = rot(dK, BEND_DEG);
/** The gate (transition line) and the stub length each world renders past it. */
export const T: XZ = [D0[0] + dK[0] * LW, D0[1] + dK[1] * LW];
export const STUB = 28;

/**
 * The owner's gate model (Meshy AI Pro, owner's rights: docs/asset-register.md) over the road just past T on
 * the estate side, in place of the plain arch at T (owner decision, 16 Dec 2026). It stands in the fictional Estate Link, so it is the
 * estate's gate and is not presented as the real Abuja City Gate. Measured from
 * models/landmarks/abuja-city-gate.glb (model units, centred on x and z, base at y = 0): the opening is
 * 0.72 wide and 0.714 high, the legs reach 0.95 out at the foot, the depth is 0.625 and the height 1.822.
 * At SCALE 11 the opening is 7.9 m wide over the 7.4 m carriageway and kerbs (7.06 m high above the road,
 * once sunk: `sink`), and the gate is 20.9 m wide, inside the corridor's walls (23.2 m apart).
 */
export const LINK_GATE = {
  scale: 11,
  openingHalf: 0.36,
  openingTop: 0.714,
  footHalf: 0.95,
  depthHalf: 0.3125,
  height: 1.822,
  /**
   * The model stands on a solid plinth 0.070 high that runs right across under the opening (it would be a
   * 0.77 m step across the road). The gate is sunk by this much so the plinth top is just below the road
   * surface: the opening is (openingTop − sink) × scale = 7.06 m high above the road.
   */
  sink: 0.072,
  /**
   * How far past T, along the estate side (dE), the gate's centre stands. Square to that straight piece, not
   * across the 30° bend at T: across the bend its legs' inner corners would reach 3.02 m from the centreline,
   * onto the asphalt. Here the back face is 2.6 m past T, inside the stretch both worlds draw (STUB).
   */
  along: 6,
  /** Trees on the verges keep this far (straight-line) from the gate's centre. */
  treeClear: 13,
  /**
   * The roadside welcome board moves this far back along the Wuse II side from T, clear of the legs (5.4 m to the
   * nearest leg corner) and of Ahmadu Bello Way's junction mouth (4.2 m; linkJunction.ts, Wuse II Stage B: it was 10).
   */
  boardBack: 7,
} as const;
/** The gate's centre on the road (Abuja frame). */
export const GATE_AT: XZ = [T[0] + dE[0] * LINK_GATE.along, T[1] + dE[1] * LINK_GATE.along];
/** Direction across the gate's depth (along the estate-side road) and its span (to the right of it). */
export const GATE_MD: XZ = dE;
export const GATE_NN: XZ = [-GATE_MD[1], GATE_MD[0]];
/**
 * The gate's two legs as solid rectangular footprints (Abuja frame, 4 corners each): across the road from the
 * opening's edge to the foot, along it over 90% of the depth.
 */
export function gateLegs(): XZ[][] {
  const k = LINK_GATE.scale, v0 = LINK_GATE.openingHalf * k, v1 = LINK_GATE.footHalf * k * 0.97, d = LINK_GATE.depthHalf * k * 0.9;
  const P = (v: number, a: number): XZ => [GATE_AT[0] + GATE_NN[0] * v + GATE_MD[0] * a, GATE_AT[1] + GATE_NN[1] * v + GATE_MD[1] * a];
  return [-1, 1].map((sg) => [P(sg * v0, -d), P(sg * v1, -d), P(sg * v1, d), P(sg * v0, d)]);
}

// ---------------------------------------------------------------------------------------------
// Abuja Estate placement (fictional): estate world (x, z) ↔ Abuja frame. The estate street runs
// along −z in its own world (straight for s < 30); the link enters it at s = −36, its far end (the
// gate) is s = −36 − LE.
// ---------------------------------------------------------------------------------------------
/** Estate street-frame lateral offset of the link's centreline (the centre of the estate's asphalt). */
export const ESTATE_LINK_U = -1.19;
export const ESTATE_LINK_S0 = -36, ESTATE_GATE_S = -36 - LE;
const F = dE;                       // travel into the estate (increasing s = estate −z)
const RIGHT: XZ = [-F[1], F[0]];    // right of travel (x east, z south)
/** Abuja-frame position of the estate world origin, chosen so the estate gate point lands on T. */
const P: XZ = [T[0] - ESTATE_LINK_U * RIGHT[0] + -ESTATE_GATE_S * F[0], T[1] - ESTATE_LINK_U * RIGHT[1] + -ESTATE_GATE_S * F[1]];

/** Estate world → Abuja frame (rigid: rotation + translation; the street's own s/u mapping is unchanged). */
export function estateToAbuja(x: number, z: number): XZ {
  return [P[0] + x * RIGHT[0] - z * F[0], P[1] + x * RIGHT[1] - z * F[1]];
}
/** Abuja frame → estate world. */
export function abujaToEstate(X: number, Z: number): XZ {
  const dx = X - P[0], dz = Z - P[1];
  return [dx * RIGHT[0] + dz * RIGHT[1], -(dx * F[0] + dz * F[1])];
}
/** The estate frame (for building one mesh in the Abuja frame and placing it in the estate world). */
export const ESTATE_FRAME = { origin: P, right: RIGHT, forward: F };
/** Estate y + ESTATE_DY = Abuja-frame y. */
export const ESTATE_DY = LINK_Y;
/** A heading (yaw: forward = (sin, cos)) in the estate world → Abuja frame, and back. */
export function estateYawToAbuja(yaw: number): number {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return Math.atan2(fx * RIGHT[0] - fz * F[0], fx * RIGHT[1] - fz * F[1]);
}
export function abujaYawToEstate(yaw: number): number {
  const gx = Math.sin(yaw), gz = Math.cos(yaw);
  return Math.atan2(gx * RIGHT[0] + gz * RIGHT[1], -(gx * F[0] + gz * F[1]));
}

/** The link's centreline in the Abuja frame, from the OSM end of Dokolo Close to the estate street. */
export const G: XZ = estateToAbuja(ESTATE_LINK_U, -ESTATE_LINK_S0);
export const LINK_CENTRELINE: XZ[] = [D0, T, G];
export const LINK_LENGTH = Math.hypot(T[0] - D0[0], T[1] - D0[1]) + Math.hypot(G[0] - T[0], G[1] - T[1]);

// ---------------------------------------------------------------------------------------------
// Cross-section (shared by both worlds' meshes, ground and road tests)
// ---------------------------------------------------------------------------------------------
export const PROFILE = {
  road: 3.5,       // half-width of the asphalt (7 m carriageway)
  kerb: 0.2,
  sidewalk: 2.4,
  verge: 5.5,      // grass verge with trees and lights
  wall: 0.25,      // boundary wall at the verge edge
  heights: { road: 0, kerb: 0.18, sidewalk: 0.18, verge: 0.12 },
} as const;
/**
 * Wuse II side: depth of the corridor's retaining walls below the verge. South of the data the real ground
 * (OSM terrain of tile wuse2-s1) falls up to 4.6 m below the link (measured along the walls), so the
 * corridor's sides and the stub's end go down past it, and nothing walks or drives under them.
 */
export const RETAINING_DEPTH = 6;
/** Half-width to the outer face of the boundary walls. */
export const HALF_WIDTH = PROFILE.road + PROFILE.kerb + PROFILE.sidewalk + PROFILE.verge + PROFILE.wall;

/**
 * How far the link reaches inside the Wuse II data edge along Dokolo Close: drivable from INSIDE
 * (overlapping the end of the existing road surface, which is narrow and irregular there), paved
 * (drawn) from PAVE_INSIDE, where the existing surface stops.
 */
export const INSIDE = 14, PAVE_INSIDE = 8.5;
/** Straight pieces of the corridor: start, direction, along-range, and which world draws them. */
export interface LinkSegment { a0: XZ; d: XZ; from: number; to: number; side: 'wuse' | 'estate'; stub?: boolean }
export const SEGMENTS: LinkSegment[] = [
  // from 8.5 m inside the data edge: the Wuse II road surface of Dokolo Close stops 7 m short of
  // the edge although the OSM way continues to D0, so the link paves that stretch (on the terrain)
  { a0: E, d: dW, from: -INSIDE, to: Math.hypot(D0[0] - E[0], D0[1] - E[1]), side: 'wuse' },
  { a0: D0, d: dK, from: 0, to: LW, side: 'wuse' },
  { a0: T, d: dE, from: 0, to: LE + 4, side: 'estate' },
];
/**
 * How far the estate world draws the Wuse II piece back from the gate (its view stub). Wuse II Stage B: almost to
 * Dokolo Close (was STUB), so from the gate the estate world shows the whole link and its junction with Ahmadu Bello
 * Way (whose real surfaces it draws there: EstateSurroundings.tsx). It is only seen: the swap is at the gate.
 */
export const ESTATE_VIEW_STUB = LW - 2;
/** Each world's pieces: its own side plus a stub of the other side past the gate. */
export function worldSegments(world: 'wuse' | 'estate'): LinkSegment[] {
  return world === 'wuse'
    ? [SEGMENTS[0], SEGMENTS[1], { a0: T, d: dE, from: 0, to: STUB, side: 'estate', stub: true }]
    : [SEGMENTS[2], { a0: T, d: [-dK[0], -dK[1]], from: 0, to: ESTATE_VIEW_STUB, side: 'wuse', stub: true }];
}

function local(p: XZ, a0: XZ, d: XZ): { a: number; v: number } {
  const dx = p[0] - a0[0], dz = p[1] - a0[1];
  return { a: dx * d[0] + dz * d[1], v: dx * -d[1] + dz * d[0] };
}
/** Where a point lies on the link (Abuja frame): side, along-distance on its piece, lateral offset; null if outside. */
export function onLink(X: number, Z: number): { side: 'wuse' | 'estate'; seg: number; a: number; v: number } | null {
  let best: { side: 'wuse' | 'estate'; seg: number; a: number; v: number } | null = null;
  SEGMENTS.forEach((s, i) => {
    const l = local([X, Z], s.a0, s.d);
    const lo = s.from - (i === 0 ? 0.5 : HALF_WIDTH), hi = s.to + (i === SEGMENTS.length - 1 ? 0 : HALF_WIDTH);
    if (l.a >= lo && l.a <= hi && Math.abs(l.v) <= HALF_WIDTH && (!best || Math.abs(l.v) < Math.abs(best.v))) best = { side: s.side, seg: i, a: l.a, v: l.v };
  });
  return best;
}
/**
 * Where a point lies on the part of the link that the Wuse II world draws and walls in: the Wuse II side
 * plus the stub past the gate, inside the walls (corridorPolygons('wuse'); onLink's rectangles reach a
 * little past the walls at the bends). The rest of the estate side is not part of the
 * Wuse II world: there the ground is an expansion tile's real OSM ground (wuse2-s1 covers this square), so
 * ground, the gate swap and the road network use this test, not the whole corridor. Null if outside.
 */
export function onWuseLink(X: number, Z: number): ReturnType<typeof onLink> {
  const l = onLink(X, Z);
  if (!l) return null;
  wusePolys ??= corridorPolygons('wuse');
  return wusePolys.some((poly) => inConvex(poly, X, Z)) ? l : null;
}
let wusePolys: XZ[][] | null = null;
function inConvex(poly: XZ[], x: number, z: number): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}
/** Surface height of the link at a lateral offset v (road, kerb, sidewalk, verge). */
export function linkHeightAt(v: number): number {
  const a = Math.abs(v), p = PROFILE;
  if (a <= p.road) return LINK_Y + p.heights.road;
  if (a <= p.road + p.kerb + p.sidewalk) return LINK_Y + p.heights.sidewalk;
  return LINK_Y + p.heights.verge;
}
/** Is this Abuja-frame point on the link's carriageway (cars)? */
export function onLinkRoad(X: number, Z: number): boolean {
  const l = onLink(X, Z);
  return !!l && Math.abs(l.v) <= PROFILE.road + PROFILE.kerb;
}

/**
 * Wuse II: the outer side of the bend at the gate (T), where the side walls of the Wuse II piece and the stub
 * end apart and leave a gap. The closing wall runs between their ends (wall centrelines, Abuja frame).
 */
export function gateBendClosure(): [XZ, XZ] {
  const sg = dK[0] * dE[1] - dK[1] * dE[0] > 0 ? -1 : 1; // outer side: opposite the turn (as LinkRoad's fillBend)
  const v = HALF_WIDTH - PROFILE.wall / 2;
  return [[T[0] - dK[1] * sg * v, T[1] + dK[0] * sg * v], [T[0] - dE[1] * sg * v, T[1] + dE[0] * sg * v]];
}
/** Convex walkable areas (Abuja frame) of one world's pieces, with the corners at the turns filled. */
export function corridorPolygons(world: 'wuse' | 'estate'): XZ[][] {
  const inner = HALF_WIDTH - PROFILE.wall;
  const segs = worldSegments(world);
  const quad = (s: LinkSegment): XZ[] => {
    const n: XZ = [-s.d[1], s.d[0]];
    const p = (a: number, v: number): XZ => [s.a0[0] + s.d[0] * a + n[0] * v, s.a0[1] + s.d[1] * a + n[1] * v];
    return [p(s.from - 0.5, -inner), p(s.to + 0.5, -inner), p(s.to + 0.5, inner), p(s.from - 0.5, inner)];
  };
  const polys = segs.map(quad);
  // corner pieces: convex hull of the meeting ends (end of one piece, start of the next at the same point)
  const meet = (a: XZ[], b: XZ[]) => hull([a[1], a[2], b[0], b[3]]);
  if (world === 'wuse') polys.push(meet(polys[0], polys[1]), meet(polys[1], polys[2]));
  else polys.push(hull([polys[0][0], polys[0][3], polys[1][0], polys[1][3]]));
  return polys;
}
function hull(pts: XZ[]): XZ[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: XZ, a: XZ, b: XZ) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XZ[] = [], upper: XZ[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (const q of [...p].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * The gate is the mitre line of the bend at T, where the Wuse II piece (along dK) meets the estate piece (along
 * dE): the line through T across the bisector of the two directions. GATE_N points across it into the estate.
 */
export const GATE_N: XZ = ((x: number, z: number): XZ => { const L = Math.hypot(x, z); return [x / L, z / L]; })(dK[0] + dE[0], dK[1] + dE[1]);
const acrossGate = (X: number, Z: number) => (X - T[0]) * GATE_N[0] + (Z - T[1]) * GATE_N[1];
/** Past the gate (into the estate side) belongs to Abuja Estate. */
export function pastGate(X: number, Z: number): boolean {
  return acrossGate(X, Z) > 0;
}
/**
 * Signed distance (m) across the gate line: positive on the estate side, negative on the Wuse II side, null off
 * the link. Crossings use a margin (GATE_MARGIN) so a swap never bounces back. It is one straight line, so the
 * distance is continuous and grows steadily along any drive through the bend, in every lane. (It used to be the
 * distance along whichever piece was laterally nearer: off the centreline at the bend that jumped by up to 3 m,
 * so a car driving on through the gate counted as crossing it forward, back and forward again, and the two areas
 * handed the passenger back and forth: tests/geo/estate-link.test.ts.)
 */
export function gateCoord(X: number, Z: number): number | null {
  return onLink(X, Z) ? acrossGate(X, Z) : null;
}
export const GATE_MARGIN = 0.6;
/** Distance (m) to the gate (for preloading the other world before the player reaches it). */
export function distanceToGate(X: number, Z: number): number {
  return Math.hypot(X - T[0], Z - T[1]);
}

/** Development metadata (never shown to players). */
export const LINK_METADATA = {
  evidence: LINK_EVIDENCE,
  name: LINK_NAME,
  attachesTo: { osmWay: 995454713, name: 'Dokolo Close', point: D0, note: 'OSM end of the way, 6 m outside the data edge' },
  placement: 'Abuja Estate is fictional; its placement and the link are artistic choices so the areas join by road.',
  lengths: { wuseSide: LW, estateSide: LE, total: LINK_LENGTH },
};
