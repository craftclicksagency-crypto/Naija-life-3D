import * as THREE from 'three';
import { useSyncExternalStore } from 'react';
import { physicsWorld } from '../engine/physics/collision';
import { inputManager } from '../engine/input/InputManager';
import { VEHICLE_TYPES, type VehicleTypeId } from '../world/vehicles/vehicleRegistry';
import { placementById, vehicleTransform, type VehiclePlacement } from '../world/vehicles/vehiclePlacements';

/**
 * Vehicle entry and exit (no driving yet).
 *
 * Reusable per vehicle *type*: seats, access points (where the player stands to get in)
 * and ordered exit candidates, all in the model's local frame (metres; nose = +Z,
 * left side = +X, tyres on y = 0). Entry is enabled per vehicle *instance* (stable
 * placement id), so only configured cars advertise "Enter car".
 *
 * Visual limitation (documented): the character has no sitting animation and the
 * models have no separate doors, so the character is hidden while inside and no door
 * animation is shown.
 */

export interface VehicleSeatConfig {
  id: 'driver' | 'front_passenger';
  /** Seat position (local). The hidden player is parked here while seated. */
  local: [number, number, number];
}
export interface VehicleAccessPoint {
  id: string;
  /** Where the player stands to get in (local x, z) and how close they must be. */
  local: [number, number];
  reach: number;
  seat: VehicleSeatConfig['id'];
}
export interface VehicleExitCandidate {
  id: string;
  label: string;
  /** Standing spot (local x, z), tried in order. */
  local: [number, number];
}
export interface VehicleInteractionConfig {
  seats: VehicleSeatConfig[];
  access: VehicleAccessPoint[];
  exits: VehicleExitCandidate[];
  /** Exterior camera while seated: target height above the car's base and distance. */
  camera: { height: number; distance: number };
}

/** Only types listed here can be entered. */
export const VEHICLE_INTERACTION: Partial<Record<VehicleTypeId, VehicleInteractionConfig>> = {
  // Left-hand drive (checked in ?vehiclePreview: instrument cluster on the +X side).
  mercedes_w201: (() => {
    const { width, length } = VEHICLE_TYPES.mercedes_w201.size;
    const side = width / 2 + 0.55;
    const end = length / 2 + 0.6;
    return {
      seats: [
        { id: 'driver', local: [0.37, 0.45, -0.15] },
        { id: 'front_passenger', local: [-0.37, 0.45, -0.15] },
      ],
      access: [{ id: 'driver_door', local: [width / 2 + 0.45, 0.15], reach: 1.1, seat: 'driver' }],
      exits: [
        { id: 'driver_door', label: "driver's side", local: [side, 0.15] },
        { id: 'driver_rear', label: "driver's side (rear)", local: [side, -0.95] },
        { id: 'passenger_door', label: 'passenger side', local: [-side, 0.15] },
        { id: 'passenger_rear', label: 'passenger side (rear)', local: [-side, -0.95] },
        { id: 'behind', label: 'behind the car', local: [0, -end] },
        { id: 'front', label: 'in front of the car', local: [0, end] },
      ],
      camera: { height: 1.0, distance: 6.5 },
    };
  })(),
};

/** Vehicle instances that can be entered (stable placement ids). The first Mercedes W201 by the restaurant aisle. */
export const ENTERABLE_VEHICLES = ['p11'];

const PLAYER_RADIUS = 0.35;
const PLAYER_HEIGHT = 1.8;
/** Ignore further enter/exit requests for this long after one succeeds. */
const TRANSITION_LOCK_MS = 600;

export interface VehicleOccupancy {
  instanceId: string;
  type: VehicleTypeId;
  seat: VehicleSeatConfig['id'];
  /** Seat position in the world (the hidden player's position while seated). */
  seatWorld: { x: number; y: number; z: number };
  /** Point the exterior camera looks at, and the car's heading (world yaw). */
  cameraTarget: { x: number; y: number; z: number };
  cameraDistance: number;
  heading: number;
  enteredAt: number;
}

interface State {
  occupied: VehicleOccupancy | null;
  /** Set on exit: where LocalPlayer must place the character (consumed once). */
  pendingPlacement: { x: number; y: number; z: number; yaw: number } | null;
  lockedUntil: number;
}

let state: State = { occupied: null, pendingPlacement: null, lockedUntil: 0 };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

export type VehicleActionResult = { ok: true; message: string } | { ok: false; reason: 'busy' | 'too_far' | 'not_enterable' | 'occupied' | 'not_inside' | 'no_safe_exit'; message: string };

/** Local (x, y, z) → world, for a placed vehicle. */
function toWorld(p: VehiclePlacement, local: [number, number, number]) {
  return new THREE.Vector3(...local).applyMatrix4(vehicleTransform(p).matrix);
}

export function accessPointsWorld(instanceId: string) {
  const p = placementById(instanceId);
  const cfg = p && VEHICLE_INTERACTION[p.type];
  if (!p || !cfg) return [];
  return cfg.access.map((a) => ({ ...a, world: toWorld(p, [a.local[0], 0, a.local[1]]) }));
}

