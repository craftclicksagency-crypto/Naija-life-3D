import * as THREE from 'three';
import { physicsWorld } from '../engine/physics/collision';
import { localPlayerMotion } from '../engine/playerMotion';
import { placementById, vehicleTransform, type VehiclePlacement } from '../world/vehicles/vehiclePlacements';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { footprint } from '../world/vehicles/vehicleFootprint';
import { groundPose, settle, type CarPose } from '../world/vehicles/carPose';
import type { VehicleModelSpec } from '../world/vehicles/vehicleAdapter';

const groundAt = (x: number, z: number) => physicsWorld.getGroundHeight(x, z);
/** Put a car on the ground under its tyres: eased (dt > 0), or at once (dt = 0: a car just placed). */
export function settleOnGround(p: VehiclePlacement, f: VehicleModelSpec | null | undefined, dt: number) {
  const w = p.world;
  if (!w) return;
  const want = f ? groundPose(w.x, w.z, w.yaw, f.wheels.map((h) => ({ x: h.hub[0], z: h.hub[2] })), groundAt, w.y) : { y: groundAt(w.x, w.z), pitch: 0, roll: 0 };
  if (!Number.isFinite(want.y)) return;
  const cur: CarPose = { y: w.y, pitch: w.pitch ?? 0, roll: w.roll ?? 0 };
  if (dt <= 0) Object.assign(cur, want); else settle(cur, want, dt);
  w.y = cur.y; w.pitch = cur.pitch; w.roll = cur.roll;
}
import { eyeLocal, interactionOf, vehicleOccupancy } from './vehicleOccupancy';
import { SALOON, stepCar, type CarSpec, type CarState } from './carPhysics';
import { AutoDriver, TAXI_PICKUP, TAXI_RIDE, type AutoDriveActivity, type AutoDriveStatus } from './autoDrive';
import { TurnDriver } from './turnManeuver';
import { signalsWorld } from './signalsWorld';

type XZ = [number, number];

/**
 * Driving for drivable (dynamic) vehicles, one simulation per car (keyed by placement):
 *  - the player's car: stepped inside the player's frame step while seated (LocalPlayer), so input is
 *    sampled once; manual driving, or auto drive with the player able to take over at any moment;
 *  - a car that drives itself (the taxi, with or without the player aboard as a passenger): its
 *    controller follows a lane path; stepped by the world (stepAI) unless the player is aboard.
 * The car's world pose is written to its placement in place every frame (no React updates); the seat,
 * camera target and heading of the occupied car follow. The active world provides the road boundary.
 */
let areaDrivable: (x: number, z: number) => boolean = () => true;
let drivableOwner: string | null = null;
let beyond: ((x: number, z: number) => boolean) | null = null;
let extraDrivable: ((x: number, z: number) => boolean) | null = null;
const drivable = (x: number, z: number) => areaDrivable(x, z) || (!!extraDrivable && extraDrivable(x, z));
/** Set by the active world (Wuse II: road layers, driveways, forecourts; Abuja Estate: its street and the link). */
export function setDrivableArea(fn: ((x: number, z: number) => boolean) | null, owner: string | null = null) {
  areaDrivable = fn ?? (() => true);
  beyond = null;
  drivableOwner = fn ? owner : null;
}
/** Clear the drivable area only if the caller still owns it (safe across synchronous world handoffs). */
export function clearDrivableArea(owner: string) {
  if (drivableOwner === owner) {
    areaDrivable = () => true;
    drivableOwner = null;
    beyond = null;
  }
}
/**
 * Ground that belongs to the neighbouring area, just past the line where the player is handed over to it. The loaded area
 * knows nothing there, so a car driving itself does not take it for an obstacle or the end of the road.
 */
export function setBeyondArea(fn: ((x: number, z: number) => boolean) | null) { beyond = fn; }
/** Roads of loaded expansion tiles (world/wuse2/tiles), drivable as well as the area's own. */
export function setExtraDrivable(fn: ((x: number, z: number) => boolean) | null) { extraDrivable = fn; }
export const isDrivable = (x: number, z: number) => drivable(x, z);
/**
 * A car wedged between the two edges of a narrow road mouth (parked across it) has no way out on the surface alone: auto
 * drive may then creep over the verge by this much, at walking pace, until it is back on its way. Colliders still hold it.
 */
