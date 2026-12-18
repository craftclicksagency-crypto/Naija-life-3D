/** What lies and stands on a raised roadway: markings, expansion joints, drainage, rails, lamps and signs. */
import { at, outerY, sectionAt, surfaceY, tangent, type ContractSign, type ContractUnderLight, type InterchangeContract, type Sec } from './contract.ts';
import { box, column, quad, quadV, type KitMeshes, type MeshData, type V3, type Vert, type XZ } from './meshData.ts';

type Off = (q: Sec) => number;
const UP: V3 = [0, 1, 0];

/** A flat strip lying on the drawn surface between offsets o0 and o1, from s0 to s1, lift metres above it. */
export function onSurface(m: MeshData, sec: Sec[], s0: number, s1: number, o0: Off, o1: Off, lift: number, shade = 1, uv: 'metres' | 'unit' = 'metres', height: (q: Sec, o: number) => number = surfaceY) {
  const a = Math.max(s0, sec[0].s), b = Math.min(s1, sec.at(-1)!.s); if (b - a < 0.02) return;
  const cuts = [a, ...sec.map((q) => q.s).filter((s) => s > a + 0.01 && s < b - 0.01), b].filter((s, i, l) => !i || s - l[i - 1] > 0.005);
  for (let i = 1; i < cuts.length; i++) {
    const p = sectionAt(sec, cuts[i - 1] + 1e-4), n = sectionAt(sec, cuts[i] - 1e-4);
    const v = (q: Sec, f: Off, side: number): Vert => { const o = f(q); return { p: at(q, o, height(q, o) + lift), n: UP, uv: uv === 'unit' ? [side, (q.s - s0) / (s1 - s0)] : [o, q.s], s: shade }; };
    quadV(m, [v(p, o0, 0), v(p, o1, 1), v(n, o1, 1), v(n, o0, 0)]);
  }
}
const PAINT = 0.012;

