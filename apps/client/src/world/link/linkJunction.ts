import { D0, HALF_WIDTH, LINK_Y, LW, PROFILE, T, dE, dK, type XZ } from './abujaLink.ts';

/**
 * Wuse II Stage B (16 Dec 2026): the Estate Link crosses Ahmadu Bello Way at grade.
 *
 * The fictional link (ARTISTIC; abujaLink.ts) runs from the OSM end of Dokolo Close to the gate at T. On the way
 * it crosses both carriageways of the real Ahmadu Bello Way (OSM ways 582886064 and 582886063, one-way, in tile
 * wuse2-s1). Until now the link's walls cut the real road off at the corridor (two dead ends). Here the corridor
 * opens where the road crosses, as one at-grade crossroads:
 *  - the tile (tools/geo/build-roads.mjs) draws Ahmadu Bello Way's surfaces through the opening, except on the
 *    link's own carriageway (|v| ≤ road), where LinkRoad's asphalt is the junction box;
 *  - LinkRoad and linkPhysics draw no kerb, sidewalk, verge or wall inside the opening;
 *  - the ground there is the tile's, lifted to the link's level (the real ground is 0.8 to 1.7 m lower),
 *    with a gentle ramp along Ahmadu Bello Way (RAMP_M) and a short embankment elsewhere (SHOULDER_M);
 *  - the road network joins the link and both carriageways at shared nodes (abujaNetwork.ts).
 * Nothing about the real road is moved: its OSM centrelines, widths and profile are the tile's own.
 */

/** The two OSM centreline segments that cross the link (tile wuse2-s1 tile.json; © OpenStreetMap contributors, ODbL). */
export const ABW_CROSSINGS = [
  { osmId: 582886064, name: 'Ahmadu Bello Way', a: [-1763.23, -902.45] as XZ, b: [-1850.99, -959.43] as XZ },
  { osmId: 582886063, name: 'Ahmadu Bello Way', a: [-1955.45, -1008.54] as XZ, b: [-1740.45, -867.2] as XZ },
] as const;
/**
 * Half the width each carriageway's surfaces take in the tile: 7 m carriageway (2 lanes × 3.5, estimate), kerb
 * ensemble 1.09 m and 2.5 m sidewalk (build-roads.mjs PROFILE and SIDEWALK.major). The opening adds a margin.
 */
export const ABW_SURFACE_HALF = 3.5 + 1.09 + 2.5;
export const OPEN_MARGIN = 0.4;
/** Ramp length along Ahmadu Bello Way from the corridor edge, and the embankment width elsewhere. */
export const RAMP_M = 55, SHOULDER_M = 10;

const nK: XZ = [-dK[1], dK[0]];
/** Link-local coordinates on the Wuse II piece: a along dK from D0, v across (nK, as LinkRoad's v). */
export const linkLocal = (X: number, Z: number) => { const dx = X - D0[0], dz = Z - D0[1]; return { a: dx * dK[0] + dz * dK[1], v: dx * nK[0] + dz * nK[1] }; };
export const fromLocal = (a: number, v: number): XZ => [D0[0] + dK[0] * a + nK[0] * v, D0[1] + dK[1] * a + nK[1] * v];

/** Each crossing in link-local terms: along-distance at the centreline, slope da/dv of the road line, |sin| of the angle. */
export const CROSSINGS = ABW_CROSSINGS.map((c) => {
  const A = linkLocal(...c.a), B = linkLocal(...c.b);
  const f = A.v / (A.v - B.v), at = A.a + (B.a - A.a) * f;
  const L = Math.hypot(B.a - A.a, B.v - A.v), ra = (B.a - A.a) / L, rv = (B.v - A.v) / L;
  const dir: XZ = [(c.b[0] - c.a[0]) / Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]), (c.b[1] - c.a[1]) / Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1])];
  return { ...c, at, point: fromLocal(at, 0), slope: ra / rv, sin: Math.abs(rv), dir };
});
const SLOPE = (CROSSINGS[0].slope + CROSSINGS[1].slope) / 2;
const SIN = (CROSSINGS[0].sin + CROSSINGS[1].sin) / 2;
const C_LO = Math.min(CROSSINGS[0].at, CROSSINGS[1].at), C_HI = Math.max(CROSSINGS[0].at, CROSSINGS[1].at);
const H_ALONG = (ABW_SURFACE_HALF + OPEN_MARGIN) / SIN;
/** The inner side of the bend at T (−1 or +1 in v): there the estate piece's wall begins before T. */
const INNER = dK[0] * dE[1] - dK[1] * dE[0] > 0 ? 1 : -1;
const TAN_HALF_BEND = Math.tan(Math.acos(Math.max(-1, Math.min(1, dK[0] * dE[0] + dK[1] * dE[1]))) / 2);

/**
 * The opening at lateral offset v: the along-range [a0, a1] where Ahmadu Bello Way (both carriageways, their
 * sidewalks and the median between them) crosses the line at v; null if none. It stays on the Wuse II piece:
 * on the bend's inner side it stops where the estate piece's wall begins.
 */
