/**
 * Wuse II Stage C.4-A.1: mesh building blocks of the bridge kit. Plain arrays, no Three.js, so they run in node tests
 * and in a worker. Every vertex carries a shade (a grey multiplier): soiling and contact shadow without a texture or
 * a light, at no draw-call cost.
 */
export type XZ = [number, number];
export type V3 = [number, number, number];
export type KitPart = 'asphalt' | 'concrete' | 'wall' | 'paving' | 'paint' | 'steel' | 'sign' | 'lamp' | 'glow' | 'foundation';
/** 'glow' (light pools) is drawn at night only and 'foundation' is buried: neither is part of the daytime frame. */
export const KIT_PARTS: KitPart[] = ['asphalt', 'concrete', 'wall', 'paving', 'paint', 'steel', 'sign', 'lamp', 'glow', 'foundation'];
export const DAY_PARTS: KitPart[] = ['asphalt', 'concrete', 'wall', 'paving', 'paint', 'steel', 'sign', 'lamp'];
export interface MeshData { pos: number[]; nor: number[]; uv: number[]; shade: number[]; idx: number[] }
export type KitMeshes = Record<KitPart, MeshData>;

export function emptyMeshes(): KitMeshes {
  return Object.fromEntries(KIT_PARTS.map((p) => [p, { pos: [], nor: [], uv: [], shade: [], idx: [] }])) as unknown as KitMeshes;
}
export const triangles = (m: KitMeshes, parts: KitPart[] = DAY_PARTS) => parts.reduce((n, p) => n + m[p].idx.length / 3, 0);

export interface Vert { p: V3; n: V3; uv: [number, number]; s?: number }
/** Four vertices in order around a quad; the winding is chosen so its front faces the vertices' normals. */
export function quadV(m: MeshData, v: [Vert, Vert, Vert, Vert]) {
  const [a, b, , d] = v, e = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], f = [d.p[0] - a.p[0], d.p[1] - a.p[1], d.p[2] - a.p[2]];
  const c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
  const base = m.pos.length / 3, front = c[0] * a.n[0] + c[1] * a.n[1] + c[2] * a.n[2] >= 0;
  for (const q of v) { m.pos.push(...q.p); m.nor.push(...q.n); m.uv.push(...q.uv); m.shade.push(q.s ?? 1); }
  if (front) m.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else m.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
}
/** A flat quad facing n, uv spanning [u, v] metres. */
export function quad(m: MeshData, a: V3, b: V3, c: V3, d: V3, n: V3, size: [number, number] = [1, 1], shade: [number, number, number, number] | number = 1) {
  const s = typeof shade === 'number' ? [shade, shade, shade, shade] : shade;
  quadV(m, [{ p: a, n, uv: [0, 0], s: s[0] }, { p: b, n, uv: [size[0], 0], s: s[1] }, { p: c, n, uv: [size[0], size[1]], s: s[2] }, { p: d, n, uv: [0, size[1]], s: s[3] }]);
}

/** A box: centre (x, z), horizontal axis u of length lu, the perpendicular of length lv, from y0 to y1; lu1: its length at the bottom. */
export function box(m: MeshData, x: number, z: number, u: XZ, lu: number, lv: number, y0: number, y1: number, o: { top?: boolean; bottom?: boolean; lu0?: number; shade?: [number, number] } = {}) {
  const v: XZ = [-u[1], u[0]], l0 = o.lu0 ?? lu, h = y1 - y0, [s0, s1] = o.shade ?? [1, 1];
  const P = (a: number, b: number, t: 0 | 1): V3 => { const l = (t ? lu : l0) / 2; return [x + u[0] * a * l + (v[0] * b * lv) / 2, t ? y1 : y0, z + u[1] * a * l + (v[1] * b * lv) / 2]; };
  if (o.top !== false) quad(m, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [0, 1, 0], [lu, lv], s1);
  if (o.bottom) quad(m, P(-1, -1, 0), P(1, -1, 0), P(1, 1, 0), P(-1, 1, 0), [0, -1, 0], [l0, lv], s0 * 0.8);
  for (const b of [-1, 1]) quad(m, P(-1, b, 0), P(1, b, 0), P(1, b, 1), P(-1, b, 1), [v[0] * b, 0, v[1] * b], [lu, h], [s0, s0, s1, s1]);
  const k = (lu - l0) / 2, L = Math.hypot(h, k) || 1; // a tapered end leans outwards
  for (const a of [-1, 1]) quad(m, P(a, -1, 0), P(a, 1, 0), P(a, 1, 1), P(a, -1, 1), [(u[0] * a * h) / L, -k / L, (u[1] * a * h) / L], [lv, L], [s0, s0, s1, s1]);
}
/** A column or pole: sides only, radius r0 at the foot and r1 at the top. */
export function column(m: MeshData, x: number, z: number, r0: number, r1: number, y0: number, y1: number, sides: number, shade: [number, number] = [1, 1]) {
  const base = m.pos.length / 3;
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (sides === 4 ? Math.PI / 4 : 0), c = Math.cos(a), s = Math.sin(a);
    for (const t of [0, 1]) { const r = t ? r1 : r0; m.pos.push(x + c * r, t ? y1 : y0, z + s * r); m.nor.push(c, 0, s); m.uv.push((i / sides) * Math.PI * 2 * r0, t ? y1 - y0 : 0); m.shade.push(shade[t]); }
  }
  for (let i = 0; i < sides; i++) { const a = base + i * 2; m.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
}