const VERGE = 1.2; // metres
const VERGE_SPEED = 2; // m/s
const VERGE_FOR = 8; // metres of progress
const nearRoad = (x: number, z: number) => {
  if (drivable(x, z)) return true;
  for (let k = 0; k < 8; k++) if (drivable(x + Math.cos((k * Math.PI) / 4) * VERGE, z + Math.sin((k * Math.PI) / 4) * VERGE)) return true;
  return false;
};

interface Sim {
  car: CarState;
  spec: CarSpec;
  auto: AutoDriver | null;
  /** Drives itself (taxi): no player input, and the player standing in its lane is an obstacle. */
  ai: boolean;
  /** Auto drive turning the car round in the road first (a planned multi-point turn); then `auto` drives. */
  turn: TurnDriver | null;
  /** A fresh lane path from where the car is now (auto drive lost its route); null when there is none. */
  replan: (() => XZ[] | null) | null;
  replans: number;
  /** What auto drive said when it started (e.g. how it turns round). */
  note: string;
  /** Seconds the driver has pressed on while the car could not move (stuck). */
  stuckFor: number;
  /** Auto drive backing away from the road's edge (it had a corner over it and could not move on). */
  backup: { t: number; steer: number } | null;
  backups: number;
  edgeFor: number;
  /** Creeping over the verge, since this station of the lane (VERGE); null when it keeps to the road. */
  verge: number | null;
  lastBlocked: boolean;
  lastSteer: number;
}
const sims = new Map<string, Sim>();
const _p = new THREE.Vector3();
const _seat = new THREE.Vector3();

/** Handling and size of a vehicle type: the approved collection's spec, otherwise a generic saloon. */
export function carSpecOf(type: string): CarSpec {
  const f = fleetSpecOf(type);
  if (f) return { length: f.collision.length, width: f.collision.width, wheelBase: f.wheelBase, ...f.driving };
  return { ...SALOON };
}

function simFor(p: VehiclePlacement): Sim {
  let s = sims.get(p.key);
  if (!s) {
    s = { car: { x: p.world!.x, z: p.world!.z, yaw: p.world!.yaw, speed: 0, steer: 0 }, spec: carSpecOf(p.type), auto: null, ai: false, turn: null, replan: null, replans: 0, note: '', stuckFor: 0, backup: null, backups: 0, edgeFor: 0, verge: null, lastBlocked: false, lastSteer: 0 };
    sims.set(p.key, s);
  }
  return s;
}

const autoListeners = new Set<() => void>();
let autoVersion = 0;
const autoChanged = () => { autoVersion++; autoListeners.forEach((l) => l()); };

/** Is the lane point (x, z) free for car `key`: no collider, and not where the player stands outside it. */
function freeFor(key: string, y: number, width: number) {
  return (x: number, z: number) => {
    if (!beyond?.(x, z) && !physicsWorld.withoutDynamic(`fleet_${key}`, () => physicsWorld.isSpaceFree(x, y, z, width / 2, 1.4))) return false;
    const occ = vehicleOccupancy.get().occupied;
    if (occ?.instanceId !== key) { const m = localPlayerMotion.position; if (Math.hypot(m.x - x, m.z - z) < width / 2 + 0.6) return false; }
    return true;
  };
}

/** Traffic (it moves on by itself) at a point in this car's lane. */
function softFor(key: string, width: number) {
  return (x: number, z: number) => physicsWorld.withoutDynamic(`fleet_${key}`, () => physicsWorld.dynamicLabelAt(x, z, width / 2 + 0.3) === 'Traffic');
}

