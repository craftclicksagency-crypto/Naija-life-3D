import * as THREE from 'three';
import type { AnimationState, PlayerTransform } from '@naija-life/shared';
import type { BodyPose } from '../character/animation/bodyPoses';

/**
 * Per-frame motion of a character, written in place every frame and read in place by the
 * renderer, camera and lighting. It is deliberately not React state: React re-rendering the
 * world every frame cost ~60 commits/s (measured), and remote players will use the same shape.
 * UI that needs the position (HUD, minimap, panels) reads a throttled snapshot instead.
 */
export interface CharacterMotion {
  position: THREE.Vector3;
  rotationY: number;
  velocity: THREE.Vector3;
  isGrounded: boolean;
  animation: AnimationState;
  playbackRate: number;
  isSeated: boolean;
  /** A pose made in code laid over the animation (character/animation/bodyPoses.ts); null for none. */
  pose?: BodyPose | null;
}

export function createCharacterMotion(spawn: { x: number; y: number; z: number }, rotationY = Math.PI): CharacterMotion {
  return {
    position: new THREE.Vector3(spawn.x, spawn.y, spawn.z),
    rotationY,
    velocity: new THREE.Vector3(),
    isGrounded: true,
    animation: 'idle',
    playbackRate: 1,
    isSeated: false,
    pose: null,
  };
}

/** The local player's motion. One object for the session; LocalPlayer writes it. */
export const localPlayerMotion: CharacterMotion = createCharacterMotion({ x: 0, y: 0, z: 0 });

/** A plain copy for UI and network code (allocates; call at a low rate only). */
export function motionSnapshot(m: CharacterMotion): PlayerTransform {
  return {
    position: { x: m.position.x, y: m.position.y, z: m.position.z },
    rotationY: m.rotationY,
    velocity: { x: m.velocity.x, y: m.velocity.y, z: m.velocity.z },
    isGrounded: m.isGrounded,
    animation: m.animation,
  };
}