export function openingAt(v: number): [number, number] | null {
  const a0 = C_LO + SLOPE * v - H_ALONG;
  let a1 = C_HI + SLOPE * v + H_ALONG;
  const cap = LW - (Math.sign(v) === INNER ? Math.abs(v) * TAN_HALF_BEND : 0) - 0.3;
  a1 = Math.min(a1, cap);
  return a1 > a0 ? [a0, a1] : null;
}
/**
 * The opening on a drawn piece of the link (LinkRoad / linkPhysics pieces: start a0, direction d, offset v to the
 * left of d as nK is to dK), in that piece's own along-distance: the Wuse II piece (from D0 along dK), or the estate
 * world's view stub of it (from T back along −dK). Null on other pieces or where the road does not cross.
 */
export function openingOnSegment(s: { a0: XZ; d: XZ }, v: number): [number, number] | null {
  const same = (p: XZ, q: XZ) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
  if (same(s.d, dK) && same(s.a0, D0)) return openingAt(v);
  if (same(s.d, [-dK[0], -dK[1]]) && same(s.a0, T)) { const o = openingAt(-v); return o ? [LW - o[1], LW - o[0]] : null; }
  return null;
}
/** The whole along-range the junction touches (any v across the corridor). */
export const JUNCTION_RANGE: [number, number] = (() => {
  const a = openingAt(-HALF_WIDTH)!, b = openingAt(HALF_WIDTH)!;
  return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
})();

/** Is this Abuja-frame point inside the opening (within the corridor's width, plus `pad` metres)? */
export function inJunction(X: number, Z: number, pad = 0): boolean {
  const { a, v } = linkLocal(X, Z);
  if (Math.abs(v) > HALF_WIDTH + pad || a < JUNCTION_RANGE[0] - pad || a > LW) return false;
  const o = openingAt(Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, v)));
  return !!o && a >= o[0] - pad && a <= o[1] + pad;
}
/** In the opening but off the link's own carriageway: Ahmadu Bello Way's surfaces (the tile's ground). */
export function onJunctionAbw(X: number, Z: number): boolean {
  return inJunction(X, Z) && Math.abs(linkLocal(X, Z).v) > PROFILE.road;
}

/** The opening as a polygon (Abuja frame), for the road pipeline: across the corridor plus `pad` beyond its walls. */
export function junctionPolygon(pad = 0.5): XZ[] {
  const out: XZ[] = [], vs: number[] = [];
  for (let i = 0; i <= 12; i++) vs.push(-HALF_WIDTH - pad + ((2 * (HALF_WIDTH + pad)) * i) / 12);
  for (const v of vs) { const o = openingAt(Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, v)))!; out.push(fromLocal(o[0], v)); }
  for (const v of [...vs].reverse()) { const o = openingAt(Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, v)))!; out.push(fromLocal(o[1], v)); }
  return out;
}

const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/**
 * How far the tile's ground is lifted to the link's level here (0 … 1). 1 in the opening and on Ahmadu Bello Way
 * across the corridor; along the road it falls off over RAMP_M from the corridor's edge, elsewhere over SHOULDER_M.
 */
export function junctionWeight(X: number, Z: number): number {
  const { a, v } = linkLocal(X, Z);
  // the opening itself and a short shoulder around it
  let w = 0;
  if (a > JUNCTION_RANGE[0] - SHOULDER_M - 2 && a < LW + 2) {
    const o = openingAt(Math.max(-HALF_WIDTH, Math.min(HALF_WIDTH, v)));
    if (o) {
      const da = Math.max(o[0] - a, a - o[1], 0), dv = Math.max(Math.abs(v) - HALF_WIDTH, 0);
      w = 1 - smooth(Math.hypot(da * SIN, dv) / SHOULDER_M);
    }
  }
  // along Ahmadu Bello Way (both carriageways and the median): ramp down away from the corridor
  const c0 = CROSSINGS[0], c1 = CROSSINGS[1];
  const mid: XZ = [(c0.point[0] + c1.point[0]) / 2, (c0.point[1] + c1.point[1]) / 2];
  const dir = c1.dir;
  const n: XZ = [-dir[1], dir[0]];
  const dx = X - mid[0], dz = Z - mid[1];
  const t = Math.abs(dx * dir[0] + dz * dir[1]), lat = Math.abs(dx * n[0] + dz * n[1]);
  const half = Math.abs((c1.point[0] - c0.point[0]) * n[0] + (c1.point[1] - c0.point[1]) * n[1]) / 2 + ABW_SURFACE_HALF + 2;
  const edge = HALF_WIDTH / SIN; // corridor edge, measured along the road
  const wa = (1 - smooth((t - edge) / RAMP_M)) * (1 - smooth((lat - half) / SHOULDER_M));
  return Math.max(w, wa);
}
/** The tile's ground with the junction lift applied. */
export function liftedGround(X: number, Z: number, base: number): number {
  if (Math.abs(X - T[0]) > 160 || Math.abs(Z - T[1]) > 160) return base;
  const w = junctionWeight(X, Z);
  return w > 0 ? base + (LINK_Y - base) * w : base;
}
/** Development metadata (docs and tests). */
export const JUNCTION_METADATA = {
  evidence: 'Ahmadu Bello Way: OSM (verified centrelines, estimated widths). The junction design: ARTISTIC (the link is fictional).',
  crossings: CROSSINGS.map((c) => ({ osmId: c.osmId, along: +c.at.toFixed(2), angleDeg: +((Math.asin(c.sin) * 180) / Math.PI).toFixed(1) })),
  range: JUNCTION_RANGE.map((x) => +x.toFixed(2)),
};
