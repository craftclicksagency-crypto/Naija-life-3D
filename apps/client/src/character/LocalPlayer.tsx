import React, { useRef, useState, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PlayerTransform, ActionIdentifier, SeatAnchor } from '@naija-life/shared';
import { inputManager } from '../engine/input/InputManager';
import { physicsWorld } from '../engine/physics/collision';
import { GltfCharacter } from './GltfCharacter';
import { CharacterStateMachine } from './animation/CharacterStateMachine';
import { WUSE_STREET_CONFIG } from '../world/config/wuseStreetConfig';

interface LocalPlayerProps {
  onTransformChange?: (transform: PlayerTransform) => void;
  resetSignal?: number;
  isPaused?: boolean;
  displayName?: string;
  gender?: 'male' | 'female';
  shirtColor?: string;
  skinTone?: string;
  assetId?: 'citizen_female' | 'citizen_male';
}

export const LocalPlayer: React.FC<LocalPlayerProps> = ({
  onTransformChange,
  resetSignal,
  isPaused = false,
  displayName = 'Local Player',
  gender = 'male',
  shirtColor,
  skinTone,
  assetId,
}) => {
  const { camera } = useThree();

  // Internal kinematic state
  const posRef = useRef(new THREE.Vector3(0, 0, 12));
  const velRef = useRef(new THREE.Vector3(0, 0, 0));
  const rotationYRef = useRef(Math.PI);
  const isGroundedRef = useRef(true);

  // Animation State Machine instance
  const stateMachineRef = useRef(new CharacterStateMachine('idle'));
  const playbackRateRef = useRef(1.0);

  // Bench seat anchors from Wuse 2 street configuration
  const streetSeats: SeatAnchor[] = useMemo(() => {
    return (WUSE_STREET_CONFIG.benches || []).map((b) => ({
      id: b.id,
      position: { x: b.position[0], y: b.position[1], z: b.position[2] },
      rotationY: b.rotationY ?? 0,
      label: 'Sidewalk Bench',
    }));
  }, []);

  // React state for triggering CharacterView render
  const [renderTransform, setRenderTransform] = useState<PlayerTransform>({
    position: { x: 0, y: 0, z: 12 },
    rotationY: Math.PI,
    velocity: { x: 0, y: 0, z: 0 },
    isGrounded: true,
    animation: 'idle',
  });

  const lastResetSignalRef = useRef(resetSignal);

  // Locomotion Constants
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
      posRef.current.set(0, 0, 12);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = Math.PI;
      isGroundedRef.current = true;
      stateMachineRef.current.forceState('idle');
      inputManager.resetRequested = false;
      lastResetSignalRef.current = resetSignal;
    }

    // 2. Sample inputs
    const input = inputManager.sampleInput();
    if (isPaused) {
      input.moveX = 0;
      input.moveZ = 0;
      input.actionRequested = false;
      input.requestedAction = undefined;
    }

    // 3. Proximity to interactable seating
    const pos = posRef.current;
    let nearbySeat: SeatAnchor | null = null;
    let minSeatDist = Infinity;
    for (const seat of streetSeats) {
      const dx = seat.position.x - pos.x;
      const dz = seat.position.z - pos.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d <= 2.0 && d < minSeatDist) {
        minSeatDist = d;
        nearbySeat = seat;
      }
    }

    // 4. Determine contextual action
    let requestedAction: ActionIdentifier | null = input.requestedAction || null;
    if (!requestedAction && input.actionRequested) {
      if (stateMachineRef.current.getIsSeated()) {
        requestedAction = 'stand';
      } else if (nearbySeat) {
        requestedAction = 'sit';
      } else {
        requestedAction = 'wave';
      }
    }

    // 5. Check if movement is currently allowed by state machine
    const isSeatedCurrently = stateMachineRef.current.getIsSeated();

    // Determine target horizontal direction relative to camera
    const camForward = new THREE.Vector3();
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    camForward.normalize();

    const camRight = new THREE.Vector3(-camForward.z, 0, camForward.x);

    const wishDir = new THREE.Vector3();
    const hasMoveIntent = Math.abs(input.moveX) > 0.01 || Math.abs(input.moveZ) > 0.01;

    // Movement while seated triggers stand up before moving
    if (hasMoveIntent && isSeatedCurrently) {
      requestedAction = 'stand';
    }

    if (hasMoveIntent && !isSeatedCurrently) {
      wishDir.addScaledVector(camForward, input.moveZ);
      wishDir.addScaledVector(camRight, input.moveX);
      if (wishDir.lengthSq() > 1.0) {
        wishDir.normalize();
      }
    }

    const maxSpeed = input.isRunning ? RUN_SPEED : WALK_SPEED;
    const targetVelX = wishDir.x * maxSpeed;
    const targetVelZ = wishDir.z * maxSpeed;

    // 6. Smooth horizontal acceleration/deceleration
    const currentVel = velRef.current;
    const accelRate = wishDir.lengthSq() > 0.01 ? ACCELERATION : DECELERATION;
    const lerpFactor = 1.0 - Math.exp(-accelRate * delta);

    if (isSeatedCurrently) {
      currentVel.x = 0;
      currentVel.z = 0;
    } else {
      currentVel.x = THREE.MathUtils.lerp(currentVel.x, targetVelX, lerpFactor);
      currentVel.z = THREE.MathUtils.lerp(currentVel.z, targetVelZ, lerpFactor);
    }

    // 7. Update rotation to face movement direction if moving
    const horizontalSpeedSq = currentVel.x * currentVel.x + currentVel.z * currentVel.z;
    const horizontalSpeed = Math.sqrt(horizontalSpeedSq);
    let angleDiff = 0;

    if (horizontalSpeedSq > 0.1 && !isSeatedCurrently) {
      const targetRotationY = Math.atan2(currentVel.x, currentVel.z);
      angleDiff = targetRotationY - rotationYRef.current;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      rotationYRef.current += angleDiff * (1.0 - Math.exp(-18 * delta));
    }

    // 8. Integrate movement when not seated
    if (!isSeatedCurrently) {
      pos.x += currentVel.x * delta;
      pos.z += currentVel.z * delta;

      // Ground detection and vertical physics
      const groundElevation = physicsWorld.getGroundHeight(pos.x, pos.z);
      if (pos.y > groundElevation + 0.05) {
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
        pos.y = groundElevation;
        currentVel.y = 0;
        isGroundedRef.current = true;
      }

      // Resolve obstacle collision with wall sliding
      physicsWorld.resolveObstacleCollision(pos, PLAYER_RADIUS, PLAYER_HEIGHT);
    }

    // 9. Update Animation State Machine
    const smOutput = stateMachineRef.current.update({
      delta,
      horizontalSpeed,
      isTurning: Math.abs(angleDiff) > 0.15,
      requestedAction,
      targetSeat: nearbySeat,
    });

    playbackRateRef.current = smOutput.playbackRate;

    // Align player cleanly to bench when sitting down
    if (smOutput.currentSeat && (smOutput.currentState === 'sit_down' || smOutput.currentState === 'seated_idle')) {
      pos.x = THREE.MathUtils.lerp(pos.x, smOutput.currentSeat.position.x, 1.0 - Math.exp(-8 * delta));
      pos.z = THREE.MathUtils.lerp(pos.z, smOutput.currentSeat.position.z, 1.0 - Math.exp(-8 * delta));
      pos.y = smOutput.currentSeat.position.y;
      rotationYRef.current = THREE.MathUtils.lerp(rotationYRef.current, smOutput.currentSeat.rotationY, 1.0 - Math.exp(-8 * delta));
      currentVel.set(0, 0, 0);
    }

    // 10. Sync with CharacterView
    const newTransform: PlayerTransform = {
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotationY: rotationYRef.current,
      velocity: { x: currentVel.x, y: currentVel.y, z: currentVel.z },
      isGrounded: isGroundedRef.current,
      animation: smOutput.currentState,
      actionState: {
        currentAction: requestedAction,
        isSeated: smOutput.isSeated,
        seatId: smOutput.currentSeat?.id,
        actionProgress: 0,
        timestamp: performance.now(),
      },
    };

    setRenderTransform(newTransform);
    if (onTransformChange) {
      onTransformChange(newTransform);
    }
  });

  return (
    <GltfCharacter
      position={renderTransform.position}
      rotationY={renderTransform.rotationY}
      velocity={renderTransform.velocity}
      animation={renderTransform.animation}
      displayName={displayName}
      isLocalPlayer={true}
      gender={gender}
      shirtColor={shirtColor}
      skinTone={skinTone}
      assetId={assetId}
      playbackRate={playbackRateRef.current}
      isSeated={stateMachineRef.current.getIsSeated()}
    />
  );
};
