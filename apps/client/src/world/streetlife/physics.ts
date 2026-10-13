import * as THREE from 'three';
import { physicsWorld } from '../../engine/physics/collision';
import { HEIGHTS, PLAYABLE, SECTION, leftKerbBounds, streetPoint } from './layout';
import type { StreetColliders } from './StreetContent';

/**
 * Registers the street's colliders and ground profile with the shared physics world.
 * The playable stretch (PLAYABLE.sMin..sMax) is straight to within a few centimetres,
 * so street-frame boxes convert to world AABBs and (x, z) maps back to (s, u) by
 * removing the small centre-line offset.
 */

const _p = new THREE.Vector3();

function toStreet(x: number, z: number): { s: number; u: number } {
  const s = -z;
  streetPoint(s, 0, 0, _p);
  return { s, u: x - _p.x };
}

/** Walking surface height across the measured cross-section. */
export function streetGroundHeight(x: number, z: number): number {
  const { s, u } = toStreet(x, z);
  if (u <= SECTION.sidewalkLeftOuter) return HEIGHTS.sidewalkLeft;
  const k = leftKerbBounds(s);
  if (u <= k.kerb) return HEIGHTS.sidewalkLeft;
  if (u <= k.channel) return HEIGHTS.stoneKerb - 0.02;
  if (u <= k.gutter) return HEIGHTS.channel; // slab channel, covers and grates are walkable
  if (u <= k.edge) return HEIGHTS.gutter;
  if (u <= SECTION.road[1]) return HEIGHTS.road;
  if (u <= SECTION.kerbRight[1]) return HEIGHTS.kerbRight;
  if (u <= SECTION.sidewalkRight[1]) return HEIGHTS.sidewalkRight;
  if (u <= SECTION.kerbApron[1]) return HEIGHTS.sidewalkRight;
  return HEIGHTS.apron;
}

export function registerStreetPhysics(colliders: StreetColliders) {
  physicsWorld.clear();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  // Clip every box to the (straight) playable stretch before converting to a world AABB;
  // a long collider spanning the curve would otherwise swell to cover the street.
  const sLo = PLAYABLE.sMin - 2;
  const sHi = PLAYABLE.sMax + 2;
  for (const box of colliders.boxes) {
    const s0 = Math.max(box.s0, sLo);
    const s1 = Math.min(box.s1, sHi);
    if (s1 <= s0) continue;
    streetPoint(s0, box.u0, 0, a);
    streetPoint(s1, box.u1, 0, b);
    const min = new THREE.Vector3(Math.min(a.x, b.x), 0, Math.min(a.z, b.z));
    const max = new THREE.Vector3(Math.max(a.x, b.x), 0, Math.max(a.z, b.z));
    const base = streetGroundHeight((min.x + max.x) / 2, (min.z + max.z) / 2);
    const centre: [number, number, number] = [(min.x + max.x) / 2, (base + box.h) / 2, (min.z + max.z) / 2];
    const size: [number, number, number] = [max.x - min.x, base + box.h, max.z - min.z];
    physicsWorld.addBox(`${box.label}_${box.s0.toFixed(1)}_${box.u0.toFixed(1)}`, centre, size, box.label);
  }
  for (const c of colliders.cylinders) {
    streetPoint(c.s, c.u, 0, a);
    physicsWorld.addCylinder(`${c.label}_${c.s}`, a.x, a.z, c.r, 0, c.h, c.label);
  }

  // Playable bounds (the street continues visually beyond them).
  streetPoint(PLAYABLE.sMin, 0, 0, a);
  streetPoint(PLAYABLE.sMax, 0, 0, b);
  physicsWorld.worldBounds = {
    minX: PLAYABLE.uMin,
    maxX: PLAYABLE.uMax,
    minZ: Math.min(a.z, b.z),
    maxZ: Math.max(a.z, b.z),
  };
  physicsWorld.groundSampler = streetGroundHeight;
}
