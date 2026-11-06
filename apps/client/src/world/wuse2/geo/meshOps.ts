/**
 * Small mesh-building helpers shared by the near-detail geometry (buildingDetail.ts) and the design
 * families (designFamilies.ts). Pure functions, no three.js.
 */
import { addPolygon, cross3, dot3, norm3, type MeshArrays, type V3, type VertAttrs } from './buildingKit.ts';

/** Plain meshes drawn with ordinary materials (one draw call each per building). */
export interface SimpleMesh { position: number[]; normal: number[]; color: number[]; index: number[] }
export const emptySimple = (): SimpleMesh => ({ position: [], normal: [], color: [], index: [] });

export const addV = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mulV = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];

export function quadS(m: SimpleMesh, pts: V3[], n: V3, col: V3) {
  const base = m.position.length / 3;
  for (const p of pts) { m.position.push(...p); m.normal.push(...n); m.color.push(...col); }
  for (let k = 1; k < pts.length - 1; k++) {
    const p0 = pts[0], p1 = pts[k], p2 = pts[k + 1];
    const s = dot3(cross3([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]]), n);
    if (Math.abs(s) < 1e-12) continue;
    if (s > 0) m.index.push(base, base + k, base + k + 1); else m.index.push(base, base + k + 1, base + k);
  }
}
/** The six faces of a box from corner o along edge vectors ex, ey, ez, with outward normals. */
export function boxFaces(o: V3, ex: V3, ey: V3, ez: V3): { q: V3[]; n: V3 }[] {
  const c = (i: number, j: number, k: number) => addV(addV(addV(o, mulV(ex, i)), mulV(ey, j)), mulV(ez, k));
  const ctr = c(0.5, 0.5, 0.5);
  return [
    [c(0, 0, 0), c(0, 1, 0), c(0, 1, 1), c(0, 0, 1)], [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)],
    [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)], [c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1)],
    [c(0, 0, 0), c(1, 0, 0), c(1, 1, 0), c(0, 1, 0)], [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)],
  ].map((q) => {
    const fc = mulV(addV(addV(q[0], q[1]), addV(q[2], q[3])), 0.25);
    return { q, n: norm3([fc[0] - ctr[0], fc[1] - ctr[1], fc[2] - ctr[2]]) };
  });
}
/** Faces that can never be seen (buried in a reveal, against the wall or another member). */
export type Hidden = { back?: boolean; ends?: 'x' | 'y' };
export function boxS(m: SimpleMesh, o: V3, ex: V3, ey: V3, ez: V3, col: V3, hide: boolean | Hidden = false) {
  const h: Hidden = hide === true ? { back: true } : hide || {};
  const ux = norm3(ex), uy = norm3(ey), uz = norm3(ez);
  for (const { q, n } of boxFaces(o, ex, ey, ez)) {
    if (h.back && dot3(n, uz) > 0.9) continue;
    if (h.ends === 'x' && Math.abs(dot3(n, ux)) > 0.9) continue;
    if (h.ends === 'y' && Math.abs(dot3(n, uy)) > 0.9) continue;
    quadS(m, q, n, col);
  }
}
/** Override the texture coordinates with a projection onto two face axes (metres). */
export const proj = (attrs: (p: V3) => VertAttrs, ax: V3, ay: V3) => (p: V3): VertAttrs => ({ ...attrs(p), uv2: [dot3(p, ax), dot3(p, ay)] });
/** Box into a kit-material mesh (sills, steps, columns, bands), texture projected per face. */
export function boxK(m: MeshArrays, o: V3, ex: V3, ey: V3, ez: V3, attrs: (p: V3) => VertAttrs, hideBack = false) {
  const uz = norm3(ez);
  for (const { q, n } of boxFaces(o, ex, ey, ez)) {
    if (hideBack && dot3(n, uz) > 0.9) continue;
    const horizontal = Math.abs(n[1]) > 0.9;
    const t: V3 = horizontal ? norm3(ex) : norm3(cross3([0, 1, 0], n));
    const bit: V3 = horizontal ? norm3(ez) : [0, 1, 0];
    addPolygon(m, q, n, t, bit, proj(attrs, t, bit));
  }
}
