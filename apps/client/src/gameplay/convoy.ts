import { useSyncExternalStore } from 'react';
import { D0, E, G, T, abujaToEstate, abujaYawToEstate, estateToAbuja } from '../world/link/abujaLink.ts';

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
 * Presidential Candidate convoy route in the shared Abuja frame:
 * Abuja Estate staging (s = 18, u = -1.19) -> G -> Estate Link gate T -> D0 -> E -> Aminu Kano Crescent.
 */
const STAGING_ABUJA: XZ = estateToAbuja(-1.19, -18);
const AMINU_KANO_ABUJA: XZ = [-1832.57, -1122.63];
const WUSE_MID_ABUJA: XZ = [-1834.0, -1060.0];

export const CONVOY_ROUTE_ABUJA: readonly XZ[] = [
  STAGING_ABUJA,
  G,
  T,
  D0,
  E,
  WUSE_MID_ABUJA,
  AMINU_KANO_ABUJA,
];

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