/** One physics step of a car with the given control; writes the pose back to its placement. */
function advance(p: VehiclePlacement, s: Sim, control: { throttle: number; steer: number }, rawDelta: number) {
  // stepCar subdivides elapsed time into steps of at most 1/60 s.
  const delta = Math.min(rawDelta, 0.125);
  // the car's own collider follows it (FleetVehicles setCollider); skipped while it is stepped
  physicsWorld.ignoreDynamic = `fleet_${p.key}`;
  const res = stepCar(s.car, control, delta, s.spec, {
    drivable: s.auto && s.verge !== null ? nearRoad : drivable,
    resolve: (q, r) => {
      _p.set(q.x, p.world!.y, q.z);
      const hit = physicsWorld.resolveObstacleCollision(_p, r, 1.4).collided;
      q.x = _p.x; q.z = _p.z;
      return hit;
    },
  });
  physicsWorld.ignoreDynamic = null;
  p.world!.x = s.car.x; p.world!.z = s.car.z; p.world!.yaw = s.car.yaw;
  const f = fleetSpecOf(p.type);
  // the body sits on the ground under its four tyres, eased like a suspension (carPose.ts)
  settleOnGround(p, f, delta);
  // Keep collider live for unoccupied/AI cars only; the player's occupied car removes its collider
  // while seated (restored on exit by FleetVehicles) so exits and chase-camera raycasts never self-hit.
  if (f && vehicleOccupancy.get().occupied?.instanceId !== p.key) {
    physicsWorld.setDynamicPolygon(`fleet_${p.key}`, footprint(p.world!.x, p.world!.z, p.world!.yaw, f.collision.length, f.collision.width), p.world!.y - 1, p.world!.y + f.collision.height, 'Car');
  }
  return res;
}

/**
 * A lane path that starts at the car: from the car to the nearest lane point ahead of it (within the
 * first stretch), then the lane. The network projects the start onto the nearest road, which may be a
 * few metres away (the car is parked at the kerb, or beside a junction): the car steers onto its lane.
 */
function fromCar(path: XZ[], c: CarState): XZ[] {
  if (path.length < 2 || Math.hypot(path[0][0] - c.x, path[0][1] - c.z) < 1.5) return path;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  let best = -1, bd = Infinity;
  for (let i = 0; i < Math.min(path.length, 12); i++) {
    const dx = path[i][0] - c.x, dz = path[i][1] - c.z, d = Math.hypot(dx, dz);
    if (d > 2.5 && (dx * fx + dz * fz) / d > 0.35 && d < bd) { bd = d; best = i; }
  }
  return best < 0 ? path : [[c.x, c.z], ...path.slice(best)];
}

/** The auto controller's input for this frame (or brakes to rest once it has stopped). */
function autoControl(p: VehiclePlacement, s: Sim, delta: number, paused: boolean) {
  const a = s.auto!;
  // turning round first: the planned turn, with the same live checks (a small circle per outline point)
  if (s.turn && a.status === 'driving' && !paused) {
    const t = s.turn;
    if (t.status === 'turning') return t.update(s.car, delta);
    s.turn = null;
    if (t.status === 'failed') { a.stop('blocked', "Auto drive couldn't turn the car round here (something is in the way). You have the wheel."); autoChanged(); }
    else autoChanged();
  }
  // held against the edge of the road (a corner over it, e.g. after stopping at an angle): back up a
  // little with the opposite lock, so the nose swings toward the lane, then drive on (three times at most;
  // reversing is the same physics: it stops at obstacles and at the edge behind)
  if (!paused && a.status === 'driving' && s.backup) {
    s.backup.t -= delta;
    if (s.backup.t > 0 && !(s.lastBlocked && s.backup.t < 1.4)) return { throttle: -0.6, steer: s.backup.steer };
    s.backup = null;
    a.resetStall();
  }
  if (!paused && a.status === 'driving' && s.lastBlocked && Math.abs(s.car.speed) < 0.1) {
    if ((s.edgeFor += delta) > 0.8 && s.backups < 3) { s.backups++; s.edgeFor = 0; s.backup = { t: 1.8, steer: -Math.sign(s.lastSteer) }; a.resetStall(); return { throttle: -0.6, steer: s.backup.steer }; }
    // backing up has not helped: over the verge
    if (s.edgeFor > 0.8 && s.verge === null) { s.verge = a.s; s.edgeFor = 0; a.resetStall(); }
  } else s.edgeFor = 0;
  if (s.verge !== null && (a.status !== 'driving' || (a.s > s.verge + VERGE_FOR && drivable(s.car.x, s.car.z)))) { s.verge = null; s.backups = 0; }
  if (!paused && a.status === 'driving') { const c = a.update(s.car, delta, { isFree: freeFor(p.key, p.world!.y, s.spec.width), onRoad: (x, z) => (s.verge !== null ? nearRoad(x, z) : drivable(x, z)) || !!beyond?.(x, z), stopLine: signalsWorld.stopLineAhead, soft: softFor(p.key, s.spec.width) }); s.lastSteer = c.steer; return s.verge !== null && s.car.speed > VERGE_SPEED ? { ...c, throttle: Math.min(c.throttle, -0.2) } : c; }
  return { throttle: s.car.speed > 0.2 ? -1 : s.car.speed < -0.2 ? 1 : 0, steer: 0 };
}

