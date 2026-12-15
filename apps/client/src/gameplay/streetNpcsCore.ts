/**
 * Pure street NPC routine, crossing, vehicle-yielding, greeting, and LOD engine.
 * Zero Three.js / React dependencies so every rule is unit-testable with `node --test`.
 */

export type NpcActivity =
  | 'browse_shop'
  | 'greet_npc'
  | 'wait_ride'
  | 'stroll_pause'
  | 'check_menu';

export type NpcPhase =
  | 'initial_delay'
  | 'walking'
  | 'waiting_vehicle'
  | 'activity'
  | 'greeting_player';

export type NpcAssetId =
  | 'street_guy'
  | 'boy9' | 'boy10' | 'boy13' | 'girl7' | 'girl9' | 'girl12'
  | 'woman_muslim'
  | 'woman_ankara'
  | 'amara'
  | 'zara'
  | 'young_hustler'
  | 'woman_hustler'
  | 'mama_chidi'
  | 'mask_man'
  | 'shadow_figure'
  | 'street_runner'
  | 'ankara_elegance'
  | 'street_resident'
  | 'politician_agbada'
  | 'business_mogul'
  | 'musician_star';

export interface NpcWaypoint {
  x: number;
  z: number;
  /** True on segments that traverse a designated pedestrian crossing across a carriageway. */
  isCrossing?: boolean;
  /** True at the kerb point immediately before stepping onto a crossing. */
  crossingEntry?: boolean;
}

export interface NpcStop {
  id: string;
  label: string;
  x: number;
  z: number;
  faceYaw: number;
  activity: NpcActivity;
  pauseSec: number;
}

export interface NpcMissionZone {
  /** Mission targetPlaceIds that keep this NPC in a predictable area. */
  placeIds: string[];
  anchorX: number;
  anchorZ: number;
  maxRadius: number;
}

export interface NpcSpec {
  id: string;
  name: string;
  district: 'abuja-estate' | 'wuse-2';
  assetId: NpcAssetId;
  gender: 'female' | 'male';
  skinTone?: string;
  print?: { accent: string; pattern: number };
  clothColor?: string | null;
  /** Steady walk speed (m/s), matched to GLB walk clip stride (~1.75–2.05 m/s) to prevent foot sliding. */
  walkSpeed: number;
  /** Staggered start delay (s) before leaving stops[0]. */
  startDelaySec: number;
  /** Friendly contextual greeting shown when the player greets this NPC. */
  greetingLine: string;
  /** Optional predictable zone while an associated mission is active. */
  missionZone?: NpcMissionZone;
  /** Ordered routine stops (loops back to 0). */
  stops: NpcStop[];
  /** Precomputed sidewalk/crossing waypoint paths: legPaths[i] goes from stops[i] to stops[(i+1)%n]. */
  legPaths: NpcWaypoint[][];
}

export interface VehicleObstacle {
  id: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  speed: number;
}

export interface NpcRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  phase: NpcPhase;
  resumePhase: 'walking' | 'activity';
  stopIndex: number;
  waypointIndex: number;
  timer: number;
  activityElapsed: number;
  clearTimer: number;
  blockedSec: number;
  detour?: { x: number; z: number };
  greetTargetX: number;
  greetTargetZ: number;
  animation: 'idle' | 'walk' | 'turn';
  playbackRate: number;
  /** True while the pedestrian is actively traversing a designated road crossing. */
  onCrossing: boolean;
}

export interface StepNpcEnv {
  vehicles: readonly VehicleObstacle[];
  groundY: (x: number, z: number) => number;
  canStand: (id: string, x: number, y: number, z: number) => boolean;
  activeMissionPlaceId?: string | null;
  isCarriageway?: (x: number, z: number) => boolean;
}

export interface NpcLodDecision {
  visible: boolean;
  /** 1 = every frame, 2 = every 2nd frame, 4 = every 4th frame, 0 = paused/hidden. */
  animStride: number;
  /** Minimum seconds between simulation steps (0 = every frame). */
  simInterval: number;
}

export type CrowdQuality = 'low' | 'medium' | 'high';

const TURN_RATE = 6.0; // rad/s smooth turning
const GREET_TURN_RATE = 7.5;
const ARRIVE_EPS = 0.28;
const VEHICLE_CLEAR_HYSTERESIS = 0.35;

