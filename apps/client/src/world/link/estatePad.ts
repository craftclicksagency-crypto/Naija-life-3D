/**
 * The ground Abuja Estate stands on (owner decision, 19 Dec 2026: the estate stands at a real place in Wuse II).
 *
 * The estate's streets are flat, and the real ground of its plot falls about 11 m from its entrance to its far end. So the
 * ground is levelled to the estate's height (LINK_Y) inside its walls, and runs back to the real terrain outside them over
 * BANK_M. Round its entrance the real street is eased to the same height over RAMP_M, so the junction is level and no gradient
 * is steeper than the street's own hills. Everywhere else each section keeps its own terrain.
 *
 * Pure: the sections' ground (tileData.ts), the route network and the tests read the same functions.
 */
import { D0, HALF_WIDTH, LE, LINK_Y, T, abujaToEstate, dE, estateToAbuja, type XZ } from './abujaLink.ts';
import { streetPoint, worldToStreet } from '../streetlife/layout.ts';
import { E_STUB_CORRIDOR, GROUNDS, N_STUB_CORRIDOR, inEstateGrounds } from '../streetlife/estateRoads.ts';

/** The bank from the estate's walls to the real ground, and the ramp of the real street to the entrance. */
export const BANK_M = 26, RAMP_M = 65, MOUTH_M = 17;
/** The ground lies this far under the estate's own surfaces inside its walls. */
export const PAD_DROP = 0.35;

const su = (s: number, u: number): XZ => { const p = streetPoint(s, u); return estateToAbuja(p.x, p.z); };
/** A street-frame rectangle's outline in the Abuja frame, following the street's bend. */
function outline(b: { s0: number; s1: number; u0: number; u1: number }, step = 8): XZ[] {
  const n = Math.max(1, Math.ceil((b.s1 - b.s0) / step)), m = Math.max(1, Math.ceil((b.u1 - b.u0) / step)), out: XZ[] = [];
  const S = (i: number) => b.s0 + ((b.s1 - b.s0) * i) / n, U = (i: number) => b.u0 + ((b.u1 - b.u0) * i) / m;
  for (let i = 0; i < n; i++) out.push(su(S(i), b.u0));
  for (let i = 0; i < m; i++) out.push(su(b.s1, U(i)));
  for (let i = n; i > 0; i--) out.push(su(S(i), b.u1));
  for (let i = m; i > 0; i--) out.push(su(b.s0, U(i)));
  return out;
}
const corridor = (a: number, v: number): XZ => [T[0] + dE[0] * a - dE[1] * v, T[1] + dE[1] * a + dE[0] * v];
/** The estate's ground plan (Abuja frame): its walled grounds, the entrance road up to them, and the two closed stubs. */
export const ESTATE_OUTLINE: XZ[][] = [
  outline({ s0: GROUNDS.sMin, s1: GROUNDS.sMax, u0: GROUNDS.uMin, u1: GROUNDS.uMax }),
  [corridor(0, -HALF_WIDTH), corridor(LE / 2, -HALF_WIDTH), corridor(LE / 2, HALF_WIDTH), corridor(0, HALF_WIDTH)],
  outline(N_STUB_CORRIDOR), outline(E_STUB_CORRIDOR),
];
const all = ESTATE_OUTLINE.flat();
export const ESTATE_BOX = { min: [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1]))] as XZ, max: [Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))] as XZ };
/** The middle of the estate (Abuja frame). */
export const ESTATE_CENTRE: XZ = [(ESTATE_BOX.min[0] + ESTATE_BOX.max[0]) / 2, (ESTATE_BOX.min[1] + ESTATE_BOX.max[1]) / 2];

function inside(poly: XZ[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > z !== poly[j][1] > z && x < ((poly[j][0] - poly[i][0]) * (z - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
  return c;
}
/** Metres from a point to the estate's walls: 0 inside. Infinity when further than `max` from its box. */
export function estateDistance(X: number, Z: number, max = BANK_M): number {
  if (X < ESTATE_BOX.min[0] - max || X > ESTATE_BOX.max[0] + max || Z < ESTATE_BOX.min[1] - max || Z > ESTATE_BOX.max[1] + max) return Infinity;
  let best = Infinity;
  for (const poly of ESTATE_OUTLINE) {
    if (inside(poly, X, Z)) return 0;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, az] = poly[j], dx = poly[i][0] - ax, dz = poly[i][1] - az, L2 = dx * dx + dz * dz;
      const t = L2 ? Math.max(0, Math.min(1, ((X - ax) * dx + (Z - az) * dz) / L2)) : 0;
      best = Math.min(best, (X - ax - dx * t) ** 2 + (Z - az - dz * t) ** 2);
    }
  }
  return Math.sqrt(best);
}
/** Inside the estate's walls (or on its entrance road), in the Abuja frame. */
export function inEstate(X: number, Z: number): boolean {
  if (estateDistance(X, Z, 0) === 0) return true;
  const [x, z] = abujaToEstate(X, Z), st = worldToStreet(x, z);
  return inEstateGrounds(st.s, st.u) && X >= ESTATE_BOX.min[0] && X <= ESTATE_BOX.max[0] && Z >= ESTATE_BOX.min[1] && Z <= ESTATE_BOX.max[1];
}

const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/** The real ground `base` at a point, levelled for the estate and its entrance. */
export function liftedGround(X: number, Z: number, base: number): number {
  const r = Math.hypot(X - D0[0], Z - D0[1]);
  const d = estateDistance(X, Z);
  if (d === Infinity && r > MOUTH_M + RAMP_M) return base;
  if (d === 0) return LINK_Y - PAD_DROP;
  const w = Math.max(d < BANK_M ? 1 - smooth(d / BANK_M) : 0, 1 - smooth((r - MOUTH_M) / RAMP_M));
  return w > 0 ? base + (LINK_Y - base) * w : base;
}
