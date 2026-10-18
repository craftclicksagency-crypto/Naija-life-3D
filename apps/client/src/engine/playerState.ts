import { useSyncExternalStore } from 'react';
import * as THREE from 'three';
import type { AnimationState } from '@naija-life/shared';

/**
 * The local player's transform, kept outside React.
 *
 * LocalPlayer writes it in place every frame (no allocation). Anything that needs the position
 * at frame rate (camera, shadow focus, vehicle and building streaming, the character mesh) reads
 * the live fields inside its own useFrame. Anything that only draws it (HUD, minimap, prompts)
 * subscribes to the throttled snapshot, so it re-renders a few times a second while the player
 * moves and not at all while standing still. Actions that depend on where the player is (a
 * purchase, an order, storage) must read `position` when they run, never the snapshot.
 */

/** Immutable HUD view of the player. A new object is created only when it meaningfully changes. */
export interface PlayerSnapshot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY: number;
  readonly isGrounded: boolean;
}

/** Live values a character mesh can follow without React re-rendering it. */
export interface PlayerLiveTransform {
  readonly position: { x: number; y: number; z: number };
  readonly velocity: { x: number; y: number; z: number };
  readonly rotationY: number;
  readonly playbackRate: number;
}

/** Minimum time between snapshot checks, and the change that counts as meaningful. */
const SNAPSHOT_INTERVAL_MS = 100;
const POSITION_EPSILON = 0.05; // metres
const ROTATION_EPSILON = 0.02; // radians

class PlayerState implements PlayerLiveTransform {
  /** Live fields: mutated in place, never replaced, so a held reference stays valid. */
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  rotationY = Math.PI;
  isGrounded = true;
  animation: AnimationState = 'idle';
  playbackRate = 1;

  /** The position as a ref-shaped handle, for components that take a `playerRef`. */
  readonly focusRef: { current: THREE.Vector3 } = { current: this.position };

  private snapshot: PlayerSnapshot = { x: 0, y: 0, z: 0, rotationY: Math.PI, isGrounded: true };
  private lastCheckMs = 0;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Stable between meaningful changes (required by useSyncExternalStore). */
  getSnapshot = (): PlayerSnapshot => this.snapshot;

  /** Puts the player at a spawn point with no motion and refreshes the snapshot at once. */
  reset(spawn: { x: number; y: number; z: number }, rotationY = Math.PI) {
    this.position.set(spawn.x, spawn.y, spawn.z);
    this.velocity.set(0, 0, 0);
    this.rotationY = rotationY;
    this.isGrounded = true;
    this.animation = 'idle';
    this.playbackRate = 1;
    this.publish(performance.now(), true);
  }

  /**
   * Called once per frame after the live fields are updated. Refreshes the snapshot at most every
   * SNAPSHOT_INTERVAL_MS and only if something moved, unless `force` is set (teleports and resets).
   */
  publish(nowMs: number, force = false) {
    if (!force && nowMs - this.lastCheckMs < SNAPSHOT_INTERVAL_MS) return;
    this.lastCheckMs = nowMs;
    const s = this.snapshot;
    const p = this.position;
    const moved =
      Math.abs(p.x - s.x) > POSITION_EPSILON ||
      Math.abs(p.y - s.y) > POSITION_EPSILON ||
      Math.abs(p.z - s.z) > POSITION_EPSILON ||
      Math.abs(this.rotationY - s.rotationY) > ROTATION_EPSILON ||
      this.isGrounded !== s.isGrounded;
    if (!moved && !force) return;
    this.snapshot = { x: p.x, y: p.y, z: p.z, rotationY: this.rotationY, isGrounded: this.isGrounded };
    this.listeners.forEach((l) => l());
  }
}

export const playerState = new PlayerState();

/** Throttled player position for UI that draws it. Do not use it to decide an action. */
export function usePlayerSnapshot(): PlayerSnapshot {
  return useSyncExternalStore(playerState.subscribe, playerState.getSnapshot, playerState.getSnapshot);
}
