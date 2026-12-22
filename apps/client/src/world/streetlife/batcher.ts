import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { streetPoint, streetYaw } from './layout';
import { atOnce, type Job } from '../../engine/timeSlice';

/**
 * Collects static geometry by material key and merges each group into a single
 * BufferGeometry, so the whole street renders in a few dozen draw calls (mobile).
 * All geometry carries position/normal/uv; groups that need per-vertex colour
 * (car paint) are marked `withColor`.
 */
export class GeometryBatcher {
  private groups = new Map<string, THREE.BufferGeometry[]>();
  private colorGroups = new Set<string>();

  add(key: string, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, color?: THREE.ColorRepresentation) {
    const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(matrix);
    g.deleteAttribute('uv1');
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    }
    if (color !== undefined) {
      const c = new THREE.Color(color);
      const n = g.getAttribute('position').count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
      g.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
      this.colorGroups.add(key);
    }
    let list = this.groups.get(key);
    if (!list) {
      list = [];
      this.groups.set(key, list);
    }
    list.push(g);
  }

  build(): Map<string, THREE.BufferGeometry> { return atOnce(this.buildJob()); }

  *buildJob(): Job<Map<string, THREE.BufferGeometry>> {
    const out = new Map<string, THREE.BufferGeometry>();
    for (const [key, list] of this.groups) {
      if (this.colorGroups.has(key)) {
        for (const g of list) {
          if (!g.getAttribute('color')) {
            const n = g.getAttribute('position').count;
            g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
          }
        }
      }
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) {
        merged.computeBoundingSphere();
        out.set(key, merged);
      }
      yield;
    }
    this.groups.clear();
    return out;
  }
}

/**
 * Box whose UVs are in metres on every face (u/v along the face's real extent), so
 * tiling materials keep real-world scale regardless of box size.
 */
export function meterBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z (4 vertices each).
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  return g;
}

/** Plane facing +Z with UVs mapped to a sub-rectangle of an atlas. */
export function atlasPlane(w: number, h: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  return g;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3(1, 1, 1);
const _eul = new THREE.Euler();

/**
 * Matrix for a local frame anchored in the street frame at (s, u, y): local -Z points
 * along the street (ahead), local +X to the street's right.
 */
export function streetMatrix(s: number, u: number, y: number, extraYaw = 0): THREE.Matrix4 {
  streetPoint(s, u, y, _pos);
  _quat.setFromEuler(_eul.set(0, streetYaw(s) + extraYaw, 0));
  return new THREE.Matrix4().compose(_pos, _quat, _scl);
}

/** Composes a local transform (position, euler, scale) after a parent matrix. */
export function localMatrix(
  parent: THREE.Matrix4,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.Matrix4 {
  const local = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  return parent.clone().multiply(local);
}
