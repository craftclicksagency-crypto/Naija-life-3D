/**
 * Tree, shrub and palm geometry for GEO-3C.2 vegetation (dev viewer only): opaque low-poly crowns
 * with baked vertex-colour shading, built per tree from its own seed. Plain three.js (no React), so
 * the viewer components and the district worker share it. Moved unchanged from GeoVegetation.tsx.
 */
import * as THREE from 'three';
import { SPECIES, type ShrubPlaced, type TreePlaced } from './vegetation';

export type V3 = [number, number, number];
export type Col = [number, number, number];
export const lin = (hex: string): Col => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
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

const UP = new THREE.Vector3(0, 1, 0);
/** Tapered limb from a to b (open cylinder), in tree-local coordinates. */
export function limb(B: Builder, xf: THREE.Matrix4, a: V3, b: V3, r0: number, r1: number, seg: number, c: Col, rough = 0) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate((va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
  g.applyMatrix4(xf);
  B.add(g, (p) => { const k = 1 - rough * hash3(p.x, p.y * 3, p.z, 7); return [c[0] * k, c[1] * k, c[2] * k]; });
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

/**
 * A foliage pad for broad canopies (neem, flamboyant): an icosahedron (80 triangles) shaped by
 * smooth lobes of its direction (an irregular, non-spherical outline, not per-vertex jitter),
 * flattened underneath, optionally drooping at the rim, stretched and rotated about y. Colour: the
 * pad's own tone, darker underside and interior, lighter sunlit top; `fine` adds a finer ragged
 * edge and speckle (the feathery flamboyant leaves).
 */
export function pad(B: Builder, xf: THREE.Matrix4, centre: V3, r: V3, yaw: number, seed: number, leaf: Col, crownY: [number, number], o: { lobe: number; under: number; droop: number; fine: boolean; tone: number }) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const P = g.attributes.position, nor = new Float32Array(P.count * 3), v = new THREE.Vector3();
  const s1 = (seed % 97) * 0.37, s2 = (seed % 89) * 0.53, s3 = (seed % 83) * 0.71;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const local: V3[] = [];
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    let lobe = 0.55 * Math.sin(2.6 * v.x + s1) * Math.sin(2.6 * v.z + s2) + 0.35 * Math.sin(3.7 * (v.x + v.y) + s3) * Math.cos(3.1 * v.z - s1);
    if (o.fine) lobe += 0.3 * Math.sin(7.3 * v.x + s2) * Math.sin(6.1 * v.z + s3);
    const k = 1 + lobe * o.lobe;
    const lx = v.x * r[0] * k, lz = v.z * r[2] * k;
    let ly = v.y * r[1] * (v.y < 0 ? o.under : 1) * (0.85 + 0.15 * k);
    ly -= o.droop * (v.x * v.x + v.z * v.z) * r[1];
    const px = lx * cy - lz * sy, pz = lx * sy + lz * cy;
    local.push([centre[0] + px, centre[1] + ly, centre[2] + pz]);
    P.setXYZ(i, centre[0] + px, centre[1] + ly, centre[2] + pz);
    const nx = v.x / r[0], nz = v.z / r[2];
    const n = new THREE.Vector3(nx * cy - nz * sy, v.y / r[1] + 0.3, nx * sy + nz * cy).normalize();
    nor.set([n.x, n.y, n.z], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.applyMatrix4(xf);
  const rm = Math.max(r[0], r[2]);
  let i = 0;
  B.add(g, () => {
    const [x, y, z] = local[i++];
    const yc = Math.max(0, Math.min(1, (y - crownY[0]) / (crownY[1] - crownY[0] || 1)));
    const up = Math.max(-1, Math.min(1, (y - centre[1]) / (r[1] || 1)));
    const outer = Math.min(1, Math.hypot(x - centre[0], z - centre[2]) / rm);
    const n = hash3(x * (o.fine ? 4.1 : 2.3), y * 2.3, z * (o.fine ? 4.1 : 2.3), seed + 1);
    const k = o.tone * (0.66 + 0.36 * yc) * (0.78 + 0.22 * (up * 0.5 + 0.5)) * (0.88 + 0.12 * outer) * (0.88 + (o.fine ? 0.3 : 0.2) * n);
    return [leaf[0] * k * (0.96 + 0.08 * n), leaf[1] * k, leaf[2] * k];
  });
}

export const tint = (hex: string, t: number): Col => { const c = lin(hex); const k = 0.9 + 0.2 * t; return [c[0] * k, c[1] * (0.95 + 0.1 * t), c[2] * k]; };

/** Full-detail tree from its own seed. Local frame: base at 0, y up. */
export function buildTree(B: Builder, t: TreePlaced) {
  const r = rngOf(t.seed);
  const sp = SPECIES[t.species];
  const leafHex = sp.leaf[Math.floor(t.tint * sp.leaf.length) % sp.leaf.length];
  const leaf = tint(leafHex, r()), bark = lin(sp.trunk);
  const H = t.height, C = t.crown, ts = t.trunkScale, d = t.density;
  const xf = new THREE.Matrix4().makeRotationY(t.yaw).setPosition(t.x, t.y, t.z);
  const rb = (0.035 * H + 0.06) * ts; // trunk radius at the base
  if (t.species === 'neem' || t.species === 'flamboyant') {
    // Branch-led canopy: trunk → 3–6 primary limbs at irregular bearings → 2–3 secondaries each;
    // foliage pads sit on the branch ends (outer, lower layer) and part-way along (inner layer),
    // plus a few crown-top pads, so the outline follows the branches and leaves gaps between
    // branch groups instead of a dome of balls. Same pad count (≈ 20–24) as before.
    const umbrella = t.species === 'flamboyant';
    const split = (umbrella ? 0.28 : 0.3) * H;
    const lean: V3 = [(r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25];
    const fork: V3 = [lean[0], split, lean[2]];
    limb(B, xf, [0, -0.1, 0], fork, rb * 1.25, rb * 0.85, 7, bark, 0.25);
    const crownLo = umbrella ? 0.68 * H : 0.42 * H, crownHi = H;
    const n = umbrella ? 4 + Math.floor(r() * 3) : 3 + Math.floor(r() * 3);
    const leafAt = (k: number): Col => { const tone = 0.9 + 0.18 * hash3(k, t.seed % 1000, 3, t.seed); return [leaf[0] * (0.94 + 0.12 * hash3(k, 1, 2, t.seed)), leaf[1], leaf[2] * (0.92 + 0.1 * tone)]; };
    const po = umbrella ? { lobe: 0.34, under: 0.35, droop: 0.3, fine: true } : { lobe: 0.26, under: 0.62, droop: 0.06, fine: false };
    let pk = 0;
    const put = (c: V3, rx: number, ry: number) => {
      pk++;
      pad(B, xf, c, [rx, ry, rx * (0.7 + 0.4 * r())], r() * Math.PI, t.seed + pk * 17, leafAt(pk), [crownLo, crownHi], { ...po, tone: 0.92 + 0.16 * r() });
    };
    let base = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      base += (Math.PI * 2) / n * (0.6 + 0.8 * r()); // irregular bearings
      const a = base, out = (umbrella ? 0.55 : 0.42) * C * (0.75 + r() * 0.5);
      const p1: V3 = [fork[0] + Math.cos(a) * out, (umbrella ? 0.66 : 0.52) * H + (r() - 0.5) * 0.08 * H, fork[2] + Math.sin(a) * out];
      limb(B, xf, [fork[0], split - 0.25, fork[2]], p1, rb * 0.72, rb * 0.45, 5, bark, 0.2);
      const subs = 2 + (r() < (umbrella ? 0.6 : 0.45) ? 1 : 0);
      for (let j = 0; j < subs; j++) {
        const b = a + (j - (subs - 1) / 2) * (umbrella ? 0.55 : 0.7) + (r() - 0.5) * 0.4;
        // Pad size first; the branch end is limited so the foliage (lobes included, ≈ 1.35 × rx)
        // stays inside the planned crown radius C, which the wall clearance is computed from.
        const rx = C * (umbrella ? 0.32 : 0.34) * (0.8 + r() * 0.35);
        const reach = Math.min((umbrella ? 0.82 : 0.68) * C * (0.8 + r() * 0.35), C - 1.35 * rx - 0.15);
        const high = umbrella ? (0.8 + r() * 0.06) * H : (0.6 + r() * 0.22) * H; // neem tips in several layers
        const tip: V3 = [Math.cos(b) * reach, high, Math.sin(b) * reach];
        limb(B, xf, p1, tip, rb * 0.42, rb * 0.16, 4, bark, 0.2);
        put([tip[0], tip[1] + (umbrella ? 0.05 : 0.15) * rx, tip[2]], rx, rx * (umbrella ? 0.27 : 0.66));
        if (r() < (umbrella ? 0.45 : 0.6) + 0.4 * d) { // inner pad part-way along the branch
          const f = 0.45 + r() * 0.2;
          const m: V3 = [p1[0] + (tip[0] - p1[0]) * f, p1[1] + (tip[1] - p1[1]) * f + (umbrella ? 0.25 : 0.5), p1[2] + (tip[2] - p1[2]) * f];
          put(m, rx * (umbrella ? 0.85 : 0.9), rx * (umbrella ? 0.25 : 0.64));
        }
      }
    }
    // Crown top: a few pads over the centre (neem higher and rounder; flamboyant a flat upper layer).
    const tops = 3 + Math.floor(r() * 2);
    for (let k = 0; k < tops; k++) {
      const a = r() * Math.PI * 2, rx = C * 0.32 * (0.8 + r() * 0.3), rr = Math.min(C * (0.1 + r() * 0.3), C - 1.35 * rx - 0.15);
      put([Math.cos(a) * rr, (umbrella ? 0.9 : 0.84) * H + (r() - 0.5) * 0.06 * H, Math.sin(a) * rr], rx, rx * (umbrella ? 0.25 : 0.62));
    }
  } else if (t.species === 'almond') {
    // Terminalia catappa: straight leader, whorls of horizontal branches, flat tiers with gaps.
    limb(B, xf, [0, -0.1, 0], [0, 0.92 * H, 0], rb * 1.15, rb * 0.35, 7, bark, 0.25);
    const tiers = 3 + (d > 0.88 ? 1 : 0);
    for (let k = 0; k < tiers; k++) {
      const f = k / (tiers - 1), y = (0.42 + 0.45 * f) * H, reach = C * (1 - 0.55 * f) * (0.9 + r() * 0.2);
      const arms = 4 + Math.floor(r() * 2), rot = r() * Math.PI;
      for (let j = 0; j < arms; j++) {
        const a = rot + (j / arms) * Math.PI * 2 + (r() - 0.5) * 0.5;
        const tip: V3 = [Math.cos(a) * reach * 0.82, y + 0.25 + r() * 0.2, Math.sin(a) * reach * 0.82];
        limb(B, xf, [0, y - 0.1, 0], tip, rb * 0.42 * (1 - 0.4 * f), rb * 0.16, 4, bark, 0.2);
        const cr = reach * 0.42 * (0.85 + r() * 0.3);
        clump(B, xf, [tip[0] * 0.92, tip[1] + 0.1, tip[2] * 0.92], [cr, cr * 0.32, cr], 1, t.seed + k * 31 + j, leaf, [0.4 * H, H]);
        if (d > 0.8 || j % 2 === 0) clump(B, xf, [tip[0] * 0.5, tip[1] + 0.05, tip[2] * 0.5], [cr * 0.8, cr * 0.28, cr * 0.8], 1, t.seed + k * 31 + j + 7, leaf.map((x) => x * 0.9) as Col, [0.4 * H, H]);
      }
    }
    clump(B, xf, [0, 0.95 * H, 0], [C * 0.3, 0.08 * H, C * 0.3], 1, t.seed + 99, leaf, [0.4 * H, H]);
  } else if (t.species === 'frangipani') {
    // Plumeria: short grey trunk, candelabra forks, sparse leaf rosettes at blunt tips, a few white flowers.
    const split = 0.38 * H;
    limb(B, xf, [0, -0.1, 0], [0, split, 0], rb * 1.1, rb * 0.9, 6, bark, 0.15);
    const n = 3 + Math.floor(r() * 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.7, o = C * 0.45;
      const m: V3 = [Math.cos(a) * o, split + 0.32 * H * (0.8 + r() * 0.3), Math.sin(a) * o];
      limb(B, xf, [0, split - 0.1, 0], m, rb * 0.9, rb * 0.75, 5, bark, 0.15);
      for (let j = 0; j < 2; j++) {
        const b = a + (j ? 0.5 : -0.5), o2 = C * (0.75 + r() * 0.2);
        const tip: V3 = [Math.cos(b) * o2, H * (0.88 + r() * 0.1), Math.sin(b) * o2];
        limb(B, xf, m, tip, rb * 0.7, rb * 0.55, 5, bark, 0.15);
        const cr = 0.38 + 0.2 * d;
        clump(B, xf, [tip[0], tip[1] + 0.12, tip[2]], [cr, cr * 0.55, cr], 1, t.seed + k * 7 + j, leaf, [0.6 * H, H + 0.3]);
        if (r() < 0.45) clump(B, xf, [tip[0] + 0.1, tip[1] + 0.32, tip[2]], [0.13, 0.08, 0.13], 0, t.seed + k * 7 + j + 3, lin('#ece6d6'), [0, 1], 0.1);
      }
    }
  } else {
    // Palm: slightly leaning ringed trunk, smooth green-grey crownshaft, drooping opaque fronds
    // (folded leaflet ribbons, both sides): no alpha cards.
    const lean: V3 = [(r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5];
    const top = H - 1.6, segs = 6;
    let prev: V3 = [0, -0.1, 0];
    for (let k = 1; k <= segs; k++) {
      const f = k / segs, y = top * f;
      const p: V3 = [lean[0] * f * f, y, lean[2] * f * f];
      const r0 = rb * (k === 1 ? 1.35 : 1.0) * (1 - 0.12 * f), r1 = rb * (1 - 0.12 * f) * (k === 1 ? 1.05 : 0.97);
      limb(B, xf, prev, p, r0, r1, 7, bark.map((x, i) => x * (k % 2 ? 1 : 0.92) + (i === 1 ? 0 : 0)) as Col, 0.1);
      prev = p;
    }
    limb(B, xf, prev, [prev[0], top + 1.2, prev[2]], rb * 0.95, rb * 0.8, 7, lin('#6f7d5a'));
    const crown: V3 = [prev[0], top + 1.25, prev[2]];
    const fronds = 11 + Math.floor(d * 5);
    const g = new THREE.BufferGeometry(), pos: number[] = [];
    for (let k = 0; k < fronds; k++) {
      const a = k * 2.399963 + r() * 0.3, up = 1.0 - (k / fronds) * 1.2 + (r() - 0.5) * 0.3; // first fronds rise, later ones droop
      const L = C * (0.95 + r() * 0.25), dir: V3 = [Math.cos(a), 0, Math.sin(a)], side: V3 = [-Math.sin(a), 0, Math.cos(a)];
      let p0: V3 = crown, ang = up;
      for (let s = 1; s <= 6; s++) {
        const step = L / 6;
        ang -= 0.13 + 0.045 * s; // gravity bends the rachis
        const p1: V3 = [p0[0] + dir[0] * Math.cos(ang) * step, p0[1] + Math.sin(ang) * step, p0[2] + dir[2] * Math.cos(ang) * step];
        const w0 = 0.42 * Math.sin(Math.PI * ((s - 1) / 6) * 0.9 + 0.15), w1 = 0.42 * Math.sin(Math.PI * (s / 6) * 0.9 + 0.15), fold = -0.12;
        for (const sg of [1, -1]) {
          const e0: V3 = [p0[0] + side[0] * w0 * sg, p0[1] + fold * w0, p0[2] + side[2] * w0 * sg];
          const e1: V3 = [p1[0] + side[0] * w1 * sg, p1[1] + fold * w1, p1[2] + side[2] * w1 * sg];
          pos.push(...p0, ...e0, ...e1, ...p0, ...e1, ...p1);
          pos.push(...p0, ...e1, ...e0, ...p0, ...p1, ...e1); // back face
        }
        p0 = p1;
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.applyMatrix4(xf);
    const frond = leaf;
    let i = 0;
    B.add(g, (_p, n) => { const k = (0.62 + 0.38 * Math.max(0, n.y)) * (0.9 + 0.2 * hash3(i, i >> 3, 0, t.seed)); i++; return [frond[0] * k, frond[1] * k, frond[2] * k]; });
  }
}

/** Far version (~10 % of the triangles): trunk and one or two lumpy crown masses in the species' shape. */
export function buildFarTree(B: Builder, t: TreePlaced) {
  const sp = SPECIES[t.species], H = t.height, C = t.crown;
  const leaf = tint(sp.leaf[Math.floor(t.tint * sp.leaf.length) % sp.leaf.length], 0.5), bark = lin(sp.trunk);
  const xf = new THREE.Matrix4().makeRotationY(t.yaw).setPosition(t.x, t.y, t.z);
  const rb = (0.035 * H + 0.06) * t.trunkScale;
  if (t.species === 'palm') {
    limb(B, xf, [0, -0.1, 0], [0, H - 0.4, 0], rb, rb * 0.85, 4, bark);
    clump(B, xf, [0, H - 0.6, 0], [C * 0.85, 0.45, C * 0.85], 0, t.seed, leaf, [H - 1.2, H], 0.35);
    return;
  }
  const crownLo = t.species === 'flamboyant' ? 0.72 * H : t.species === 'almond' ? 0.4 * H : 0.5 * H;
  limb(B, xf, [0, -0.1, 0], [0, crownLo + 0.3, 0], rb * 1.1, rb * 0.7, 4, bark);
  const cy = (crownLo + H) / 2, ry = (H - crownLo) / 2;
  clump(B, xf, [0, cy, 0], [C * 0.92, ry * (t.species === 'almond' ? 0.85 : 1), C * 0.92], 1, t.seed, leaf, [crownLo, H], 0.3);
}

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

