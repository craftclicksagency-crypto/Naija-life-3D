import * as THREE from 'three';
import { GeometryBatcher } from './batcher';
import { seededRandom, streetPoint } from './layout';

/**
 * Procedural vegetation built from geometry (no billboards of the photo):
 * tapered limb cylinders that fork, and leaf clusters made of crossed alpha cards
 * whose normals point out of the crown for soft canopy shading. Everything is
 * emitted into the batcher, so all trees of a kind share one draw call.
 */

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

function limb(b: GeometryBatcher, key: string, p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, radial = 7) {
  const dir = _v.subVectors(p1, p0);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, true);
  _q.setFromUnitVectors(UP, dir.normalize());
  const m = new THREE.Matrix4().compose(p0.clone().lerp(p1, 0.5), _q, new THREE.Vector3(1, 1, 1));
  b.add(key, g, m);
}

/**
 * A crossed leaf card (two or three quads) centred at `c`, size `size`, using one
 * cell of a 2×2 atlas. Normals point away from `crown` for rounded shading.
 */
function leafCard(b: GeometryBatcher, key: string, c: THREE.Vector3, size: number, rand: () => number, crown: THREE.Vector3, planes = 2, squash = 1) {
  const cell = Math.floor(rand() * 4);
  const u0 = (cell % 2) * 0.5;
  const v0 = Math.floor(cell / 2) * 0.5;
  const yaw = rand() * Math.PI;
  const tilt = (rand() - 0.5) * 0.6;
  for (let p = 0; p < planes; p++) {
    const g = new THREE.PlaneGeometry(size, size * squash);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5);
    const m = new THREE.Matrix4().compose(
      c,
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p === 2 ? -Math.PI / 2 : tilt, yaw + (p * Math.PI) / 2, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    g.applyMatrix4(m);
    // Outward normals: blend of (vertex - crown centre) and up.
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      _v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(crown).normalize().multiplyScalar(0.8).addScaledVector(UP, 0.35).normalize();
      nor.setXYZ(i, _v.x, _v.y, _v.z);
    }
    b.add(key, g, new THREE.Matrix4());
  }
}

export interface TreeOptions {
  seed: number;
  height: number;
  /** Lean direction/strength for the trunk (world XZ). */
  lean?: [number, number];
  density: number; // 0..1 quality multiplier for leaf clusters
}

/**
 * Street shade tree (reference left side): slender pale trunk that forks high into
 * 2–3 limbs, irregular open crown made of separate clumps (gaps show sky).
 */
