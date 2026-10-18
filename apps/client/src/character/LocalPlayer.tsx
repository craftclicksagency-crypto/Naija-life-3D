import React, { useRef, useState, useMemo, useLayoutEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AnimationState, ActionIdentifier, SeatAnchor } from '@naija-life/shared';
import { inputManager } from '../engine/input/InputManager';
import { physicsWorld } from '../engine/physics/collision';
import { playerEvents } from '../engine/playerEvents';
import { playerState } from '../engine/playerState';
import { GltfCharacter } from './GltfCharacter';
import { CharacterStateMachine } from './animation/CharacterStateMachine';
import { WUSE_STREET_CONFIG } from '../world/config/wuseStreetConfig';
import { getSupportedActions, resolveCharacterAsset } from './config/characterAssets';
import { useVehicleOccupancy, vehicleOccupancy } from '../gameplay/vehicleOccupancy';
import { playerPlacement } from '../engine/playerPlacement';

const DEFAULT_SPAWN = { x: 0, y: 0, z: 12 };

// Reused every frame so the movement loop allocates nothing.
const camForward = new THREE.Vector3();
const camRight = new THREE.Vector3();
const wishDir = new THREE.Vector3();

interface LocalPlayerProps {
  resetSignal?: number;
  isPaused?: boolean;
  displayName?: string;
  gender?: 'male' | 'female';
  shirtColor?: string;
  skinTone?: string;
  assetId?: 'citizen_female' | 'citizen_male';
  /** Spawn / reset point provided by the active scene. */
  spawn?: { x: number; y: number; z: number };
}

