/**
 * Road surfaces laid on the ground. The map's triangles can be tens of metres long: over a rise they cut under the ground, which then
 * showed as bare earth across the road (19 Dec 2026, by the city gate). An edge that leaves the ground by more than OFF_M is cut in
 * half, again and again. Whether an edge is cut depends on that edge alone, so two triangles that share it, also in two layers, still
 * meet. Pure (tests/geo/drape.test.ts).
 */
type Ground = (x: number, z: number) => number;
export interface Flat { pos: ArrayLike<number>; idx: ArrayLike<number> }
/** DEEP: a triangle is divided this many times at most (beside an edge that only just lies on the ground, ever thinner ones would follow). */
const OFF_M = 0.03, SHORT_M = 1.5, DEEP = 8;

export function drape({ pos, idx }: Flat, ground: Ground): { pos: number[]; idx: number[]; y: number[] } {
  const P: number[] = Array.from(pos), y: number[] = [], out: number[] = [], mids = new Map<number, number>(), BIG = 2 ** 26;
  for (let i = 0; i < P.length; i += 2) y.push(ground(P[i], P[i + 1]));
  /** The point that halves edge a-b, or -1 when it lies on the ground. */
  const mid = (a: number, b: number): number => {
    const lo = a < b ? a : b, hi = a < b ? b : a, key = lo * BIG + hi, known = mids.get(key);
    if (known !== undefined) return known;
    const x0 = P[lo * 2], z0 = P[lo * 2 + 1], dx = P[hi * 2] - x0, dz = P[hi * 2 + 1] - z0, dy = y[hi] - y[lo];
    let m = -1;
    if (dx * dx + dz * dz > SHORT_M * SHORT_M && [0.5, 0.25, 0.75].some((f) => Math.abs(ground(x0 + dx * f, z0 + dz * f) - y[lo] - dy * f) > OFF_M)) {
      m = y.length; P.push(x0 + dx / 2, z0 + dz / 2); y.push(ground(x0 + dx / 2, z0 + dz / 2));
    }
    mids.set(key, m);
    return m;
  };
  const lay = (a: number, b: number, c: number, deep: number): void => {
    const last = deep === DEEP, ab = last ? -1 : mid(a, b), bc = last ? -1 : mid(b, c), ca = last ? -1 : mid(c, a), d = deep + 1;
    // (the turn of the triangle is kept)
    if (ab < 0 && bc < 0 && ca < 0) out.push(a, b, c);
    else if (ab >= 0 && bc >= 0 && ca >= 0) { lay(a, ab, ca, d); lay(ab, b, bc, d); lay(ca, bc, c, d); lay(ab, bc, ca, d); }
    else if (ab >= 0 && bc >= 0) { lay(ab, b, bc, d); lay(a, ab, bc, d); lay(a, bc, c, d); }
    else if (ab >= 0 && ca >= 0) { lay(a, ab, ca, d); lay(ab, b, c, d); lay(ab, c, ca, d); }
    else if (bc >= 0 && ca >= 0) { lay(bc, c, ca, d); lay(a, b, bc, d); lay(a, bc, ca, d); }
    else if (ab >= 0) { lay(a, ab, c, d); lay(ab, b, c, d); }
    else if (bc >= 0) { lay(a, b, bc, d); lay(a, bc, c, d); }
    else { lay(a, b, ca, d); lay(b, c, ca, d); }
  };
  for (let t = 0; t < idx.length; t += 3) lay(idx[t], idx[t + 1], idx[t + 2], 0);
  return { pos: P, idx: out, y };
}
