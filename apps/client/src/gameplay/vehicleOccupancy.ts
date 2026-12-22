import { BUS_KEY } from './busService';
import * as THREE from 'three';
import { useSyncExternalStore } from 'react';
import { physicsWorld } from '../engine/physics/collision';
import { inputManager } from '../engine/input/InputManager';
import { VEHICLE_TYPES, type VehicleTypeId } from '../world/vehicles/vehicleRegistry';
import { VEHICLE_MODELS_ACTIVE } from '../world/vehicles/vehicleAvailability';
import { placementById, vehicleTransform, type VehiclePlacement } from '../world/vehicles/vehiclePlacements';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { seatEyeLocal } from '../world/vehicles/fleetSpecs';
import { boarding } from './boarding';
import { cameraMode } from '../engine/camera/cameraMode';

/**
 * Vehicle entry and exit (no driving yet).
 *
 * Reusable per vehicle *type*: seats, access points (where the player stands to get in)
 * and ordered exit candidates, all in the model's local frame (metres; nose = +Z,
 * left side = +X, tyres on y = 0). Entry is enabled per vehicle *instance* (stable
 * placement id), so only configured cars advertise "Enter car".
 *
 * The character has no sitting clip and the models have no separate doors: seated, the
 * character is drawn in a seated pose set on its skeleton (character/SeatedFigure.tsx), and
 * getting in or out is a short aligned cross-fade at the door (gameplay/boarding.ts); no door opens.
 */

export interface VehicleSeatConfig {
  /** 'driver', 'front_passenger', 'rear_left', 'rear_right'. */
  id: string;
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

/**
 * Seats, doors, exits and camera for a vehicle type: the approved collection's measured specs
 * (world/vehicles/fleet.ts), otherwise the withdrawn models' table above (still gated off).
 */
export function interactionOf(type: string): VehicleInteractionConfig | null {
  const f = fleetSpecOf(type);
  if (f) return {
    seats: f.seats.map((s) => ({ id: s.id, local: s.local })),
    access: f.access.map((a) => ({ id: a.id, local: [a.local[0], a.local[2]], reach: a.reach, seat: a.seat })),
    exits: f.exits,
    camera: f.camera,
  };
  return VEHICLE_INTERACTION[type as VehicleTypeId] ?? null;
}
/** Display name of a vehicle type. */
export const vehicleName = (type: string) => fleetSpecOf(type)?.name ?? VEHICLE_TYPES[type as VehicleTypeId]?.name ?? 'car';
/** Can this placement be used at all: an approved fleet car, or (withdrawn) an old model with the switch on. */
const usable = (p: VehiclePlacement) => (fleetSpecOf(p.type) ? !!p.drivable : VEHICLE_MODELS_ACTIVE && (ENTERABLE_VEHICLES.includes(p.key) || !!p.drivable));

const PLAYER_RADIUS = 0.35;
const PLAYER_HEIGHT = 1.8;
/** Ignore further enter/exit requests for this long after one succeeds. */
const TRANSITION_LOCK_MS = 600;

export interface VehicleOccupancy {
  instanceId: string;
  type: string;
  seat: VehicleSeatConfig['id'];
  /** In the driver's seat (drives) or a passenger (a taxi drives itself). */
  driver: boolean;
  /** Seat position in the world (the hidden player's position while seated). */
  seatWorld: { x: number; y: number; z: number };
  /** Point the exterior camera looks at, and the car's heading (world yaw). */
  cameraTarget: { x: number; y: number; z: number };
  cameraDistance: number;
  heading: number;
  /** The car's speed (m/s, negative reversing); kept current while driven (the chase camera). */
  speed: number;
  enteredAt: number;
  /** The vehicle can be driven (dynamic placement); Abuja Estate cars are entry/exit only. */
  drivable: boolean;
  /** Seated eye in the world (first-person view), for cars with a measured cabin; updated as the car moves. */
  eye: { x: number; y: number; z: number } | null;
}

/** Seated eye (model-local) for a seat: the measured driver's eye, or above any other seat. */
export function eyeLocal(type: string, seat: string): [number, number, number] | null {
  return seatEyeLocal(fleetSpecOf(type), seat);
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
  const cfg = p && interactionOf(p.type);
  if (!p || !cfg) return [];
  return cfg.access.map((a) => ({ ...a, world: toWorld(p, [a.local[0], 0, a.local[1]]) }));
}

/** Occupancy record for sitting in `seatId` of placement `p`. */
function seated(p: VehiclePlacement, cfg: VehicleInteractionConfig, seatId: string, now: number): VehicleOccupancy {
  const seat = cfg.seats.find((s) => s.id === seatId) ?? cfg.seats[0];
  const t = vehicleTransform(p);
  const seatW = toWorld(p, seat.local);
  return {
    instanceId: p.key,
    type: p.type,
    seat: seat.id,
    driver: seat.id === 'driver',
    seatWorld: { x: seatW.x, y: t.position.y, z: seatW.z },
    cameraTarget: { x: t.position.x, y: t.position.y + cfg.camera.height, z: t.position.z },
    cameraDistance: cfg.camera.distance,
    heading: t.yaw,
    speed: 0,
    enteredAt: now,
    drivable: !!p.drivable,
    eye: (() => { const e = eyeLocal(p.type, seat.id); if (!e) return null; const w = toWorld(p, e); return { x: w.x, y: w.y, z: w.z }; })(),
  };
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
    return !!p && usable(p) && !!interactionOf(p.type);
  },