let refusal = '';
/** How the last auto drive ended (shown for a few seconds after the car stops). */
let lastAuto: { status: AutoDriveStatus; message: string; progress: number; at: number } | null = null;
/** Player's own car: auto drive (it starts only while the player is in the driver's seat of a drivable car). */
export const autoDrive = {
  /**
   * Follow a lane path (world coordinates of the loaded area). False if no drivable car is driven.
   * `opts.turn`: a multi-point turn planned by autoDrivePlan.ts, driven first (the path starts where it
   * ends); `opts.replan`: a fresh path from wherever the car is, if it loses the route; `opts.note`: shown
   * while it drives (how it turns round).
   */
  start(path: XZ[], startS = 0, opts: { turn?: { side: 1 | -1; targetYaw: number }; replan?: () => XZ[] | null; note?: string } = {}): boolean {
    const occ = vehicleOccupancy.get().occupied;
    const p = occ && placementById(occ.instanceId);
    if (!occ?.drivable || !occ.driver || !p?.world || path.length < 2) { refusal = "Get in the driver's seat of your car first."; return false; }
    // from the car onto its lane (a fresh start); a carried drive resumes on the path as it was
    const turning = !!opts.turn && startS === 0;
    if (startS === 0 && !turning) path = fromCar(path, simFor(p).car);
    // auto drive never rotates a car on the spot: it faces the way the route starts, or has a planned turn
    const k = Math.min(4, path.length - 1);
    const want = Math.atan2(path[k][0] - path[0][0], path[k][1] - path[0][1]);
    if (startS === 0 && !turning && Math.abs(Math.atan2(Math.sin(want - p.world.yaw), Math.cos(want - p.world.yaw))) > 1.75) { refusal = 'Turn the car round to face the route, then choose Auto drive again.'; return false; }
    refusal = '';
    const s = simFor(p);
    s.auto = new AutoDriver(path, s.spec);
    s.auto.s = startS;
    s.turn = turning ? new TurnDriver(s.spec, opts.turn!.targetYaw, opts.turn!.side, { onRoad: drivable, isFree: freeFor(p.key, p.world.y, 0.5) }) : null;
    s.replan = opts.replan ?? null;
    s.replans = 0;
    s.backup = null; s.backups = 0; s.edgeFor = 0; s.verge = null;
    s.note = opts.note ?? '';
    lastAuto = null;
    autoChanged();
    return true;
  },
  cancel() { const s = playerSim(); if (s?.auto) { s.auto.cancel(); autoChanged(); } },
  /** Why the last start was refused (empty if it started). */
  refusal: () => refusal,
  status: (): { status: AutoDriveStatus; message: string; progress: number; activity: AutoDriveActivity | 'turning'; note: string } | null => {
    const s = playerSim(), a = s?.auto;
    if (a) return { status: a.status, message: a.message, progress: a.length ? a.s / a.length : 0, activity: s!.turn ? 'turning' : a.activity, note: s!.note };
    return lastAuto && performance.now() - lastAuto.at < 6000 ? { ...lastAuto, activity: 'cruising', note: '' } : null;
  },
  subscribe(l: () => void) { autoListeners.add(l); return () => { autoListeners.delete(l); }; },
  /** Changes whenever auto drive starts, stops or changes status (a stable snapshot for React). */
  version: () => autoVersion,
};
function playerSim() {
  const occ = vehicleOccupancy.get().occupied;
  return occ ? sims.get(occ.instanceId) ?? null : null;
}

