import * as THREE from 'three';
import { GeometryBatcher } from './batcher';
import { seededRandom, streetPoint } from './layout';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();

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
