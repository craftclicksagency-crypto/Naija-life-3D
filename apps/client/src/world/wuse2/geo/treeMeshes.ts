// Shared shrub and ground-cover geometry.
import * as THREE from 'three';
import { type ShrubPlaced } from './vegetation';

export type V3 = [number, number, number];
export type Col = [number, number, number];
export const lin = (hex: string): Col => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** Smooth-ish value noise from a position (shared vertices displace identically: no cracks). */
export const hash3 = (x: number, y: number, z: number, s: number) => {
  const h = Math.sin(Math.round(x * 97) * 12.9898 + Math.round(y * 97) * 78.233 + Math.round(z * 97) * 37.719 + s * 0.1307) * 43758.5453;
  return h - Math.floor(h);
};

/** Accumulates triangles with normals and colours. */
export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = [];
  add(g: THREE.BufferGeometry, colourOf: (p: THREE.Vector3, n: THREE.Vector3) => Col) {
    const ng = g.index ? g.toNonIndexed() : g;
    const P = ng.attributes.position, N = ng.attributes.normal, p = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
      const c = colourOf(p, n);
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(c[0], c[1], c[2]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  get triangles() { return this.pos.length / 9; }
}

/**
 * A foliage clump: displaced icosahedron, radial normals tilted up (soft, rounded light), colour
 * by height in the crown (yc = 0 bottom … 1 top) and facing: shaded underside, sunlit top.
 */
export function clump(B: Builder, xf: THREE.Matrix4, centre: V3, r: V3, detail: number, seed: number, leaf: Col, crownY: [number, number], bump = 0.16) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const P = g.attributes.position, nor = new Float32Array(P.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const k = 1 + (hash3(v.x, v.y, v.z, seed) - 0.5) * 2 * bump;
    const n = new THREE.Vector3(v.x / r[0], v.y / r[1] + 0.25, v.z / r[2]).normalize();
    nor.set([n.x, n.y, n.z], i * 3);
    P.setXYZ(i, centre[0] + v.x * r[0] * k, centre[1] + v.y * r[1] * k * (v.y < 0 ? 0.72 : 1), centre[2] + v.z * r[2] * k); // flatter underside
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const local = g.clone();
  g.applyMatrix4(xf);
  const LP = local.attributes.position;
  let i = 0;
  B.add(g, () => {
    const y = LP.getY(i), x = LP.getX(i), z = LP.getZ(i); i++;
    const yc = Math.max(0, Math.min(1, (y - crownY[0]) / (crownY[1] - crownY[0] || 1)));
    const outer = Math.min(1, Math.hypot(x - centre[0], y - centre[1], z - centre[2]) / Math.max(r[0], r[1], r[2]));
    const n = hash3(x * 2.3, y * 2.3, z * 2.3, seed + 1);
    const k = (0.7 + 0.42 * yc) * (0.84 + 0.16 * outer) * (0.88 + 0.24 * n);
    return [leaf[0] * k, leaf[1] * k, leaf[2] * k];
  });
}

export const tint = (hex: string, t: number): Col => { const c = lin(hex); const k = 0.9 + 0.2 * t; return [c[0] * k, c[1] * (0.95 + 0.1 * t), c[2] * k]; };

export function buildShrub(B: Builder, s: ShrubPlaced) {
  const xf = new THREE.Matrix4().makeRotationY(s.seed % 6).setPosition(s.x, s.y, s.z);
  if (s.kind === 'topiary') {
    // Precast planter, soil, clipped conical evergreen (as at commercial entrances).
    const g = new THREE.BoxGeometry(0.75, 0.45, 0.75); g.translate(0, 0.225, 0); g.applyMatrix4(xf);
    B.add(g, (_p, n) => { const k = 0.8 + 0.2 * Math.max(0, n.y); const c = lin('#b9b2a5'); return [c[0] * k, c[1] * k, c[2] * k]; });
    const cone = new THREE.ConeGeometry(s.radius, s.height, 9, 3); cone.translate(0, 0.45 + s.height / 2, 0);
    const P = cone.attributes.position;
    for (let i = 0; i < P.count; i++) { const k = 1 + (hash3(P.getX(i), P.getY(i), P.getZ(i), s.seed) - 0.5) * 0.18; P.setXYZ(i, P.getX(i) * k, P.getY(i), P.getZ(i) * k); }
    cone.computeVertexNormals(); cone.applyMatrix4(xf);
    const leaf = tint('#3f5a30', s.tint);
    B.add(cone, (p) => { const yc = (p.y - s.y - 0.45) / s.height; const k = 0.6 + 0.4 * yc; return [leaf[0] * k, leaf[1] * k, leaf[2] * k]; });
    return;
  }
  const leaf = tint(s.tint < 0.3 ? '#53693a' : s.tint < 0.7 ? '#4a6235' : '#5b6e3c', s.tint);
  clump(B, xf, [0, s.height * 0.45, 0], [s.radius, s.height * 0.55, s.radius], 1, s.seed, leaf, [0, s.height], 0.3);
  clump(B, xf, [s.radius * 0.5, s.height * 0.3, s.radius * 0.2], [s.radius * 0.6, s.height * 0.4, s.radius * 0.6], 0, s.seed + 1, leaf.map((x) => x * 0.92) as Col, [0, s.height], 0.25);
}