export const LocalPlayer: React.FC<LocalPlayerProps> = ({
  resetSignal,
  isPaused = false,
  displayName = 'Local Player',
  gender = 'male',
  shirtColor,
  skinTone,
  assetId,
  spawn = DEFAULT_SPAWN,
}) => {
  const { camera } = useThree();

  // Internal kinematic state. Position and velocity live in the shared player store (mutated in
  // place), so the camera, shadows, streaming and the HUD all read the same values.
  const posRef = useRef(playerState.position);
  const velRef = useRef(playerState.velocity);
  const rotationYRef = useRef(Math.PI);
  const isGroundedRef = useRef(true);
  // Place the player at the spawn point before the first frame (and before children read it).
  useLayoutEffect(() => {
    playerState.reset(spawn);
  }, []);
  // Recovery state
  if (import.meta.env.DEV) (window as unknown as { __playerPos: THREE.Vector3 }).__playerPos = posRef.current;
  const lastSafeRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const safeTimerRef = useRef(0);
  const stuckTimeRef = useRef(0);
  const stuckOriginRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const stuckNotifiedRef = useRef(false);

  // Character-specific locomotion and the actions it has real clips for
  const assetConfig = resolveCharacterAsset(assetId, gender);
  const { walkSpeed, sprintSpeed } = assetConfig.locomotion;
  const supportedActions = useMemo(() => getSupportedActions(assetConfig), [assetConfig]);

  // Animation State Machine instance
  const stateMachineRef = useRef(new CharacterStateMachine('idle'));
  const playbackRateRef = useRef(1.0);
  stateMachineRef.current.configureLocomotion(walkSpeed, sprintSpeed);

  // Bench seat anchors from Wuse 2 street configuration (only when the character can sit)
  const streetSeats: SeatAnchor[] = useMemo(() => {
    if (!supportedActions.sit) return [];
    return (WUSE_STREET_CONFIG.benches || []).map((b) => ({
      id: b.id,
      position: { x: b.position[0], y: b.position[1], z: b.position[2] },
      rotationY: b.rotationY ?? 0,
      label: 'Sidewalk Bench',
    }));
  }, [supportedActions.sit]);

  // Only values that change occasionally are React state. Position, rotation and velocity are
  // followed by the character mesh straight from the player store, every frame.
  const [animation, setAnimation] = useState<AnimationState>('idle');
  const [isSeated, setIsSeated] = useState(false);
  const shownAnimationRef = useRef<AnimationState>('idle');
  const shownSeatedRef = useRef(false);
  const showDiscrete = (next: AnimationState, seated: boolean) => {
    if (shownAnimationRef.current !== next) {
      shownAnimationRef.current = next;
      setAnimation(next);
    }
    if (shownSeatedRef.current !== seated) {
      shownSeatedRef.current = seated;
      setIsSeated(seated);
    }
  };

  const lastResetSignalRef = useRef(resetSignal);

  // Locomotion Constants (speeds come from the character's asset config)
  const ACCELERATION = 28.0;
  const DECELERATION = 22.0;
  const GRAVITY = 18.0;
  const PLAYER_RADIUS = 0.35;
  const PLAYER_HEIGHT = 1.8;

  const inVehicle = !!useVehicleOccupancy();

  useFrame((_, rawDelta) => {
    // Clamp long frames (tab restored from background, hitches) so movement never takes a
    // multi-second step that could tunnel through collision.
    const delta = Math.min(rawDelta, 0.1);
    // A reset or vehicle exit moves the player at once; the HUD snapshot must not wait for it.
    let teleported = false;

    // 1. Handle Reset Signal
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetSignalRef.current)) {
      teleported = true;
      posRef.current.set(spawn.x, spawn.y, spawn.z);
      lastSafeRef.current.set(spawn.x, spawn.y, spawn.z);
      if (stuckNotifiedRef.current) playerEvents.emit({ type: 'unstuck' });
      stuckNotifiedRef.current = false;
      velRef.current.set(0, 0, 0);
      rotationYRef.current = Math.PI;
      isGroundedRef.current = true;
      stateMachineRef.current.forceState('idle');
      inputManager.resetRequested = false;
      lastResetSignalRef.current = resetSignal;
      // A reset always ends any vehicle occupancy.
      vehicleOccupancy.reset();
    }

    // 1b. Vehicles. Getting out: place the character once at the safe spot chosen by the store.
    const exitPlacement = vehicleOccupancy.takePlacement() ?? playerPlacement.take();
    if (exitPlacement) {
      teleported = true;
      posRef.current.set(exitPlacement.x, exitPlacement.y, exitPlacement.z);
      lastSafeRef.current.copy(posRef.current);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = exitPlacement.yaw;
      isGroundedRef.current = true;
      stuckTimeRef.current = 0;
      stuckOriginRef.current.copy(posRef.current);
      stateMachineRef.current.forceState('idle');
    }
    // Seated: no walking, no physics (the car's collider would push the player out); the
    // hidden player is parked at the seat so the camera, minimap and LOD follow the car.
    const occupied = vehicleOccupancy.get().occupied;
    if (occupied) {
      inputManager.sampleInput(); // consume and ignore walking input
      posRef.current.set(occupied.seatWorld.x, occupied.seatWorld.y, occupied.seatWorld.z);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = occupied.heading;
      playerState.rotationY = rotationYRef.current;
      playerState.isGrounded = true;
      playerState.animation = 'idle';
      showDiscrete('idle', false);
      playerState.publish(performance.now(), teleported);
      return;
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

    // 4. Determine contextual action (only actions this character has clips for)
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
    if ((requestedAction === 'sit' || requestedAction === 'stand') && !supportedActions.sit) requestedAction = null;
    if (requestedAction === 'wave' && !supportedActions.wave) requestedAction = null;

    // 5. Check if movement is currently allowed by state machine
    const isSeatedCurrently = stateMachineRef.current.getIsSeated();

    // Determine target horizontal direction relative to camera
    camera.getWorldDirection(camForward);
    camForward.y = 0;
    camForward.normalize();

    camRight.set(-camForward.z, 0, camForward.x);

    wishDir.set(0, 0, 0);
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

    const maxSpeed = input.isRunning ? sprintSpeed : walkSpeed;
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
      const { collided } = physicsWorld.resolveObstacleCollision(pos, PLAYER_RADIUS, PLAYER_HEIGHT);

      // Recovery: restore the last safe position if the state is ever invalid
      // (non-finite, fell below the walking surface, or escaped the safe bounds).
      const ground = physicsWorld.getGroundHeight(pos.x, pos.z);
      const invalid = !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z);
      const fell = !invalid && pos.y < ground - 1.5;
      const outside = !invalid && !physicsWorld.isInsideBounds(pos.x, pos.z, 1.0);
      if (invalid || fell || outside) {
        pos.copy(lastSafeRef.current);
        currentVel.set(0, 0, 0);
        playerEvents.emit({ type: 'recovered', reason: invalid ? 'invalid' : fell ? 'fell' : 'out-of-bounds' });
      } else if (isGroundedRef.current) {
        safeTimerRef.current += delta;
        if (safeTimerRef.current > 0.5 && !collided) {
          lastSafeRef.current.copy(pos);
          safeTimerRef.current = 0;
        }
      }

      // Stuck hint: pushing into geometry for 2.5 s without getting anywhere.
      if (hasMoveIntent && collided) {
        stuckTimeRef.current += delta;
        if (stuckTimeRef.current > 2.5) {
          if (pos.distanceTo(stuckOriginRef.current) < 0.3 && !stuckNotifiedRef.current) {
            playerEvents.emit({ type: 'stuck' });
            stuckNotifiedRef.current = true;
          }
          stuckTimeRef.current = 0;
          stuckOriginRef.current.copy(pos);
        }
      } else {
        if (stuckNotifiedRef.current && pos.distanceTo(stuckOriginRef.current) > 1.0) {
          playerEvents.emit({ type: 'unstuck' });
          stuckNotifiedRef.current = false;
        }
        stuckTimeRef.current = 0;
        if (!stuckNotifiedRef.current) stuckOriginRef.current.copy(pos);
      }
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

    // 10. Publish to the player store. Position and velocity already live there (posRef and
    // velRef are the store's own vectors); the rest is copied in. The character mesh, camera
    // and streaming read these live; the HUD gets a throttled snapshot.
    playerState.rotationY = rotationYRef.current;
    playerState.isGrounded = isGroundedRef.current;
    playerState.animation = smOutput.currentState;
    playerState.playbackRate = smOutput.playbackRate;
    showDiscrete(smOutput.currentState, stateMachineRef.current.getIsSeated());
    playerState.publish(performance.now(), teleported);
  }, -1); // negative priority: runs before the camera and the character mesh, without taking over rendering

  return (
    // No sitting clip and no separate car doors: the character is hidden while in a vehicle.
    <group visible={!inVehicle}>
    <GltfCharacter
      position={playerState.position}
      rotationY={playerState.rotationY}
      velocity={playerState.velocity}
      transformSource={playerState}
      animation={animation}
      displayName={displayName}
      isLocalPlayer={true}
      gender={gender}
      shirtColor={shirtColor}
      skinTone={skinTone}
      assetId={assetId}
      playbackRate={playbackRateRef.current}
      isSeated={isSeated}
    />
    </group>
  );
};
