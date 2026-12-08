import { physicsWorld } from '../../engine/physics/collision';
import { HEIGHTS, PLAYABLE, SECTION, leftKerbBounds, streetPoint, worldToStreet } from './layout';
import { registerLinkEstate } from '../link/linkPhysics';
import type { StreetColliders } from './StreetContent';
import * as THREE from 'three';

/**
 * Registers the street's colliders and ground profile with the shared physics world.
 *
 * Collision runs in the street frame (local x = u, local z = -s), so boxes stay
 * aligned with buildings, kerbs and fences along the whole curved street, and the
 * playable area covers everything that is built (PLAYABLE), not just the straight
 * stretch in front of the reference camera.
 */

const _st = { s: 0, u: 0 };
const _p = new THREE.Vector3();

/** Walking surface height across the measured cross-section (world coordinates in). */
export function streetGroundHeight(x: number, z: number): number {
  const { s, u } = worldToStreet(x, z, _st);
  return groundAt(s, u);
}

export function groundAt(s: number, u: number): number {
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

/** Latest registered street layout (street frame), shared with the minimap. */
export let streetLayout: StreetColliders | null = null;
const layoutListeners = new Set<() => void>();
export function subscribeStreetLayout(l: () => void) {
  layoutListeners.add(l);
  return () => {
    layoutListeners.delete(l);
  };
}

export function registerStreetPhysics(colliders: StreetColliders) {
  physicsWorld.claim('abuja-estate');
  streetLayout = colliders;
  layoutListeners.forEach((l) => l());

  physicsWorld.frame = {
    toLocal: (x, z, out) => {
      worldToStreet(x, z, _st);
      out.x = _st.u;
      out.z = -_st.s;
    },
    toWorld: (lx, lz, out) => {
      streetPoint(-lz, lx, 0, _p);
      out.x = _p.x;
      out.z = _p.z;
    },
  };

  const sLo = PLAYABLE.sMin - 2;
  const sHi = PLAYABLE.sMax + 2;
  for (const box of colliders.boxes) {
    const s0 = Math.max(box.s0, sLo);
    const s1 = Math.min(box.s1, sHi);
    if (s1 <= s0) continue;
    const base = groundAt((s0 + s1) / 2, (box.u0 + box.u1) / 2);
    // Local frame: x = u, z = -s
    physicsWorld.addBox(
      `${box.label}_${box.s0.toFixed(1)}_${box.u0.toFixed(1)}`,
      [(box.u0 + box.u1) / 2, (base + box.h) / 2, -(s0 + s1) / 2],
      [box.u1 - box.u0, base + box.h, s1 - s0],
      box.label
    );
  }
  for (const c of colliders.cylinders) {
    if (c.s < sLo || c.s > sHi) continue;
    physicsWorld.addCylinder(`${c.label}_${c.s.toFixed(1)}_${c.u.toFixed(1)}`, c.u, -c.s, c.r, 0, c.h, c.label);
  }

  // Safe bounds (local): everything that is built and walkable, nothing beyond.
  physicsWorld.worldBounds = {
    minX: PLAYABLE.uMin,
    maxX: PLAYABLE.uMax,
    minZ: -PLAYABLE.sMax,
    maxZ: -PLAYABLE.sMin,
  };
  physicsWorld.groundSampler = streetGroundHeight;
  // the Estate Link road behind the street (fictional link to Wuse II)
  registerLinkEstate((x, z) => worldToStreet(x, z, _st).s);

  // Interior ceilings for the camera (local frame x = u, z = -s).
  for (const r of colliders.rooms ?? []) {
    const base = groundAt((r.s0 + r.s1) / 2, (r.u0 + r.u1) / 2);
    physicsWorld.ceilings.push({ min: new THREE.Vector2(r.u0, -r.s1), max: new THREE.Vector2(r.u1, -r.s0), y: base + r.h });
  }
}