type Deck = InterchangeContract['decks'][number];
export function deckMarkings(M: KitMeshes, sec: Sec[], k: Deck, lod: 0 | 1 | 2) {
  if (lod === 2) return;
  const a = k.tieInM.start, b = k.tieInM.end, half = k.roadHalfM, P = M.paint;
  // edge lines: from the ground road's lines (0.3 m inside a 7 m surface) out to the deck's shoulders over 20 m
  const edge = (s: number) => 3.12 + Math.min(1, Math.max(0, Math.min(s - a, b - s) / 20)) * (half - 0.4 - 3.12);
  if (lod === 0) for (let s = a + 3; s < b - 3; s += 9) onSurface(P, sec, s, s + 3, () => -0.06, () => 0.06, PAINT); // lane line
  for (const side of [1, -1] as const) {
    // written for the right side; offsets are distances from the centre line towards `side`
    const E = (q: Sec) => (side > 0 ? q.b : -q.a), strip = (s0: number, s1: number, o0: Off, o1: Off) => onSurface(P, sec, s0, s1, (q) => (side > 0 ? o0(q) : -o1(q)), (q) => (side > 0 ? o1(q) : -o0(q)), PAINT);
    const noses = k.noses.filter((n) => (n.side ?? 1) === side), mouths = k.openings.filter((o) => (o.side ?? 1) === side);
    const breaks = [...mouths.map((o) => [o.from, o.to]), ...noses.map((n) => (n.dir > 0 ? [n.joinS + 6, n.s] : [n.s, n.joinS - 6]))].sort((x, y) => x[0] - y[0]);
    let from = a;
    for (const [p, q] of [...breaks, [b, b]]) { strip(from, p, (s) => edge(s.s), (s) => edge(s.s) + 0.15); from = Math.max(from, q); }
    for (const n of noses) {
      const lo = Math.min(n.s, n.joinS), hi = Math.max(n.s, n.joinS), w = n.outerM - n.innerM, inner: Off = (q) => E(q) - w;
      strip(n.dir > 0 ? n.joinS + 6 : n.s, n.dir > 0 ? n.s : n.joinS - 6, (q) => E(q) - 0.35, (q) => E(q) - 0.2); // the ramp's outer edge
      if (lod !== 0) continue;
      // where the ramp's own lane has cleared the through lanes: a hatched gore between two solid lines, up to the crossing
      const open = (s: number) => inner(sectionAt(sec, s)) > half + 0.1;
      for (let s = lo + 4; s < hi - 1; s += 2) if (!open(s)) strip(s, s + 1, () => half - 0.4, () => half - 0.25); // merge line
      const end = n.s - n.dir * 3.6; let start = end; while ((start - n.joinS) * n.dir > 1 && open(start)) start -= n.dir * 0.5;
      const g0 = Math.min(start, end), g1 = Math.max(start, end);
      strip(g0, g1, () => half - 0.4, () => half - 0.25); strip(g0, g1, (q) => inner(q) - 0.1, (q) => inner(q) + 0.05);
      for (let s = start; (end - s) * n.dir > 2; s += n.dir * 1.6) {
        const width = (x: number) => inner(sectionAt(sec, x)) - half, lean = n.dir * Math.min(1.4, width(s) * 0.7), v = (x: number, far: boolean): Vert => { const q = sectionAt(sec, x), o = (far ? inner(q) - 0.1 : half - 0.25) * side; return { p: at(q, o, surfaceY(q, o) + PAINT), n: UP, uv: [o, q.s] }; };
        quadV(P, [v(s, false), v(s + lean, true), v(s + lean + n.dir * 0.5, true), v(s + n.dir * 0.5, false)]);
      }
      if (side < 0) continue; // no walkway on the left
      // the walkway's crossing, just before the nose: over the ramp and the gore, to where the walkway goes on
      const z0 = n.dir > 0 ? n.s - 2.9 : n.s + 0.3;
      for (let o = half + 0.6; o < n.outerM - 0.4; o += 1) onSurface(P, sec, z0, z0 + 2.6, (q) => q.b - n.outerM + o, (q) => q.b - n.outerM + o + 0.5, PAINT);
    }
    if (lod === 0 && side > 0) for (const o of mouths) for (let s = o.from + 0.4; s < o.to - 0.6; s += 1) onSurface(P, sec, s, s + 0.5, (q) => q.b + 0.45, (q) => q.b + 2.15, PAINT, 1, 'metres', (q, x) => outerY(q, x, q.b + k.outerRightM - k.roadHalfM)); // and over a ramp's mouth
  }
}
/** Warning bars across the walkway at the foot of every dropped kerb. */
export function tactile(M: KitMeshes, sec: Sec[], k: Deck, D: Record<string, number>) {
  const w0 = D.barrierM + 0.12, w1 = D.barrierM + D.walkwayM - 0.12, out = D.barrierM + D.walkwayM + D.parapetM;
  for (const [p, q] of k.crossingsM ?? []) for (const [s, dir] of [[p, -1], [q, 1]]) {
    const z = sectionAt(sec, s + dir * 0.5); if (s <= k.tieInM.start || s >= k.tieInM.end || !z.walk || z.ro) continue; // the walkway ends here
    for (let i = 0; i < 4; i++) { const c = s + dir * (0.14 + i * 0.17); onSurface(M.paint, sec, c - 0.04, c + 0.04, (x) => x.b + w0, (x) => x.b + w1, 0.012, 0.86, 'metres', (x, o) => outerY(x, o, x.b + out) + (x.wk ?? D.walkwayKerbM)); }
  }
}
export function rampMarkings(M: KitMeshes, sec: Sec[], lod: 0 | 1 | 2) {
  if (lod === 2) return;
  const s0 = sec[0].s, s1 = sec.at(-1)!.s;
  for (const [l, side] of [['lo', -1], ['ro', 1]] as ['lo' | 'ro', 1 | -1][]) {
    const open = sec.filter((q) => q[l]).map((q) => q.s), runs = open.length ? [[s0, open[0]], [open.at(-1)!, s1]] : [[s0, s1]];
    for (const [p, q] of runs) onSurface(M.paint, sec, p, q, (x) => (side > 0 ? x.b - 0.35 : x.a + 0.2), (x) => (side > 0 ? x.b - 0.2 : x.a + 0.35), PAINT);
  }
}

