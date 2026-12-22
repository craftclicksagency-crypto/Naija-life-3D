import { useSyncExternalStore } from 'react';
import { G, T, abujaToEstate, abujaYawToEstate, estateToAbuja } from '../world/link/abujaLink.ts';

export type ConvoyPhase = 'idle' | 'staging' | 'moving' | 'slowing' | 'holding' | 'arrived';

export interface ConvoyState {
  active: boolean;
  missionId: string | null;
  phase: ConvoyPhase;
  /** Progress along the Abuja-frame route polyline (metres). */
  distAlong: number;
  totalLength: number;
  /** Current world pose in the shared Abuja frame. */
  X: number;
  Z: number;
  yaw: number;
  speed: number;
  /** Distance (m) from player to convoy lead in Abuja frame. */
  playerDist: number;
}

type XZ = [number, number];

/**
 * Presidential Candidate convoy route in the shared Abuja frame: Abuja Estate staging (s = 18, u = -1.19), the estate's
 * entrance at T, then the real streets to Aminu Kano Crescent: the right-hand lane of the route network's own drive route
 * (OSM way 169039656, Kolda Street, Adetokunbo Ademola Crescent, Ahmadu Bello Way), thinned to 25 cm. CITY_LEG was written by
 * tools/geo/build-convoy-route.ts; tests/geo/convoy-route.test.ts checks that it stays on the network.
 */
const STAGING_ABUJA: XZ = estateToAbuja(-1.19, -18);
const CITY_LEG: XZ[] = [[422.2,313.1], [422.3,306.7], [433.5,304.4], [444.2,298.2], [455,289], [514,244.5], [516.2,242.2], [514.9,239.3], [441,120.4], [432,107.6], [443.1,102.1], [466.2,86.1], [484.4,70.5], [514,43.7], [524.8,34.7], [524.2,33.3], [517.7,25.6], [490.1,-3.3], [460.3,-29.9], [433.7,-51.1], [402.7,-73.1], [368.7,-94.1], [329.6,-114.3], [300.1,-126.7], [269.9,-137.3], [223.7,-150.2], [180.5,-158.7], [140.7,-163.3], [13.1,-172.4], [-100.8,-178.4], [-166.6,-182.7], [-184.6,-184.4], [-308.3,-192], [-363.7,-200.5], [-414.8,-209.8], [-475.1,-224.4], [-528.7,-240.4], [-555.4,-249.1], [-585.3,-260.4], [-632.8,-281.5], [-798.3,-370.7], [-931.9,-438.9], [-1054.3,-502.6], [-1181,-571.2], [-1193.5,-577.4], [-1501,-744.6], [-1514.6,-753], [-1717.8,-873], [-1850.3,-959], [-1971.4,-1040.7], [-1937.9,-1062.4], [-1867.6,-1104.6], [-1835.3,-1126.7], [-1832.6,-1122.6]];

export const CONVOY_ROUTE_ABUJA: readonly XZ[] = [STAGING_ABUJA, G, T, ...CITY_LEG];

const SEG_LENGTHS: number[] = [];
let TOTAL_LENGTH = 0;
for (let i = 0; i < CONVOY_ROUTE_ABUJA.length - 1; i++) {
  const [ax, az] = CONVOY_ROUTE_ABUJA[i];
  const [bx, bz] = CONVOY_ROUTE_ABUJA[i + 1];
  const len = Math.hypot(bx - ax, bz - az);
  SEG_LENGTHS.push(len);
  TOTAL_LENGTH += len;
}

export function sampleConvoyRoute(dist: number): { X: number; Z: number; yaw: number } {
  const clamped = Math.max(0, Math.min(dist, TOTAL_LENGTH));
  let acc = 0;
  for (let i = 0; i < SEG_LENGTHS.length; i++) {
    const len = SEG_LENGTHS[i];
    if (clamped <= acc + len || i === SEG_LENGTHS.length - 1) {
      const t = len > 1e-4 ? Math.max(0, Math.min(1, (clamped - acc) / len)) : 0;
      const [ax, az] = CONVOY_ROUTE_ABUJA[i];
      const [bx, bz] = CONVOY_ROUTE_ABUJA[i + 1];
      return {
        X: ax + (bx - ax) * t,
        Z: az + (bz - az) * t,
        yaw: Math.atan2(bx - ax, bz - az),
      };
    }
    acc += len;
  }
  const last = CONVOY_ROUTE_ABUJA[CONVOY_ROUTE_ABUJA.length - 1];
  return { X: last[0], Z: last[1], yaw: 0 };
}

export const CONVOY_FORMATION_RADIUS = 20;
export const CONVOY_SLOW_DIST = 28;
export const CONVOY_HOLD_DIST = 48;
export const CONVOY_CRUISE_SPEED = 10.5;
export const CONVOY_SLOW_SPEED = 4.2;