export function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export function stepYaw(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return wrapAngle(current + Math.sign(diff) * maxStep);
}

/** Creates initial runtime state at stops[0] with staggered initial_delay. */
export function createNpcRuntime(spec: NpcSpec, groundY: (x: number, z: number) => number): NpcRuntime {
  const s0 = spec.stops[0];
  return {
    id: spec.id,
    x: s0.x,
    y: groundY(s0.x, s0.z),
    z: s0.z,
    yaw: s0.faceYaw,
    vx: 0,
    vz: 0,
    phase: spec.startDelaySec > 0 ? 'initial_delay' : 'walking',
    resumePhase: 'walking',
    stopIndex: 0,
    waypointIndex: 0,
    timer: spec.startDelaySec,
    activityElapsed: 0,
    clearTimer: 0,
    blockedSec: 0,
    greetTargetX: s0.x,
    greetTargetZ: s0.z,
    animation: 'idle',
    playbackRate: 1,
    onCrossing: false,
  };
}

/** Pause routine, face the player, and resume automatically after durationSec. */
export function triggerNpcGreeting(rt: NpcRuntime, playerX: number, playerZ: number, durationSec = 3.6): void {
  if (rt.phase !== 'greeting_player') {
    rt.resumePhase = rt.phase === 'activity' ? 'activity' : 'walking';
  }
  rt.phase = 'greeting_player';
  rt.greetTargetX = playerX;
  rt.greetTargetZ = playerZ;
  rt.timer = durationSec;
  rt.vx = 0;
  rt.vz = 0;
  rt.animation = 'idle';
  rt.playbackRate = 1;
}

/** Distance from point (px, pz) to an oriented vehicle box (expanded by margin). */
function pointInExpandedVehicle(
  px: number,
  pz: number,
  v: VehicleObstacle,
  halfLenPad: number,
  halfWidPad: number,
  forwardSweep = 0,
): boolean {
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  const rx = fz;
  const rz = -fx;
  const dx = px - v.x;
  const dz = pz - v.z;
  const along = dx * fx + dz * fz;
  const across = dx * rx + dz * rz;
  const halfL = v.length * 0.5 + halfLenPad;
  const halfW = v.width * 0.5 + halfWidPad;
  return along >= -halfL && along <= halfL + forwardSweep && Math.abs(across) <= halfW;
}

/**
 * Checks whether any vehicle currently blocks the pedestrian's path or is approaching
 * a crossing the pedestrian is about to enter.
 */
export function isVehicleBlockingPath(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  lookAhead: number,
  vehicles: readonly VehicleObstacle[],
  enteringCrossing: boolean,
): boolean {
  if (!vehicles.length) return false;
  const steps = enteringCrossing ? 5 : 3;
  for (const v of vehicles) {
    // Quick broad-phase reject
    const maxReach = lookAhead + v.length * 0.5 + Math.max(2.5, Math.abs(v.speed) * 2.6) + 2.0;
    const ddx = v.x - x;
    const ddz = v.z - z;
    if (ddx * ddx + ddz * ddz > maxReach * maxReach) continue;

    // Moving vehicles sweep forward along their travel direction when pedestrian is about to cross
    const fwdSweep = enteringCrossing && Math.abs(v.speed) > 0.4
      ? Math.min(16, Math.abs(v.speed) * 2.4 + 2.0)
      : Math.abs(v.speed) > 0.4
        ? Math.min(5, Math.abs(v.speed) * 1.1)
        : 0;
    const lenPad = enteringCrossing ? 1.1 : 0.65;
    const widPad = enteringCrossing ? 0.95 : 0.55;

    for (let i = 1; i <= steps; i++) {
      const dist = (lookAhead * i) / steps;
      const px = x + dirX * dist;
      const pz = z + dirZ * dist;
      if (pointInExpandedVehicle(px, pz, v, lenPad, widPad, fwdSweep)) {
        return true;
      }
    }
  }
  return false;
}

/** True if this NPC should stay inside its predictable mission zone right now. */
function isMissionZonePinned(spec: NpcSpec, activeMissionPlaceId?: string | null): boolean {
  if (!spec.missionZone || !activeMissionPlaceId) return false;
  return spec.missionZone.placeIds.includes(activeMissionPlaceId);
}