/** Expansion joints (a dark seal between steel edges), grated inlets in the channel. */
export function deckDetails(M: KitMeshes, sec: Sec[], k: Deck, lod: 0 | 1 | 2) {
  if (lod === 2) return;
  for (const s of k.furniture.joints) {
    onSurface(M.steel, sec, s - 0.2, s + 0.2, (q) => q.a, (q) => q.b, 0.008, 0.18);
    if (lod === 0) for (const e of [-0.24, 0.18]) onSurface(M.steel, sec, s + e, s + e + 0.06, (q) => q.a, (q) => q.b, 0.014, 0.8);
  }
  if (lod === 0) for (const s of k.furniture.inlets) {
    const q = sectionAt(sec, s); if (q.ro || !q.walk) continue;
    onSurface(M.steel, sec, s - 0.35, s + 0.35, (x) => x.b - 0.3, (x) => x.b - 0.02, 0.01, 0.22);
    for (let b = -0.28; b < 0.3; b += 0.14) onSurface(M.steel, sec, s + b, s + b + 0.05, (x) => x.b - 0.3, (x) => x.b - 0.02, 0.016, 0.6);
  }
}

/**
 * A steel line along a roadway: a tube on the walkway's parapet, or (near the ground) a guardrail. `where` picks the
 * stretches, `off` and `y` its place in the section.
 */
export function rail(M: KitMeshes, sec: Sec[], lod: 0 | 1 | 2, where: (p: Sec, n: Sec) => boolean, off: Off, base: Off, r: { y0: number; y1: number; half: number; postFrom: number }) {
  if (lod === 2) return;
  for (let i = 1; i < sec.length; i++) {
    const p = sec[i - 1], n = sec[i], L = n.s - p.s; if (L < 0.005 || !where(p, n)) continue;
    const v = (q: Sec, d: number, y: number, nn: V3): Vert => ({ p: at(q, off(q) + d, base(q) + y), n: nn, uv: [q.s, y] });
    for (const sd of [-1, 1]) { const N = (q: Sec): V3 => [q.ux * sd, 0, q.uz * sd]; quadV(M.steel, [v(p, r.half * sd, r.y0, N(p)), v(p, r.half * sd, r.y1, N(p)), v(n, r.half * sd, r.y1, N(n)), v(n, r.half * sd, r.y0, N(n))]); }
    quadV(M.steel, [v(p, -r.half, r.y1, UP), v(p, r.half, r.y1, UP), v(n, r.half, r.y1, UP), v(n, -r.half, r.y1, UP)]);
    if (lod === 0) for (let s = Math.ceil(p.s / 4) * 4; s < n.s; s += 4) { const q = sectionAt(sec, s), c = at(q, off(q), 0); box(M.steel, c[0], c[2], tangent(q), 0.08, 0.1, base(q) + r.postFrom, base(q) + r.y0 + 0.02, { top: false, shade: [0.7, 0.9] }); }
  }
}

/** The light a lamp under the deck throws on the ground below it: a sheet over the terrain, drawn at night only. */
export function lightPool(M: KitMeshes, l: ContractUnderLight) {
  const v = (i: number, j: number): Vert => { const a = (i / (l.n - 1) - 0.5) * l.sizeM, b = (j / (l.n - 1) - 0.5) * l.sizeM; return { p: [l.x + l.ux * a + l.uz * b, l.ground[i * l.n + j] + 0.07, l.z + l.uz * a - l.ux * b], n: UP, uv: [i / (l.n - 1), j / (l.n - 1)] }; };
  for (let i = 1; i < l.n; i++) for (let j = 1; j < l.n; j++) quadV(M.glow, [v(i - 1, j - 1), v(i, j - 1), v(i, j), v(i - 1, j)]);
}