/** Cars that drive themselves (the taxi). */
export const aiDrive = {
  /** Drive placement `key` along a lane path; replaces any earlier plan. Fast with the player aboard. */
  start(key: string, path: XZ[], startS = 0): boolean {
    const p = placementById(key);
    if (!p?.world || path.length < 2) return false;
    const s = simFor(p);
    s.ai = true;
    s.backup = null; s.backups = 0; s.edgeFor = 0; s.verge = null;
    if (startS === 0) path = fromCar(path, s.car);
    s.auto = new AutoDriver(path, s.spec, vehicleOccupancy.get().occupied?.instanceId === key ? TAXI_RIDE : TAXI_PICKUP);
    s.auto.s = startS;
    return true;
  },
  status: (key: string) => { const a = sims.get(key)?.auto; return a ? { status: a.status, message: a.message, s: a.s, length: a.length } : null; },
  /** The lane path being driven (world coordinates), or null. */
  path: (key: string): XZ[] | null => sims.get(key)?.auto?.path.slice() ?? null,
  stop(key: string) { const s = sims.get(key); if (s?.auto) s.auto.cancel(); },
};

/** Live driving state of the player's car (HUD: speed; tests). */
export const drivingState = { speed: 0, collided: false, blocked: false, key: null as string | null, stuck: false };

/** Speed and steering of a car, for its wheels and steering wheel (0 for a car at rest). */
export const carMotion = (key: string) => { const s = sims.get(key); return s ? { speed: s.car.speed, steer: s.car.steer, maxSteer: s.spec.maxSteer } : externalMotion.get(key) ?? null; };
/** Motion of cars moved by something other than this module's physics (AI traffic: gameplay/traffic.ts). */
export const externalMotion = new Map<string, { speed: number; steer: number; maxSteer: number }>();

/** The state needed to carry a moving car into another area (Abuja Estate ↔ Wuse II, by road). */
export interface CarCarry { speed: number; steer: number; auto: { path: XZ[]; s: number } | null; ai: boolean }