/** Computes a subtle natural look-around yaw offset during stationary activities. */
function activityLookYaw(baseYaw: number, activity: NpcActivity, elapsed: number): number {
  if (activity === 'wait_ride') {
    // Glance down the road left and right checking for an approaching ride
    return wrapAngle(baseYaw + Math.sin(elapsed * 0.85) * 0.34);
  }
  if (activity === 'browse_shop' || activity === 'check_menu') {
    // Subtle gaze shift across goods / menu board
    return wrapAngle(baseYaw + Math.sin(elapsed * 0.7) * 0.22);
  }
  if (activity === 'greet_npc') {
    return wrapAngle(baseYaw + Math.sin(elapsed * 1.1) * 0.1);
  }
  return wrapAngle(baseYaw + Math.sin(elapsed * 0.5) * 0.14);
}

/** Advances one NPC's routine, crossing wait, obstacle avoidance, and greeting by `dt` seconds. */
export function stepNpc(rt: NpcRuntime, spec: NpcSpec, dt: number, env: StepNpcEnv): void {
  if (dt <= 0) return;
  const clampedDt = Math.min(dt, 0.25);

  // 1. Player greeting interaction takes priority: pause routine, face player, then resume
  if (rt.phase === 'greeting_player') {
    const targetYaw = Math.atan2(rt.greetTargetX - rt.x, rt.greetTargetZ - rt.z);
    rt.yaw = stepYaw(rt.yaw, targetYaw, GREET_TURN_RATE * clampedDt);
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.playbackRate = 1;
    rt.timer -= clampedDt;
    if (rt.timer <= 0) {
      rt.phase = rt.resumePhase;
      rt.timer = rt.phase === 'activity' ? Math.max(0.8, rt.timer) : 0;
    }
    return;
  }

  // 2. Staggered initial delay at stops[0]
  if (rt.phase === 'initial_delay') {
    const stop = spec.stops[rt.stopIndex];
    rt.yaw = stepYaw(rt.yaw, stop.faceYaw, TURN_RATE * clampedDt);
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.timer -= clampedDt;
    if (rt.timer <= 0) {
      rt.phase = 'walking';
      rt.waypointIndex = 0;
      rt.blockedSec = 0;
    }
    return;
  }

  // 3. Stationary activity at a stop (browse stall, greet, wait for ride, check menu)
  if (rt.phase === 'activity') {
    const stop = spec.stops[rt.stopIndex];
    rt.activityElapsed += clampedDt;
    const lookYaw = activityLookYaw(stop.faceYaw, stop.activity, rt.activityElapsed);
    rt.yaw = stepYaw(rt.yaw, lookYaw, TURN_RATE * 0.5 * clampedDt);
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.playbackRate = 1;
    rt.onCrossing = false;
    rt.timer -= clampedDt;

    if (rt.timer <= 0) {
      // Keep mission-critical NPCs in a predictable area while their mission is active
      if (isMissionZonePinned(spec, env.activeMissionPlaceId)) {
        const nextStopIdx = (rt.stopIndex + 1) % spec.stops.length;
        const nextStop = spec.stops[nextStopIdx];
        const mz = spec.missionZone!;
        const nextDist = Math.hypot(nextStop.x - mz.anchorX, nextStop.z - mz.anchorZ);
        const curDist = Math.hypot(rt.x - mz.anchorX, rt.z - mz.anchorZ);
        if (curDist <= mz.maxRadius && nextDist > mz.maxRadius) {
          // Stay at this predictable spot and keep performing activity
          rt.timer = Math.max(2.5, stop.pauseSec * 0.7);
          return;
        }
      }
      rt.phase = 'walking';
      rt.waypointIndex = 0;
      rt.blockedSec = 0;
      rt.clearTimer = 0;
    }
    return;
  }

  // 4. Walking or waiting for a vehicle along the current leg
  const leg = spec.legPaths[rt.stopIndex];
  if (!leg || leg.length === 0) {
    rt.stopIndex = (rt.stopIndex + 1) % spec.stops.length;
    const nextStop = spec.stops[rt.stopIndex];
    rt.phase = 'activity';
    rt.timer = nextStop.pauseSec;
    rt.activityElapsed = 0;
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    return;
  }

  const wp: NpcWaypoint = rt.detour ?? leg[Math.min(rt.waypointIndex, leg.length - 1)];
  const nextWp = rt.waypointIndex + 1 < leg.length ? leg[rt.waypointIndex + 1] : null;
  const dx = wp.x - rt.x;
  const dz = wp.z - rt.z;
  const dist = Math.hypot(dx, dz);

  // Advance waypoint if reached
  if (dist <= ARRIVE_EPS) {
    if (rt.detour) { rt.detour = undefined; return; }
    if (rt.waypointIndex + 1 < leg.length) {
      rt.waypointIndex++;
      const arrivedWp = wp;
      if (!arrivedWp.isCrossing && !leg[rt.waypointIndex].isCrossing) {
        rt.onCrossing = false;
      }
      // Continue immediately into next waypoint next frame with smooth velocity
      return;
    }
    // Reached destination stop
    const nextStopIdx = (rt.stopIndex + 1) % spec.stops.length;
    const nextStop = spec.stops[nextStopIdx];
    // A destination can become occupied between arrival and the activity.
    const ground = env.groundY(nextStop.x, nextStop.z);
    if (env.canStand(spec.id, nextStop.x, ground, nextStop.z)) {
      rt.x = nextStop.x;
      rt.z = nextStop.z;
      rt.y = ground;
    }
    rt.stopIndex = nextStopIdx;
    rt.waypointIndex = 0;
    rt.phase = 'activity';
    rt.timer = nextStop.pauseSec;
    rt.activityElapsed = 0;
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.playbackRate = 1;
    rt.onCrossing = false;
    return;
  }

  const dirX = dx / dist;
  const dirZ = dz / dist;

  // Determine whether we are about to enter a designated road crossing
  const steppingIntoCrossing = !rt.onCrossing && (Boolean(wp.isCrossing) || (Boolean(wp.crossingEntry) && dist < 1.35 && Boolean(nextWp?.isCrossing)));
  const currentlyCrossing = Boolean(wp.isCrossing) && rt.onCrossing;

  // Direction to scan for vehicles (when at crossingEntry, scan along the crossing segment itself)
  let scanDirX = dirX;
  let scanDirZ = dirZ;
  let scanDist = Math.min(dist, 2.0);
  if (steppingIntoCrossing) {
    if (wp.crossingEntry && nextWp?.isCrossing) {
      const cdx = nextWp.x - wp.x;
      const cdz = nextWp.z - wp.z;
      const cLen = Math.hypot(cdx, cdz) || 1;
      scanDirX = cdx / cLen;
      scanDirZ = cdz / cLen;
      scanDist = Math.min(9.5, cLen + 0.5);
    } else {
      scanDist = Math.min(9.5, dist + 0.5);
    }
  } else if (currentlyCrossing) {
    // Already mid-crossing: only halt if a vehicle is directly occupying the immediate space ahead
    scanDist = Math.min(dist, 2.2);
  } else {
    scanDist = Math.min(dist, 1.8);
  }

  const vehicleBlocked = isVehicleBlockingPath(
    rt.x,
    rt.z,
    scanDirX,
    scanDirZ,
    scanDist,
    env.vehicles,
    steppingIntoCrossing,
  );

  if (vehicleBlocked) {
    rt.phase = 'waiting_vehicle';
    rt.clearTimer = 0;
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.playbackRate = 1;
    // Face the crossing / direction of travel while waiting
    rt.yaw = stepYaw(rt.yaw, Math.atan2(scanDirX, scanDirZ), TURN_RATE * clampedDt);
    return;
  }

  if (rt.phase === 'waiting_vehicle') {
    rt.clearTimer += clampedDt;
    if (rt.clearTimer < VEHICLE_CLEAR_HYSTERESIS) {
      rt.vx = 0;
      rt.vz = 0;
      rt.animation = 'idle';
      return;
    }
    rt.phase = 'walking';
  }

  // Mark onCrossing once actually stepping onto a crossing segment
  if (wp.isCrossing) {
    rt.onCrossing = true;
  }

  // Step forward at steady walk speed (matched to GLB stride)
  const stepDist = Math.min(dist, spec.walkSpeed * clampedDt);
  let nx = rt.x + dirX * stepDist;
  let nz = rt.z + dirZ * stepDist;
  let ny = env.groundY(nx, nz);

  let moved = false;
  if (env.canStand(spec.id, nx, ny, nz)) {
    moved = true;
  } else {
    // Try gentle lateral sidestep around a transient obstacle (tree, post, pedestrian)
    // without stepping onto a carriageway unless currently on a crossing, keeping step length <= walkSpeed * dt.
    const perpX = -dirZ;
    const perpZ = dirX;
    for (const offset of [0.42, -0.42, 0.78, -0.78]) {
      const rawDx = dirX * stepDist + perpX * offset * clampedDt * 2.2;
      const rawDz = dirZ * stepDist + perpZ * offset * clampedDt * 2.2;
      const rawLen = Math.hypot(rawDx, rawDz) || 1;
      const scale = Math.min(1, stepDist / rawLen);
      const tx = rt.x + rawDx * scale;
      const tz = rt.z + rawDz * scale;
      if (!rt.onCrossing && env.isCarriageway?.(tx, tz)) continue;
      const ty = env.groundY(tx, tz);
      if (env.canStand(spec.id, tx, ty, tz)) {
        nx = tx;
        nz = tz;
        ny = ty;
        moved = true;
        break;
      }
    }
  }

  if (!moved) {
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
    rt.playbackRate = 1;
    rt.blockedSec += clampedDt;
    // A diagonal step cannot clear a flat obstruction. Commit to a short
    // lateral waypoint instead of steering straight back into it next frame.
    if (!rt.onCrossing && rt.blockedSec >= 0.45) {
      rt.blockedSec = 0;
      if (rt.detour) { rt.detour = undefined; return; }
      for (const sign of [1, -1]) {
        const x = rt.x - sign * dirZ * 1.1, z = rt.z + sign * dirX * 1.1;
        const clear = (x: number, z: number) => !env.isCarriageway?.(x, z) && env.canStand(spec.id, x, env.groundY(x, z), z);
        if (clear(x, z) && clear((x + rt.x)/2, (z + rt.z)/2) && clear(x + dirX*.5, z + dirZ*.5)) {
          rt.detour = { x, z };
          break;
        }
      }
    }
    return;
  }

  const moveDx = nx - rt.x;
  const moveDz = nz - rt.z;
  const moveLen = Math.hypot(moveDx, moveDz);
  const actualSpeed = moveLen / clampedDt;
  rt.x = nx;
  rt.y = ny;
  rt.z = nz;
  rt.blockedSec = 0;

  if (actualSpeed > 0.15) {
    const ux = moveDx / (moveLen || 1);
    const uz = moveDz / (moveLen || 1);
    // Keep stride velocity locked to walkSpeed while actively walking so 1-frame waypoint snaps never cause foot sliding
    const animSpeed = Math.min(spec.walkSpeed, Math.max(actualSpeed, spec.walkSpeed * 0.92));
    rt.vx = ux * animSpeed;
    rt.vz = uz * animSpeed;
    rt.yaw = stepYaw(rt.yaw, Math.atan2(ux, uz), TURN_RATE * clampedDt);
    rt.animation = 'walk';
    rt.playbackRate = 1;
  } else {
    rt.vx = 0;
    rt.vz = 0;
    rt.animation = 'idle';
  }
}

/**
 * EliteBook Low-preset friendly LOD & crowd cap decision.
 * Limits active animated rigs near the player and throttles distant NPC updates.
 */
export function computeNpcLod(
  distToPlayer: number,
  quality: CrowdQuality,
  activeRank: number,
): NpcLodDecision {
  const maxActive = quality === 'low' ? 4 : 5;
  const activeRadius = quality === 'low' ? 55 : quality === 'medium' ? 75 : 95;

  if (distToPlayer > activeRadius || activeRank >= maxActive) {
    return { visible: false, animStride: 0, simInterval: 0.5 };
  }
  if (distToPlayer <= 22) {
    return { visible: true, animStride: 1, simInterval: 0 };
  }
  if (distToPlayer <= 42) {
    return { visible: true, animStride: 2, simInterval: 0.033 };
  }
  return { visible: true, animStride: 4, simInterval: 0.066 };
}