/** Lamps stand on the walkway's outer parapet and reach over the road. */
export function lamps(M: KitMeshes, sec: Sec[], k: Deck, lod: 0 | 1 | 2, D: Record<string, number>) {
  for (const s of k.furniture.lamps) {
    const q = sectionAt(sec, s), o = q.b + D.barrierM + D.walkwayM + D.parapetM / 2, f = at(q, o, q.yb + (q.kind === 0 && q.y - q.g < D.guardBelowM ? 0 : D.barrierHeightM)), top = q.yb + 8;
    const u: XZ = [q.ux, q.uz], reach = 3.1, sides = lod === 0 ? 8 : lod === 1 ? 5 : 3;
    column(M.steel, f[0], f[2], 0.1, 0.055, f[1] - 0.05, top, sides, [0.75, 0.9]);
    if (lod === 2) continue;
    const h = at(q, o - reach, top), m = at(q, o - reach / 2, 0);
    box(M.steel, m[0], m[2], u, reach, 0.07, top - 0.06, top + 0.02, { bottom: true });
    box(M.steel, h[0], h[2], u, 0.8, 0.3, top - 0.05, top + 0.07);
    const t = tangent(q), c = (x: number, y: number): V3 => [h[0] + u[0] * x + t[0] * y, top - 0.055, h[2] + u[1] * x + t[1] * y];
    quad(M.lamp, c(-0.34, -0.11), c(0.34, -0.11), c(0.34, 0.11), c(-0.34, 0.11), [0, -1, 0]);
    onSurface(M.glow, sec, s - 21, s + 21, (x) => x.a, () => o, 0.03, 1, 'unit');
  }
}

// ---------------------------------------------------------------- signs
export const SIGN_ATLAS = { cols: 2, rows: 4 };
/** the distinct sign faces of a contract, in atlas order */
export function signFaces(signs: ContractSign[]) {
  const key = (s: ContractSign) => `${s.kind}|${s.text.join('/')}|${s.arrow ?? ''}`, faces: ContractSign[] = [], slot = new Map<string, number>();
  for (const s of signs) if (!slot.has(key(s))) { slot.set(key(s), faces.length); faces.push(s); }
  if (faces.length > SIGN_ATLAS.cols * SIGN_ATLAS.rows) throw new Error(`${faces.length} sign faces do not fit the atlas`);
  return { faces, slotOf: (s: ContractSign) => slot.get(key(s))! };
}
export function signs(M: KitMeshes, list: ContractSign[], lod: 0 | 1 | 2) {
  const { slotOf } = signFaces(list), { cols, rows } = SIGN_ATLAS;
  for (const s of list) {
    if (lod === 2 && s.kind !== 'guide') continue;
    const n: V3 = [s.nx, 0, s.nz], r: XZ = [s.nz, -s.nx], P = (x: number, y: number, d = 0): V3 => [s.x + (r[0] * x * s.w) / 2 + s.nx * d, s.y + (y * s.h) / 2, s.z + (r[1] * x * s.w) / 2 + s.nz * d]; // r: the viewer's right
    const k = slotOf(s), c = k % cols, w = Math.floor(k / cols), U = (x: number) => (c + x) / cols, V = (y: number) => 1 - (w + 1 - y) / rows;
    quadV(M.sign, [{ p: P(-1, -1, 0.03), n, uv: [U(0), V(0)] }, { p: P(1, -1, 0.03), n, uv: [U(1), V(0)] }, { p: P(1, 1, 0.03), n, uv: [U(1), V(1)] }, { p: P(-1, 1, 0.03), n, uv: [U(0), V(1)] }]);
    if (lod === 2) continue;
    const back: V3 = [-s.nx, 0, -s.nz];
    quad(M.steel, P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), back, [1, 1], 0.7);
    if (s.mount === 'post') for (const x of s.w > 1.5 ? [-0.7, 0.7] : [0]) { const q = P(x, 0, -0.06); box(M.steel, q[0], q[2], r, 0.1, 0.1, (s.baseM ?? s.y) - 0.1, s.y + s.h / 2 - 0.05, { shade: [0.8, 0.9] }); }
  }
}