export function buildShadeTree(b: GeometryBatcher, base: THREE.Vector3, opt: TreeOptions) {
  const r = seededRandom(opt.seed);
  const H = opt.height;
  const forkY = H * (0.36 + r() * 0.1);
  const lean = opt.lean ?? [(r() - 0.5) * 0.6, (r() - 0.5) * 0.6];
  const trunkTop = base.clone().add(new THREE.Vector3(lean[0], forkY, lean[1]));
  const mid = base.clone().lerp(trunkTop, 0.5).add(new THREE.Vector3((r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25));
  const trunkR = 0.075 + H * 0.0055;
  limb(b, 'bark', base.clone().setY(base.y - 0.1), mid, trunkR * 1.25, trunkR);
  limb(b, 'bark', mid, trunkTop, trunkR, trunkR * 0.8);

  const crown = base.clone().add(new THREE.Vector3(lean[0] * 1.5, H * 0.72, lean[1] * 1.5));
  const tips: THREE.Vector3[] = [];
  const limbs = 2 + Math.floor(r() * 2);
  for (let i = 0; i < limbs; i++) {
    const ang = (i / limbs) * Math.PI * 2 + r() * 0.8;
    const spread = 2.0 + r() * 1.8;
    const p1 = trunkTop.clone().add(new THREE.Vector3(Math.cos(ang) * spread * 0.6, H * 0.22, Math.sin(ang) * spread * 0.6));
    // Limbs bend: two segments through a displaced midpoint (no straight sticks).
    const bendMid = trunkTop.clone().lerp(p1, 0.5).add(new THREE.Vector3((r() - 0.5) * 0.5, (r() - 0.3) * 0.4, (r() - 0.5) * 0.5));
    limb(b, 'bark', trunkTop, bendMid, trunkR * 0.75, trunkR * 0.6);
    limb(b, 'bark', bendMid, p1, trunkR * 0.6, trunkR * 0.45);
    // Each limb forks again
    for (let k = 0; k < 2; k++) {
      const a2 = ang + (k ? 0.5 : -0.5) + (r() - 0.5) * 0.4;
      const p2 = p1.clone().add(new THREE.Vector3(Math.cos(a2) * spread * 0.7, H * (0.14 + r() * 0.12), Math.sin(a2) * spread * 0.7));
      limb(b, 'bark', p1, p2, trunkR * 0.42, trunkR * 0.2, 5);
      tips.push(p2);
      tips.push(p1.clone().lerp(p2, 0.45));
    }
  }
  // Clumps of leaves around each tip and part-way along the upper limbs; the crown
  // is a loose union of clumps (gaps show sky) rather than one solid mass.
  for (const tip of tips) {
    const clumps = Math.max(3, Math.round((14 + r() * 6) * opt.density));
    for (let c = 0; c < clumps; c++) {
      const off = new THREE.Vector3((r() - 0.5) * 4.0, (r() - 0.4) * 2.6, (r() - 0.5) * 4.0);
      leafCard(b, 'leavesShade', tip.clone().add(off), 2.0 + r() * 1.4, r, crown);
    }
  }
}

/**
 * Acacia-like umbrella tree (reference right side by the parking): low split into
 * several spreading limbs and a broad, flat-topped crown.
 */
export function buildUmbrellaTree(b: GeometryBatcher, base: THREE.Vector3, opt: TreeOptions) {
  const r = seededRandom(opt.seed);
  const H = opt.height;
  const splitY = H * 0.32;
  const top = base.clone().add(new THREE.Vector3(0.1, splitY, 0));
  limb(b, 'bark', base.clone().setY(base.y - 0.1), top, 0.24, 0.2);
  const crownY = base.y + H * 0.82;
  const crown = new THREE.Vector3(base.x, crownY - 0.6, base.z);
  const limbs = 4 + Math.floor(r() * 2);
  const radius = H * 0.7;
  for (let i = 0; i < limbs; i++) {
    const ang = (i / limbs) * Math.PI * 2 + r() * 0.5;
    const p1 = new THREE.Vector3(base.x + Math.cos(ang) * radius * 0.45, crownY - 1.2, base.z + Math.sin(ang) * radius * 0.45);
    limb(b, 'bark', top, p1, 0.16, 0.09, 6);
    const p2 = new THREE.Vector3(base.x + Math.cos(ang) * radius * 0.85, crownY - 0.4, base.z + Math.sin(ang) * radius * 0.85);
    limb(b, 'bark', p1, p2, 0.09, 0.04, 5);
  }
  // Flat layered crown: clumps scattered in a wide disc, thin vertically.
  const clumps = Math.round(70 * opt.density);
  for (let c = 0; c < clumps; c++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * radius;
    const y = crownY + (r() - 0.6) * 1.1 - (d / radius) * 0.6;
    leafCard(b, 'leavesAcacia', new THREE.Vector3(base.x + Math.cos(a) * d, y, base.z + Math.sin(a) * d), 1.7 + r() * 1.0, r, crown, 3, 0.55);
  }
}

/** Palm: gently curved trunk and drooping pinnate fronds. */
export function buildPalm(b: GeometryBatcher, base: THREE.Vector3, opt: TreeOptions & { fronds?: number; trunkKey?: string }) {
  const r = seededRandom(opt.seed);
  const H = opt.height;
  const segs = 5;
  let prev = base.clone();
  const bend = new THREE.Vector3((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = base.clone().add(new THREE.Vector3(bend.x * t * t, H * t, bend.z * t * t));
    limb(b, opt.trunkKey ?? 'palmTrunk', prev, p, 0.16 - t * 0.04, 0.16 - t * 0.05, 7);
    prev = p;
  }
  const crown = prev.clone();
  const fronds = opt.fronds ?? 14;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + r() * 0.3;
    const len = H * (0.42 + r() * 0.15);
    const lift = 0.5 - r() * 1.0; // some fronds rise, most droop
    buildFrond(b, crown, ang, len, lift, crown);
  }
}

/** Frond: a bent ribbon (4 segments) carrying the frond texture. */
function buildFrond(b: GeometryBatcher, start: THREE.Vector3, ang: number, len: number, lift: number, crown: THREE.Vector3) {
  const segs = 4;
  const width = len * 0.24;
  const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const positions: number[] = [];
  const uvs: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const centre = start.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(0, len * (lift * t - 0.55 * t * t), 0));
    for (const sgn of [-1, 1]) {
      const p = centre.clone().addScaledVector(side, (sgn * width) / 2).add(new THREE.Vector3(0, -Math.abs(sgn) * width * 0.15 * t, 0));
      positions.push(p.x, p.y, p.z);
      uvs.push(t, sgn < 0 ? 0 : 1);
      _v.copy(p).sub(crown).normalize().addScaledVector(UP, 0.6).normalize();
      normals.push(_v.x, _v.y, _v.z);
    }
  }
  for (let i = 0; i < segs; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  b.add('frond', g, new THREE.Matrix4());
}

/** Low leafy shrub mass (planters, tree pits, beds). */
export function buildShrub(b: GeometryBatcher, centre: THREE.Vector3, radius: number, height: number, seed: number, density: number, key = 'leavesShrub') {
  const r = seededRandom(seed);
  const n = Math.max(3, Math.round(radius * radius * 10 * density));
  const crown = centre.clone().setY(centre.y - height * 0.3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * radius;
    const p = new THREE.Vector3(centre.x + Math.cos(a) * d, centre.y + height * (0.3 + r() * 0.55), centre.z + Math.sin(a) * d);
    leafCard(b, key, p, 0.5 + r() * 0.45 * Math.max(1, height), r, crown);
  }
}

/** Conical clipped evergreen in a square planter (one stands on the reference's right sidewalk). */
export function buildTopiary(b: GeometryBatcher, base: THREE.Vector3, height: number, seed: number, density: number) {
  const r = seededRandom(seed);
  const crown = base.clone().setY(base.y + height * 0.35);
  const layers = 9;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const y = base.y + 0.35 + t * height;
    const rad = (1 - t) * height * 0.32 + 0.12;
    const count = Math.max(3, Math.round((5 + rad * 14) * density));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + r();
      const p = new THREE.Vector3(base.x + Math.cos(a) * rad * 0.8, y + (r() - 0.5) * 0.3, base.z + Math.sin(a) * rad * 0.8);
      leafCard(b, 'leavesTopiary', p, 0.6 + rad * 0.5, r, crown);
    }
  }
}

/** Street-frame helper. */
export function at(s: number, u: number, y: number): THREE.Vector3 {
  return streetPoint(s, u, y, new THREE.Vector3());
}