  /**
   * Enter at a door: validates the instance, reach, occupancy and the transition lock. The driver's
   * door seats the driver; `seats` limits which seats this entry may use (e.g. your own car: driver).
   */
  enter(instanceId: string, playerX: number, playerZ: number, now = performance.now(), seats: string[] = ['driver']): VehicleActionResult {
    if (now < state.lockedUntil) return { ok: false, reason: 'busy', message: 'One moment…' };
    if (state.occupied) return { ok: false, reason: 'occupied', message: 'You are already in a vehicle.' };
    const p = placementById(instanceId);
    const cfg = p && interactionOf(p.type);
    if (!p || !cfg || !usable(p)) return { ok: false, reason: 'not_enterable', message: "This car can't be entered." };
    const access = accessPointsWorld(instanceId).filter((a) => seats.includes(a.seat)).find((a) => Math.hypot(a.world.x - playerX, a.world.z - playerZ) <= a.reach);
    if (!access) return { ok: false, reason: 'too_far', message: seats.includes('driver') ? "Stand by the driver's door to get in." : 'Stand by a passenger door to get in.' };
    inputManager.clearAllInputs(); // no held walking input carries into (or out of) the car
    if (access.seat !== 'driver') cameraMode.set('third');
    const t = vehicleTransform(p);
    const groundY = physicsWorld.getGroundHeight(playerX, playerZ);
    const from = {
      x: playerX,
      y: Number.isFinite(groundY) ? groundY : t.position.y,
      z: playerZ,
      yaw: Math.atan2(t.position.x - playerX, t.position.z - playerZ),
    };
    set({ ...state, occupied: seated(p, cfg, access.seat, now), pendingPlacement: null, lockedUntil: now + TRANSITION_LOCK_MS });
    boarding.start('enter', instanceId, access.seat, from, now);
    const name = vehicleName(p.type);
    return { ok: true, message: access.seat !== 'driver' ? `You got into the ${name}.` : p.drivable ? `You got into the ${name}. Use the wheel and pedals, or W/S and A/D.` : `You got into the ${name}.` };
  },

  /**
   * Sit straight in a seat, without a door (a taxi you are boarding at its door; keeping your seat when
   * your car crosses into another area by road). Refused if someone is already seated.
   */
  board(instanceId: string, seat: string, now = performance.now(), transition = true): VehicleActionResult {
    if (state.occupied && state.occupied.instanceId !== instanceId) return { ok: false, reason: 'occupied', message: 'You are already in a vehicle.' };
    const p = placementById(instanceId);
    const cfg = p && interactionOf(p.type);
    if (!p || !cfg || (!usable(p) && !(p.key === BUS_KEY && seat === 'front_passenger'))) return { ok: false, reason: 'not_enterable', message: "This car can't be entered." };
    if (transition) {
      inputManager.clearAllInputs();
      if (seat !== 'driver') cameraMode.set('third');
    }
    set({ ...state, occupied: seated(p, cfg, seat, now), pendingPlacement: null, lockedUntil: transition ? now + TRANSITION_LOCK_MS : 0 });
    if (transition) boarding.start('enter', instanceId, seat); else boarding.clear();
    return { ok: true, message: `You got into the ${vehicleName(p.type)}.` };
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
    const cfg = interactionOf(p.type)!;
    const spot = findSafeExit(p, cfg, occ.seat);
    if (!spot) {
      set({ ...state, lockedUntil: now + TRANSITION_LOCK_MS });
      return { ok: false, reason: 'no_safe_exit', message: "There's no safe space to get out here. You stay in the car." };
    }
    inputManager.clearAllInputs();
    boarding.start('exit', occ.instanceId, occ.seat);
    set({
      occupied: null,
      pendingPlacement: { x: spot.pos.x, y: spot.pos.y, z: spot.pos.z, yaw: spot.yaw },
      lockedUntil: now + TRANSITION_LOCK_MS,
    });
    const preferredId = occ.seat === 'front_passenger' || occ.seat === 'rear_right' ? 'passenger_door' : cfg.exits[0].id;
    return {
      ok: true,
      message:
        spot.id === preferredId
          ? 'You got out of the car.'
          : `${preferredId === 'passenger_door' ? 'Passenger' : "Driver's"} side blocked: you got out on the ${spot.label}.`,
    };
  },