export const vehicleOccupancy = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  isEnterable: (instanceId: string) => {
    const p = placementById(instanceId);
    return !!p && ENTERABLE_VEHICLES.includes(instanceId) && !!VEHICLE_INTERACTION[p.type];
  },

  /** Enter at the driver's door: validates the instance, reach, occupancy and the transition lock. */
  enter(instanceId: string, playerX: number, playerZ: number, now = performance.now()): VehicleActionResult {
    if (now < state.lockedUntil) return { ok: false, reason: 'busy', message: 'One moment…' };
    if (state.occupied) return { ok: false, reason: 'occupied', message: 'You are already in a vehicle.' };
    const p = placementById(instanceId);
    const cfg = p && VEHICLE_INTERACTION[p.type];
    if (!p || !cfg || !ENTERABLE_VEHICLES.includes(instanceId)) return { ok: false, reason: 'not_enterable', message: "This car can't be entered." };
    const access = accessPointsWorld(instanceId).find((a) => Math.hypot(a.world.x - playerX, a.world.z - playerZ) <= a.reach);
    if (!access) return { ok: false, reason: 'too_far', message: "Stand by the driver's door to get in." };
    const seat = cfg.seats.find((s) => s.id === access.seat) ?? cfg.seats[0];
    const t = vehicleTransform(p);
    const seatW = toWorld(p, seat.local);
    inputManager.clearAllInputs(); // no held walking input carries into (or out of) the car
    set({
      ...state,
      occupied: {
        instanceId,
        type: p.type,
        seat: seat.id,
        seatWorld: { x: seatW.x, y: t.position.y, z: seatW.z },
        cameraTarget: { x: t.position.x, y: t.position.y + cfg.camera.height, z: t.position.z },
        cameraDistance: cfg.camera.distance,
        heading: t.yaw,
        enteredAt: now,
      },
      pendingPlacement: null,
      lockedUntil: now + TRANSITION_LOCK_MS,
    });
    return { ok: true, message: `You got into the ${VEHICLE_TYPES[p.type].name}.` };
  },

  /**
   * Exit to the first safe configured spot: inside the playable bounds, on walkable ground
   * near the car's level, overlapping no collider, and not behind a wall as seen from the
   * seat. If none is safe, the player stays inside and is told why.
   */
  exit(now = performance.now()): VehicleActionResult {
    if (now < state.lockedUntil) return { ok: false, reason: 'busy', message: 'One moment…' };
    const occ = state.occupied;
    if (!occ) return { ok: false, reason: 'not_inside', message: 'You are not in a vehicle.' };
    const p = placementById(occ.instanceId)!;
    const cfg = VEHICLE_INTERACTION[p.type]!;
    const spot = findSafeExit(p, cfg);
    if (!spot) {
      set({ ...state, lockedUntil: now + TRANSITION_LOCK_MS });
      return { ok: false, reason: 'no_safe_exit', message: "There's no safe space to get out here. You stay in the car." };
    }
    inputManager.clearAllInputs();
    set({
      occupied: null,
      pendingPlacement: { x: spot.pos.x, y: spot.pos.y, z: spot.pos.z, yaw: spot.yaw },
      lockedUntil: now + TRANSITION_LOCK_MS,
    });
    return { ok: true, message: spot.id === cfg.exits[0].id ? 'You got out of the car.' : `Driver's side blocked: you got out on the ${spot.label}.` };
  },

  /** LocalPlayer takes the exit placement exactly once. */
  takePlacement() {
    const pl = state.pendingPlacement;
    if (pl) state = { ...state, pendingPlacement: null };
    return pl;
  },

  /** Spawn reset / Leave World: nobody is in a vehicle any more. */
  reset() {
    if (state.occupied || state.pendingPlacement || state.lockedUntil) set({ occupied: null, pendingPlacement: null, lockedUntil: 0 });
  },
};

/** First configured exit spot that is safe (see exit()). Exposed for tests. */
export function findSafeExit(p: VehiclePlacement, cfg: VehicleInteractionConfig) {
  const t = vehicleTransform(p);
  const base = t.position.y;
  const from = new THREE.Vector3(t.position.x, base + 1.0, t.position.z);
  const dir = new THREE.Vector3();
  for (const e of cfg.exits) {
    const w = toWorld(p, [e.local[0], 0, e.local[1]]);
    if (!physicsWorld.isInsideBounds(w.x, w.z, -PLAYER_RADIUS)) continue;
    const ground = physicsWorld.getGroundHeight(w.x, w.z);
    if (!Number.isFinite(ground) || Math.abs(ground - base) > 0.35) continue;
    if (!physicsWorld.isSpaceFree(w.x, ground, w.z, PLAYER_RADIUS + 0.05, PLAYER_HEIGHT)) continue;
    // Nothing solid between the seat and the spot (no stepping out through a wall or another car).
    dir.set(w.x - from.x, ground + 1.0 - from.y, w.z - from.z);
    const dist = dir.length();
    dir.normalize();
    if (physicsWorld.raycast(from, dir, dist) < dist - 0.05) continue;
    // Face away from the car.
    const yaw = Math.atan2(w.x - t.position.x, w.z - t.position.z);
    return { id: e.id, label: e.label, pos: new THREE.Vector3(w.x, ground, w.z), yaw };
  }
  return null;
}

export function useVehicleOccupancy() {
  return useSyncExternalStore(vehicleOccupancy.subscribe, () => state.occupied, () => state.occupied);
}

if (import.meta.env.DEV) (window as unknown as { __vehicleOccupancy: unknown }).__vehicleOccupancy = { store: vehicleOccupancy, findSafeExit, accessPointsWorld, physicsWorld, config: VEHICLE_INTERACTION };
