import React, { useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AnimationState, PlayerTransform } from '@naija-life/shared';
import { inputManager } from '../engine/input/InputManager';
import { physicsWorld } from '../engine/physics/collision';
import { CharacterView } from './CharacterView';

interface LocalPlayerProps {
  onTransformChange?: (transform: PlayerTransform) => void;
  resetSignal?: number;
  isPaused?: boolean;
  displayName?: string;
}

export const LocalPlayer: React.FC<LocalPlayerProps> = ({
  onTransformChange,
  resetSignal,
  isPaused = false,
  displayName = 'Local Player',
}) => {
  const { camera } = useThree();

  // Internal kinematic state
  const posRef = useRef(new THREE.Vector3(0, 0, 0));
  const velRef = useRef(new THREE.Vector3(0, 0, 0));
  const rotationYRef = useRef(0);
  const isGroundedRef = useRef(true);
  const animStateRef = useRef<AnimationState>('idle');

  // React state for triggering CharacterView render
  const [renderTransform, setRenderTransform] = useState<PlayerTransform>({
    position: { x: 0, y: 0, z: 0 },
    rotationY: 0,
    velocity: { x: 0, y: 0, z: 0 },
    isGrounded: true,
    animation: 'idle',
  });

  const lastResetSignalRef = useRef(resetSignal);

  // Constants
  const WALK_SPEED = 4.2; // metres / second
  const RUN_SPEED = 8.2; // metres / second
  const ACCELERATION = 28.0;
  const DECELERATION = 22.0;
  const GRAVITY = 18.0;
  const PLAYER_RADIUS = 0.35;
  const PLAYER_HEIGHT = 1.8;

  useFrame((_, delta) => {
    // 1. Handle Reset Signal
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetSignalRef.current)) {
      posRef.current.set(0, 0, 0);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = 0;
      isGroundedRef.current = true;
      animStateRef.current = 'idle';
      inputManager.resetRequested = false;
      lastResetSignalRef.current = resetSignal;
    }

    // 2. Sample inputs
    const input = inputManager.sampleInput();
    if (isPaused) {
      input.moveX = 0;
      input.moveZ = 0;
      input.actionRequested = false;
    }

    // 3. Determine target horizontal direction relative to camera
    // Camera forward projected onto XZ horizontal plane
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    camForward.normalize();

    // Camera right vector on XZ plane
    const camRight = new THREE.Vector3(-camForward.z, 0, camForward.x);

    const wishDir = new THREE.Vector3();
    if (Math.abs(input.moveX) > 0.01 || Math.abs(input.moveZ) > 0.01) {
      wishDir.addScaledVector(camForward, input.moveZ);
      wishDir.addScaledVector(camRight, input.moveX);
      if (wishDir.lengthSq() > 1.0) {
        wishDir.normalize();
      }
    }

    const maxSpeed = input.isRunning ? RUN_SPEED : WALK_SPEED;
    const targetVelX = wishDir.x * maxSpeed;
    const targetVelZ = wishDir.z * maxSpeed;

    // 4. Smooth horizontal acceleration/deceleration
    const currentVel = velRef.current;
    const accelRate = (wishDir.lengthSq() > 0.01) ? ACCELERATION : DECELERATION;
    const lerpFactor = 1.0 - Math.exp(-accelRate * delta);

    currentVel.x = THREE.MathUtils.lerp(currentVel.x, targetVelX, lerpFactor);
    currentVel.z = THREE.MathUtils.lerp(currentVel.z, targetVelZ, lerpFactor);

    // 5. Update rotation to face movement direction if moving
    const horizontalSpeedSq = currentVel.x * currentVel.x + currentVel.z * currentVel.z;
    if (horizontalSpeedSq > 0.1) {
      const targetRotationY = Math.atan2(currentVel.x, currentVel.z);
      // Smooth angle interpolation
      let angleDiff = targetRotationY - rotationYRef.current;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      rotationYRef.current += angleDiff * (1.0 - Math.exp(-18 * delta));
    }

    // 6. Integrate movement
    const pos = posRef.current;
    pos.x += currentVel.x * delta;
    pos.z += currentVel.z * delta;

    // 7. Ground detection and vertical physics
    const groundElevation = physicsWorld.getGroundHeight(pos.x, pos.z);
    if (pos.y > groundElevation + 0.05) {
      // Airborne: apply gravity
      currentVel.y -= GRAVITY * delta;
      pos.y += currentVel.y * delta;
      if (pos.y <= groundElevation) {
        pos.y = groundElevation;
        currentVel.y = 0;
        isGroundedRef.current = true;
      } else {
        isGroundedRef.current = false;
      }
    } else {
      // Grounded / snapping to elevation
      pos.y = groundElevation;
      currentVel.y = 0;
      isGroundedRef.current = true;
    }

    // 8. Resolve obstacle collision with wall sliding
    physicsWorld.resolveObstacleCollision(pos, PLAYER_RADIUS, PLAYER_HEIGHT);

    // 9. Determine animation state
    let nextAnim: AnimationState = 'idle';
    if (input.actionRequested) {
      nextAnim = 'action';
    } else if (horizontalSpeedSq > 4.5) {
      nextAnim = 'run';
    } else if (horizontalSpeedSq > 0.15) {
      nextAnim = 'walk';
    }
    animStateRef.current = nextAnim;

    // 10. Sync with CharacterView
    const newTransform: PlayerTransform = {
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotationY: rotationYRef.current,
      velocity: { x: currentVel.x, y: currentVel.y, z: currentVel.z },
      isGrounded: isGroundedRef.current,
      animation: animStateRef.current,
    };

    setRenderTransform(newTransform);
    if (onTransformChange) {
      onTransformChange(newTransform);
    }
  });

  return (
    <CharacterView
      position={renderTransform.position}
      rotationY={renderTransform.rotationY}
      velocity={renderTransform.velocity}
      animation={renderTransform.animation}
      displayName={displayName}
      isLocalPlayer={true}
    />
  );
};