export const vehicleDriving = {
  /** One frame while seated (LocalPlayer). Returns false when the occupied vehicle can't be driven. */
  step(input: { moveX: number; moveZ: number }, delta: number, paused: boolean): boolean {
    const occ = vehicleOccupancy.get().occupied;
    if (!occ || !occ.drivable) return false;
    const p = placementById(occ.instanceId);
    if (!p?.world) return false;
    const s = simFor(p);
    let control = { throttle: paused || !occ.driver ? 0 : input.moveZ, steer: paused || !occ.driver ? 0 : input.moveX };
    if (s.auto) {
      const before = s.auto.status;
      // the driver takes over at once (a passenger has no controls)
      if (occ.driver && !s.ai && s.auto.status === 'driving' && (Math.abs(input.moveX) > 0.2 || Math.abs(input.moveZ) > 0.2)) { s.auto.cancel(); s.turn = null; }
      if (s.auto.status === 'driving' || Math.abs(s.car.speed) > 0.05 || !occ.driver) {
        if (s.auto.status === 'driving' || !occ.driver || control.throttle === 0) control = autoControl(p, s, delta, paused);
      }
      // lost the route (pushed off it, or stalled with nothing in the way): a fresh route from here, twice at most
      if (!s.ai && s.replan && s.replans < 2 && (s.auto.status === 'off-route' || s.auto.stalled) && Math.abs(s.car.speed) < 0.5) {
        const path = s.replan();
        s.replans++;
        if (path && path.length > 1) { s.verge = null; s.auto = new AutoDriver(fromCar(path, s.car), s.spec); s.note = 'Back on course: a new route from here.'; }
      }
      // stopped: the driver has the controls (the outcome stays readable for a few seconds)
      if (!s.ai && s.auto.status !== 'driving' && Math.abs(s.car.speed) <= 0.05) { lastAuto = { status: s.auto.status, message: s.auto.message, progress: s.auto.length ? s.auto.s / s.auto.length : 0, at: performance.now() }; s.auto = null; }
      if (!s.auto || s.auto.status !== before) autoChanged();
    }
    const res = advance(p, s, control, delta);
    s.lastBlocked = res.blocked;
    // pressing on while the car cannot move (against a kerb or a wall): stuck (the HUD offers help)
    if (occ.driver && !s.auto && Math.abs(control.throttle) > 0.3 && res.blocked && Math.abs(s.car.speed) < 0.1) s.stuckFor += delta;
    else if (Math.abs(s.car.speed) > 0.5) s.stuckFor = 0;
    occ.speed = s.car.speed;
    // seat, camera target and heading follow the car (mutated in place; the camera reads them every frame)
    const cfg = interactionOf(p.type);
    const t = vehicleTransform(p);
    const seat = cfg?.seats.find((x) => x.id === occ.seat) ?? cfg?.seats[0];
    if (seat) { _seat.set(...seat.local).applyMatrix4(t.matrix); occ.seatWorld.x = _seat.x; occ.seatWorld.z = _seat.z; occ.seatWorld.y = t.position.y; }
    occ.cameraTarget.x = t.position.x; occ.cameraTarget.y = t.position.y + (cfg?.camera.height ?? 1); occ.cameraTarget.z = t.position.z;
    occ.heading = t.yaw;
    const e = occ.eye && eyeLocal(p.type, occ.seat);
    if (e && occ.eye) { _seat.set(...e).applyMatrix4(t.matrix); occ.eye.x = _seat.x; occ.eye.y = _seat.y; occ.eye.z = _seat.z; }
    Object.assign(drivingState, { speed: s.car.speed, collided: res.collided, blocked: res.blocked, key: occ.instanceId, stuck: s.stuckFor > 1.5 });
    return true;
  },
  /** Cars driving themselves without the player aboard (called once per frame by the world). */
  stepAI(delta: number, paused: boolean) {
    const occ = vehicleOccupancy.get().occupied?.instanceId;
    for (const [key, s] of sims) {
      if (!s.ai || !s.auto || key === occ) continue;
      const p = placementById(key);
      if (!p?.world) continue;
      s.lastBlocked = advance(p, s, autoControl(p, s, delta, paused), delta).blocked;
    }
  },
  /** The player left the car (or a reset): its next drive starts from the placement's pose at rest. */
  stop(key?: string) {
    const k = key ?? drivingState.key;
    if (k) { const s = sims.get(k); if (s && !s.ai) sims.delete(k); }
    drivingState.speed = 0; drivingState.key = null; drivingState.stuck = false;
    autoChanged();
  },
  /** A car leaves the world (unregistered): forget its simulation. */
  forget(key: string) { sims.delete(key); },
  /** Put a car at a pose, at rest (recovery onto the road; test setup). Auto drive on it stops. */
  place(key: string, x: number, z: number, yaw: number): boolean {
    const p = placementById(key);
    if (!p?.world) return false;
    const s = simFor(p);
    Object.assign(s.car, { x, z, yaw, speed: 0, steer: 0, pedal: 0, contact: false });
    s.auto = null; s.turn = null; s.stuckFor = 0;
    const y = physicsWorld.getGroundHeight(x, z);
    Object.assign(p.world, { x, z, yaw, y: Number.isFinite(y) ? y : p.world.y });
    settleOnGround(p, fleetSpecOf(p.type), 0);
    if (drivingState.key === key) Object.assign(drivingState, { speed: 0, stuck: false });
    autoChanged();
    return true;
  },
  /** Carry a car into another area: its motion and auto-drive progress (path in world coordinates). */
  snapshot(key: string): CarCarry | null {
    const s = sims.get(key);
    if (!s) return null;
    return { speed: s.car.speed, steer: s.car.steer, ai: s.ai, auto: s.auto && s.auto.status === 'driving' ? { path: s.auto.path.slice(), s: s.auto.s } : null };
  },
  /** Re-create a carried car's motion in the new area (`path` already converted to its coordinates). */
  restore(key: string, carry: CarCarry, path: XZ[] | null) {
    const p = placementById(key);
    if (!p?.world) return;
    sims.delete(key);
    const s = simFor(p);
    s.car.speed = carry.speed; s.car.steer = carry.steer;
    if (path && carry.auto) {
      if (carry.ai) aiDrive.start(key, path, carry.auto.s);
      else { s.auto = new AutoDriver(path, s.spec); s.auto.s = carry.auto.s; }
      autoChanged();
    }
  },
};
vehicleOccupancy.subscribe(() => { if (!vehicleOccupancy.get().occupied && drivingState.key) vehicleDriving.stop(); });

if (import.meta.env?.DEV) (window as unknown as { __driving: unknown }).__driving = { state: drivingState, sims, autoDrive, aiDrive, isDrivable };