  /** LocalPlayer takes the exit placement exactly once. */
  takePlacement() {
    const pl = state.pendingPlacement;
    if (pl) state = { ...state, pendingPlacement: null };
    return pl;
  },

  /** Spawn reset / Leave World: nobody is in a vehicle any more. */
  reset() {
    boarding.clear();
    if (state.occupied || state.pendingPlacement || state.lockedUntil) set({ occupied: null, pendingPlacement: null, lockedUntil: 0 });
  },
};

/** A pavement is at least this much higher than the road (m). */
const KERB_RISE = 0.05;
/** How far beside the car a passenger steps to reach the pavement (m), and how far onto it from the kerb's edge. */
const KERB_REACH = 2.4, ONTO_PAVEMENT = 0.6;

/**
 * A passenger gets out onto the pavement when it is within a step or two of the door, not into the lane (where
 * traffic would wait for them). Null when there is none, or the way there is not free: the spot by the door holds.
 */
function pavementBeside(door: THREE.Vector3, out: { x: number; z: number }): THREE.Vector3 | null {
  const clear = (x: number, z: number, y: number) => physicsWorld.isInsideBounds(x, z, -PLAYER_RADIUS) && physicsWorld.isSpaceFree(x, y, z, PLAYER_RADIUS + 0.05, PLAYER_HEIGHT);
  let kerb = Infinity;
  for (let d = 0.2; d <= Math.min(KERB_REACH, kerb) + ONTO_PAVEMENT; d += 0.2) {
    const x = door.x + out.x * d, z = door.z + out.z * d, y = physicsWorld.getGroundHeight(x, z);
    if (!Number.isFinite(y) || Math.abs(y - door.y) > 0.35 || !clear(x, z, y)) return null;
    const raised = y - door.y > KERB_RISE;
    if (raised && kerb === Infinity) kerb = d;
    if (!raised) kerb = Infinity;
    if (d >= kerb + ONTO_PAVEMENT - 0.01) return new THREE.Vector3(x, y, z);
  }
  return null;
}

/** First configured exit spot that is safe (see exit()); a passenger's is on the pavement where there is one. Exposed for tests. */
export function findSafeExit(p: VehiclePlacement, cfg: VehicleInteractionConfig, seatId = 'driver') {
  const t = vehicleTransform(p);
  const base = t.position.y;
  const from = new THREE.Vector3(t.position.x, base + 1.0, t.position.z);
  const dir = new THREE.Vector3();
  const isPassSide = seatId === 'front_passenger' || seatId === 'rear_right';
  const orderedExits = isPassSide
    ? [
        ...cfg.exits.filter((e) => e.id.startsWith('passenger')),
        ...cfg.exits.filter((e) => !e.id.startsWith('passenger')),
      ]
    : cfg.exits;
  for (const e of orderedExits) {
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
    const door = new THREE.Vector3(w.x, ground, w.z);
    const side = Math.sign(e.local[0]);
    const n = toWorld(p, [e.local[0] + side, 0, e.local[1]]);
    const pos = (seatId !== 'driver' && side && pavementBeside(door, { x: n.x - w.x, z: n.z - w.z })) || door;
    return { id: e.id, label: e.label, pos, yaw };
  }
  return null;
}

export function useVehicleOccupancy() {
  return useSyncExternalStore(vehicleOccupancy.subscribe, () => state.occupied, () => state.occupied);
}

if (import.meta.env.DEV) (window as unknown as { __vehicleOccupancy: unknown }).__vehicleOccupancy = { store: vehicleOccupancy, findSafeExit, accessPointsWorld, physicsWorld, config: VEHICLE_INTERACTION, interactionOf };