function makeInitial(): ConvoyState {
  const s = sampleConvoyRoute(0);
  return {
    active: false,
    missionId: null,
    phase: 'idle',
    distAlong: 0,
    totalLength: TOTAL_LENGTH,
    X: s.X,
    Z: s.Z,
    yaw: s.yaw,
    speed: 0,
    playerDist: 0,
  };
}

let state: ConvoyState = makeInitial();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const convoy = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  /** Spawns (or resets) the single candidate vehicle at the Abuja Estate staging point. */
  stage(missionId: string) {
    const s = sampleConvoyRoute(0);
    state = {
      active: true,
      missionId,
      phase: 'staging',
      distAlong: 0,
      totalLength: TOTAL_LENGTH,
      X: s.X,
      Z: s.Z,
      yaw: s.yaw,
      speed: 0,
      playerDist: 0,
    };
    emit();
  },

  /** Places the candidate vehicle already arrived at Aminu Kano (used when resuming at Step 3 checkpoint). */
  placeArrived(missionId: string) {
    const s = sampleConvoyRoute(TOTAL_LENGTH);
    state = {
      active: true,
      missionId,
      phase: 'arrived',
      distAlong: TOTAL_LENGTH,
      totalLength: TOTAL_LENGTH,
      X: s.X,
      Z: s.Z,
      yaw: s.yaw,
      speed: 0,
      playerDist: 0,
    };
    emit();
  },

  /** Releases the convoy from staging once the player pulls into formation. */
  depart() {
    if (!state.active || state.phase !== 'staging') return;
    state = { ...state, phase: 'moving', speed: CONVOY_CRUISE_SPEED };
    emit();
  },

  clear() {
    if (!state.active && state.phase === 'idle') return;
    state = makeInitial();
    emit();
  },

  /**
   * Advances the convoy in the shared Abuja frame.
   * Slows if the player falls behind (> 28m) and holds if > 48m or if the player leaves their car.
   */
  step(dt: number, playerAbujaX: number, playerAbujaZ: number, playerInVehicle: boolean): ConvoyState & { justArrived: boolean } {
    if (!state.active || state.phase === 'idle' || state.phase === 'staging' || state.phase === 'arrived') {
      if (state.active) {
        const d = Math.hypot(playerAbujaX - state.X, playerAbujaZ - state.Z);
        state.playerDist = d;
      }
      return { ...state, justArrived: false };
    }

    const d = Math.hypot(playerAbujaX - state.X, playerAbujaZ - state.Z);
    let targetSpeed = CONVOY_CRUISE_SPEED;
    let nextPhase: ConvoyPhase = 'moving';

    if (!playerInVehicle || d > CONVOY_HOLD_DIST) {
      targetSpeed = 0;
      nextPhase = 'holding';
    } else if (d > CONVOY_SLOW_DIST) {
      targetSpeed = CONVOY_SLOW_SPEED;
      nextPhase = 'slowing';
    } else if (state.phase === 'holding' && d > CONVOY_SLOW_DIST) {
      targetSpeed = 0;
      nextPhase = 'holding';
    }

    const nextDist = Math.min(TOTAL_LENGTH, state.distAlong + targetSpeed * Math.min(dt, 0.1));
    const sample = sampleConvoyRoute(nextDist);
    const arrived = nextDist >= TOTAL_LENGTH - 0.5;
    const prevPhase = state.phase;
    const finalPhase: ConvoyPhase = arrived ? 'arrived' : nextPhase;

    if (arrived || prevPhase !== finalPhase) {
      state = {
        ...state,
        distAlong: nextDist,
        X: sample.X,
        Z: sample.Z,
        yaw: sample.yaw,
        speed: arrived ? 0 : targetSpeed,
        playerDist: d,
        phase: finalPhase,
      };
      emit();
    } else {
      state.distAlong = nextDist;
      state.X = sample.X;
      state.Z = sample.Z;
      state.yaw = sample.yaw;
      state.speed = targetSpeed;
      state.playerDist = d;
    }
    return { ...state, justArrived: arrived };
  },

  /** Returns the convoy's pose in the active area's coordinate frame. */
  poseInArea(area: 'abuja-estate' | 'wuse-2'): { x: number; z: number; yaw: number } {
    if (area === 'abuja-estate') {
      const [x, z] = abujaToEstate(state.X, state.Z);
      return { x, z, yaw: abujaYawToEstate(state.yaw) };
    }
    return { x: state.X, z: state.Z, yaw: state.yaw };
  },
};

export function useConvoy(): ConvoyState {
  return useSyncExternalStore(convoy.subscribe, convoy.get, convoy.get);
}

if (import.meta.env?.DEV) {
  (window as unknown as { __convoy: typeof convoy }).__convoy = convoy;
}
