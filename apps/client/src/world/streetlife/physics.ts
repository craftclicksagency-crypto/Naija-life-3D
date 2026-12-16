import { physicsWorld } from '../../engine/physics/collision';
import { PLAYABLE, crossSectionGround, streetPoint, worldToStreet } from './layout';
import { ESTATE_ROAD_LIGHTS, ESTATE_ROAD_TREES, ESTATE_WALLS, estateRoadGround, estateRoadsOwn, walkableAreas } from './estateRoads';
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

/**
 * Ground height at a street-frame point: the estate roads' surfaces where they own the ground
 * (estateRoads.ts), else the main street's cross-section.
 */
export function groundAt(s: number, u: number): number {
  return estateRoadGround(s, u) ?? crossSectionGround(s, u);
}

/**
 * The estate roads (Phase 1 Stage B): their walls, lights and trees become colliders, and their grounds
 * join the walkable area as bounds extensions. The playable rectangle itself (PLAYABLE) is unchanged,
 * so the original street keeps exactly its old edges; the new areas join it only at the roundabout
 * (s 296), Clinic Road's mouth (J2) and the Estate Link (J1).
 */
function registerEstateRoads() {
  for (const w of ESTATE_WALLS) {
    const base = groundAt((w.s0 + w.s1) / 2, (w.u0 + w.u1) / 2);
    physicsWorld.addBox(`estate_wall_${w.s0.toFixed(1)}_${w.u0.toFixed(1)}`, [(w.u0 + w.u1) / 2, (base - 0.3 + base + w.h) / 2, -(w.s0 + w.s1) / 2], [w.u1 - w.u0, w.h + 0.3, w.s1 - w.s0], w.label);
  }
  for (const l of ESTATE_ROAD_LIGHTS) physicsWorld.addCylinder(`estate_light_${l.s.toFixed(1)}_${l.u.toFixed(1)}`, l.u, -l.s, 0.16, 0, 8, 'Solar streetlight');
  for (const t of ESTATE_ROAD_TREES) physicsWorld.addCylinder(`estate_tree_${t.s.toFixed(1)}_${t.u.toFixed(1)}`, t.u, -t.s, t.model === 'palm' ? 0.25 : 0.3, 0, 4, t.model === 'palm' ? 'Palm' : 'Street tree');
  // local frame: x = u, z = -s
  for (const a of walkableAreas()) physicsWorld.boundsExtensions.push([[a.u0, -a.s1], [a.u1, -a.s1], [a.u1, -a.s0], [a.u0, -a.s0]]);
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
  // the Estate Link road behind the street (fictional link to Wuse II); at J1 the estate roads own the ground
  registerLinkEstate((x, z) => worldToStreet(x, z, _st).s, (x, z) => { worldToStreet(x, z, _st); return estateRoadsOwn(_st.s, _st.u); });
  registerEstateRoads();

  // Interior ceilings for the camera (local frame x = u, z = -s).
  for (const r of colliders.rooms ?? []) {
    const base = groundAt((r.s0 + r.s1) / 2, (r.u0 + r.u1) / 2);
    physicsWorld.ceilings.push({ min: new THREE.Vector2(r.u0, -r.s1), max: new THREE.Vector2(r.u1, -r.s0), y: base + r.h });
  }
}
