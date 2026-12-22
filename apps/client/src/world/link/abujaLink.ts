/**
 * Abuja Estate's entrance road: the estate's own road from a real Wuse II street to its main street.
 *
 * Owner decision, 19 Dec 2026: the estate stands at a real place in Wuse II and is one city with it. It stands on the open
 * ground east of Sani Abacha Way, by Memorial Drive, inside the OpenStreetMap outline of Wuse II. Its grounds cover no public
 * street (only unnamed service tracks end at its wall: estatePad.ts). Its entrance meets the real
 * residential street OSM way 169039656 in a square T-junction at D0, one of that street's own nodes.
 *
 * Evidence: the place and the street are real (OSM); the estate itself and its roads are ARTISTIC (development metadata):
 * no such estate is mapped there. Nothing real is moved: the junction is a node of the street's OSM centreline.
 *
 * Centreline (shared "Abuja frame" = NL-WUSE2-TM world metres, x east, z south), bending 25° at T so cars turn in off the street at a right angle:
 *   D0 (street centreline) ─ mouth, drawn with the street's section (entranceMouth.ts) ─ T (edge of the estate) ─ G ─ Abuja Estate
 * The two sides still keep their own coordinates (saves, missions and buildings use them), joined by one rigid transform. Each side
 * draws the other at its true place, so crossing T changes only the coordinates, not what is seen.
 *
 * Pure (no three.js, no React): used by both sides, the map, routing and tests.
 */
export type XZ = [number, number];

export const LINK_EVIDENCE = 'ARTISTIC' as const;
export const LINK_NAME = 'Abuja Estate Road';

/** The real street the entrance road joins, and the node of it where it does. */
export const ENTRANCE_OSM_WAY = 169039656;
export const D0: XZ = [420.77, 305.45];
/** Where the estate begins (the coordinates change here): the edge of its grounds. */
export const T: XZ = [420.2795, 317.0666];
/** Into the estate (unit): south-east along its main street; and along the mouth, from the street to T. */
const HEADING_DEG = 157;
export const dE: XZ = [Math.sin((HEADING_DEG * Math.PI) / 180), -Math.cos((HEADING_DEG * Math.PI) / 180)];
export const LW = Math.hypot(T[0] - D0[0], T[1] - D0[1]);
export const dK: XZ = [(T[0] - D0[0]) / LW, (T[1] - D0[1]) / LW];
/**
 * Lengths: the mouth (D0 → T) and the estate's side (T → the estate street at s = −36). The mouth is long enough that the
 * corridor's walls, which start at T, stand clear of the street's footway.
 */
export const LE = 110;
/** Height of the estate (its street sits at y = 0 in its own coordinates): the ground there is levelled to it (estatePad.ts). */
export const LINK_Y = -7.5;

/** The stub length Wuse II keeps past T. */
export const STUB = 28;

// ---------------------------------------------------------------------------------------------
// Abuja Estate placement: estate world (x, z) ↔ Abuja frame. The estate street runs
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
/** Depth of the corridor's retaining walls below the verge (the ground beside it is levelled, but falls away from it). */
export const RETAINING_DEPTH = 6;
/** Half-width to the outer face of the boundary walls. */
export const HALF_WIDTH = PROFILE.road + PROFILE.kerb + PROFILE.sidewalk + PROFILE.verge + PROFILE.wall;

/** Straight pieces of the corridor: start, direction, along-range, and which world draws them. */
export interface LinkSegment { a0: XZ; d: XZ; from: number; to: number; side: 'wuse' | 'estate'; stub?: boolean }
export const SEGMENTS: LinkSegment[] = [{ a0: T, d: dE, from: 0, to: LE + 4, side: 'estate' }];
/** Each side's pieces: the estate's whole road, or for Wuse II the stub past T. */
export function worldSegments(world: 'wuse' | 'estate'): LinkSegment[] {
  return world === 'wuse' ? [{ a0: T, d: dE, from: 0, to: STUB, side: 'estate', stub: true }] : SEGMENTS;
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
    const lo = s.from - 0.5, hi = s.to;
    if (l.a >= lo && l.a <= hi && Math.abs(l.v) <= HALF_WIDTH && (!best || Math.abs(l.v) < Math.abs(best.v))) best = { side: s.side, seg: i, a: l.a, v: l.v };
  });
  return best;
}
/**
 * Where a point lies on the stretch of the entrance road that Wuse II keeps in its own physics: the stub past T, inside
 * the walls. Null if outside.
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

/** Convex walkable areas (Abuja frame) of one world's pieces, with the corners at the turns filled. */
export function corridorPolygons(world: 'wuse' | 'estate'): XZ[][] {
  const inner = HALF_WIDTH - PROFILE.wall;
  const segs = worldSegments(world);
  const quad = (s: LinkSegment): XZ[] => {
    const n: XZ = [-s.d[1], s.d[0]];
    const p = (a: number, v: number): XZ => [s.a0[0] + s.d[0] * a + n[0] * v, s.a0[1] + s.d[1] * a + n[1] * v];
    return [p(s.from - 0.5, -inner), p(s.to + 0.5, -inner), p(s.to + 0.5, inner), p(s.from - 0.5, inner)];
  };
  return segs.map(quad);
}

const acrossGate = (X: number, Z: number) => (X - T[0]) * dE[0] + (Z - T[1]) * dE[1];
/** Past the gate (into the estate side) belongs to Abuja Estate. */
export function pastGate(X: number, Z: number): boolean {
  return acrossGate(X, Z) > 0;
}
/** Signed distance (m) past T: positive on the estate side, negative in the mouth, null off the road. */
export function gateCoord(X: number, Z: number): number | null {
  return onLink(X, Z) || onMouth(X, Z) ? acrossGate(X, Z) : null;
}
/** In front of T, between the street and the estate (as wide as the corridor). */
export function onMouth(X: number, Z: number): boolean {
  // up to the line through T, so no gap is left on the outside of the bend
  const l = local([X, Z], D0, dK);
  return l.a >= -4 && l.a <= LW + HALF_WIDTH && acrossGate(X, Z) <= 0 && Math.abs(l.v) <= HALF_WIDTH;
}
/** On the mouth's carriageway (cars). */
export function onMouthRoad(X: number, Z: number): boolean {
  return onMouth(X, Z) && Math.abs(local([X, Z], D0, dK).v) <= PROFILE.road + PROFILE.kerb;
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
  attachesTo: { osmWay: ENTRANCE_OSM_WAY, name: null, point: D0, note: 'a node of the OSM centreline of an unnamed residential street off Sani Abacha Way' },
  placement: 'The plot is real ground in Wuse II, east of Sani Abacha Way. The estate on it, its roads and its name are the game\'s own.',
  lengths: { wuseSide: LW, estateSide: LE, total: LINK_LENGTH },
};
