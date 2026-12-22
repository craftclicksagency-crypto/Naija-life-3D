import React, { useRef, useState, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ActionIdentifier, AnimationState, SeatAnchor } from '@naija-life/shared';
import { inputManager } from '../engine/input/InputManager';
import { physicsWorld } from '../engine/physics/collision';
import { playerEvents } from '../engine/playerEvents';
import { GltfCharacter } from './GltfCharacter';
import { CharacterStateMachine } from './animation/CharacterStateMachine';
import { WUSE_STREET_CONFIG } from '../world/config/wuseStreetConfig';
import { CharacterAssetId, getSupportedActions, resolveCharacterAsset } from './config/characterAssets';
import { vehicleOccupancy } from '../gameplay/vehicleOccupancy';
import { boarding } from '../gameplay/boarding';
import { autoWalk } from '../gameplay/autoWalk';
import { playerPlacement } from '../engine/playerPlacement';
import { CharacterMotion, localPlayerMotion } from '../engine/playerMotion';
import { vehicleDriving } from '../gameplay/vehicleDriving';
import { useCameraMode } from '../engine/camera/cameraMode';
import { useEconomy } from '../gameplay/demoEconomy';
import { useMissions } from '../gameplay/missions';
import { fixedStepPlan } from '../engine/physics/timestep.ts';

const DEFAULT_SPAWN = { x: 0, y: 0, z: 12 };

interface LocalPlayerProps {
  /** Motion written every frame (camera, lighting, LOD and HUD read it). Defaults to the local player's. */
  motion?: CharacterMotion;
  resetSignal?: number;
  isPaused?: boolean;
  displayName?: string;
  gender?: 'male' | 'female';
  shirtColor?: string;
  skinTone?: string;
  assetId?: CharacterAssetId;
  /** Spawn / reset point provided by the active scene. */
  spawn?: { x: number; y: number; z: number; yaw?: number };
}

const LocalPlayerImpl: React.FC<LocalPlayerProps> = ({
  motion = localPlayerMotion,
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

  // Kinematic state lives in the shared motion object (mutated in place every frame).
  useState(() => {
    motion.position.set(spawn.x, spawn.y, spawn.z);
    motion.velocity.set(0, 0, 0);
    motion.rotationY = Math.PI;
    motion.isGrounded = true;
    motion.animation = 'idle';
    motion.playbackRate = 1;
    motion.isSeated = false;
    return true;
  });
  const posRef = useRef(motion.position);
  const velRef = useRef(motion.velocity);
  const rotationYRef = useRef(Math.PI);
  // Scratch vectors reused every frame (no per-frame allocation).
  const camForward = useRef(new THREE.Vector3()).current;
  const camRight = useRef(new THREE.Vector3()).current;
  const wishDir = useRef(new THREE.Vector3()).current;
  const isGroundedRef = useRef(true);
  // Recovery state
  if (import.meta.env.DEV) (window as unknown as { __playerPos: THREE.Vector3 }).__playerPos = posRef.current;
  const lastSafeRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const safeTimerRef = useRef(0);
  const stuckTimeRef = useRef(0);
  const stuckOriginRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const stuckNotifiedRef = useRef(false);

  // Character-specific locomotion and the actions it has real clips for
  const econ = useEconomy();
  const missionState = useMissions();
  const activeOutfitId = econ.wardrobe.equippedOutfitId ?? econ.wardrobe.selected?.outfitId;
  const assetConfig = resolveCharacterAsset(assetId, gender, {
    outfitId: activeOutfitId,
    pillar: econ.pillar,
  });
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

  // React state only for discrete changes (the procedural fallback avatar reads the animation
  // state from props). Position, rotation and velocity reach the renderer through `motion`.
  const [animView, setAnimView] = useState<{ animation: AnimationState; isSeated: boolean }>({ animation: 'idle', isSeated: false });
  const animViewRef = useRef(animView);
  const publish = (animation: AnimationState, isSeated: boolean) => {
    motion.rotationY = rotationYRef.current;
    motion.isGrounded = isGroundedRef.current;
    motion.animation = animation;
    motion.isSeated = isSeated;
    motion.playbackRate = playbackRateRef.current;
    const v = animViewRef.current;
    if (v.animation !== animation || v.isSeated !== isSeated) {
      animViewRef.current = { animation, isSeated };
      setAnimView(animViewRef.current);
    }
  };

  const lastResetSignalRef = useRef(resetSignal);

  // Locomotion Constants (speeds come from the character's asset config)
  const ACCELERATION = 28.0;
  const DECELERATION = 22.0;
  const GRAVITY = 18.0;
  const JUMP_SPEED = 6.2;
  const PLAYER_RADIUS = 0.35;
  const PLAYER_HEIGHT = 1.8;

  // First-person camera: the character is not drawn (no head or hair in front of the eye).
  const firstPerson = useCameraMode() === 'first';
  const firstPersonRef = useRef(firstPerson);
  firstPersonRef.current = firstPerson;
  // shown or hidden every frame (in a car: hidden, except while getting in at the door)
  const groupRef = useRef<THREE.Group>(null);

  const step = (_: unknown, rawDelta: number) => {
    // Clamp long frames (tab restored from background, hitches) so movement never takes a
    // multi-second step that could tunnel through collision.
    const delta = fixedStepPlan(rawDelta).frame;

    // 1. Handle Reset Signal
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetSignalRef.current)) {
      let spawnY = spawn.y;
      if (physicsWorld.groundSampler) {
        const ground = physicsWorld.getGroundHeight(spawn.x, spawn.z);
        const ceil = physicsWorld.ceilingAt(spawn.x, spawn.z);
        const isValidIndoor = Number.isFinite(ceil) && spawnY >= ground - 0.2 && spawnY <= ceil;
        if (!isValidIndoor) spawnY = ground;
      }
      posRef.current.set(spawn.x, spawnY, spawn.z);
      lastSafeRef.current.set(spawn.x, spawnY, spawn.z);
      if (stuckNotifiedRef.current) playerEvents.emit({ type: 'unstuck' });
      stuckNotifiedRef.current = false;
      velRef.current.set(0, 0, 0);
      rotationYRef.current = (spawn as { yaw?: number }).yaw ?? Math.PI; // a road arrival keeps the heading
      isGroundedRef.current = true;
      stateMachineRef.current.forceState('idle');
      const wasResetRequested = inputManager.resetRequested;
      inputManager.resetRequested = false;
      lastResetSignalRef.current = resetSignal;
      // Explicit spawn resets end vehicle occupancy; seamless road crossings preserve carried seats.
      if (wasResetRequested) vehicleOccupancy.reset();
    }

    // 1b. Vehicles. Getting out: place the character once at the safe spot chosen by the store.
    const exitPlacement = vehicleOccupancy.takePlacement() ?? playerPlacement.take();
    if (exitPlacement) {
      const gy = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(exitPlacement.x, exitPlacement.z) : NaN;
      const groundedY = Number.isFinite(gy) ? gy : exitPlacement.y;
      posRef.current.set(exitPlacement.x, groundedY, exitPlacement.z);
      lastSafeRef.current.copy(posRef.current);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = exitPlacement.yaw;
      isGroundedRef.current = true;
      stuckTimeRef.current = 0;
      stuckOriginRef.current.copy(posRef.current);
      stateMachineRef.current.forceState('idle');
    }
    // Seated: no walking, no physics (the car's collider would push the player out). The
    // standing character is parked at the seat (the seated one is drawn in the car:
    // world/vehicles/FleetCar.tsx), so the camera, minimap and LOD follow the car.
    const occupied = vehicleOccupancy.get().occupied;
    const now = performance.now();
    const entering = !!occupied && boarding.entering(now);
    if (groupRef.current) groupRef.current.visible = !firstPersonRef.current && (!occupied || entering);
    if (occupied) {
      // Walking input is consumed; a drivable vehicle (geographic worlds) uses it to drive
      // (not while getting in: the car waits).
      const carInput = inputManager.sampleInput();
      vehicleDriving.step(entering ? { moveX: 0, moveZ: 0 } : carInput, delta, isPaused);
      if (entering) {
        // getting in: standing at the door, turning to face it, fading out (gameplay/boarding.ts)
        const want = Math.atan2(occupied.seatWorld.x - posRef.current.x, occupied.seatWorld.z - posRef.current.z);
        const d = Math.atan2(Math.sin(want - rotationYRef.current), Math.cos(want - rotationYRef.current));
        rotationYRef.current += d * (1 - Math.exp(-10 * delta));
        velRef.current.set(0, 0, 0);
        publish('idle', false);
        return;
      }
      posRef.current.set(occupied.seatWorld.x, occupied.seatWorld.y, occupied.seatWorld.z);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = occupied.heading;
      isGroundedRef.current = true;
      playbackRateRef.current = 1;
      publish('idle', false);
      return;
    }

    // 2. Sample inputs
    const input = inputManager.sampleInput();
    if (isPaused) {
      input.moveX = 0;
      input.moveZ = 0;
      input.actionRequested = false;
      input.requestedAction = undefined;
      input.jumpRequested = false;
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

    // Jump is a discrete, grounded-only impulse. It is intentionally independent from
    // contextual interaction so holding E never injects vertical velocity.
    if (input.jumpRequested && isGroundedRef.current && !isSeatedCurrently && !requestedAction) {
      velRef.current.y = JUMP_SPEED;
      isGroundedRef.current = false;
    }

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

    // Walking somewhere on their own (gameplay/autoWalk.ts, e.g. to the taxi's door): any move input takes over
    let autoRun = false;
    if (hasMoveIntent) autoWalk.cancel();
    else if (isPaused) autoWalk.hold(delta * 1000);
    else if (!isSeatedCurrently) {
      const step = autoWalk.step(pos.x, pos.z);
      if (step) { wishDir.set(step.x, 0, step.z); autoRun = step.run; }
    }

    const maxSpeed = input.isRunning || autoRun ? sprintSpeed : walkSpeed;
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
    let horizontalSpeed = Math.sqrt(horizontalSpeedSq);
    let angleDiff = 0;

    if (horizontalSpeedSq > 0.1 && !isSeatedCurrently) {
      const targetRotationY = Math.atan2(currentVel.x, currentVel.z);
      angleDiff = targetRotationY - rotationYRef.current;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      rotationYRef.current += angleDiff * (1.0 - Math.exp(-18 * delta));
    }

    // 8. Integrate movement using bounded physics substeps.
    if (!isSeatedCurrently) {
      const frameStartX = pos.x;
      const frameStartZ = pos.z;
      const hasGround = Boolean(physicsWorld.groundSampler);

      const plan = fixedStepPlan(delta);
      const steps = plan.steps;
      const stepDelta = plan.step;
      let collided = false;

      for (let i = 0; i < steps; i++) {
        const beforeX = pos.x;
        const beforeZ = pos.z;

        pos.x += currentVel.x * stepDelta;
        pos.z += currentVel.z * stepDelta;

        const hit = physicsWorld.resolveObstacleCollision(
          pos,
          PLAYER_RADIUS,
          PLAYER_HEIGHT
        );

        collided = collided || hit.collided;

        if (hit.collided && stepDelta > 0) {
          currentVel.x = (pos.x - beforeX) / stepDelta;
          currentVel.z = (pos.z - beforeZ) / stepDelta;
        }

        // Never use fallback ground during world ownership transitions.
        if (!hasGround) {
          isGroundedRef.current = false;
          continue;
        }

        const groundElevation = physicsWorld.getGroundHeight(
          pos.x,
          pos.z
        );

        if (!Number.isFinite(groundElevation)) {
          pos.y = Number.NaN;
          break;
        }

        const stepDiff = pos.y - groundElevation;

        const airborne =
          currentVel.y > 0 ||
          (!isGroundedRef.current && stepDiff > 0.05) ||
          stepDiff > 0.35;

        if (airborne) {
          currentVel.y -= GRAVITY * stepDelta;
          pos.y += currentVel.y * stepDelta;

          if (pos.y <= groundElevation && currentVel.y <= 0) {
            pos.y = groundElevation;
            currentVel.y = 0;
            isGroundedRef.current = true;
          } else {
            isGroundedRef.current = false;
          }
        } else {
          // Smooth small changes in terrain elevation.
          pos.y = THREE.MathUtils.lerp(
            pos.y,
            groundElevation,
            1 - Math.exp(-24 * stepDelta)
          );

          currentVel.y = 0;
          isGroundedRef.current = true;
        }

        // Prevent upward movement through interior ceilings.
        const ceiling = physicsWorld.ceilingAt(pos.x, pos.z);

        if (
          Number.isFinite(ceiling) &&
          ceiling - PLAYER_HEIGHT >= groundElevation &&
          pos.y + PLAYER_HEIGHT > ceiling
        ) {
          pos.y = ceiling - PLAYER_HEIGHT;

          if (currentVel.y > 0) {
            currentVel.y = 0;
          }
        }
      }

      // Animate according to actual movement.
      horizontalSpeed = delta > 0
        ? Math.hypot(
            pos.x - frameStartX,
            pos.z - frameStartZ
          ) / delta
        : 0;

      if (!Number.isFinite(horizontalSpeed) || horizontalSpeed < 0.025) {
        horizontalSpeed = 0;
      }

      // Recovery: restore the last safe position if the state is ever invalid
      // (non-finite, fell below the walking surface, or escaped the safe bounds).
      const ground = hasGround ? physicsWorld.getGroundHeight(pos.x, pos.z) : pos.y;
      const invalid = !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z);
      const fell = !invalid && hasGround && pos.y < ground - 1.5;
      const outside = !invalid && hasGround && !physicsWorld.isInsideBounds(pos.x, pos.z, 1.0);
      if (invalid || fell || outside) {
        pos.copy(lastSafeRef.current);
        horizontalSpeed = 0;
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

    // 10. Publish to the shared motion (position and velocity are already the same objects).
    publish(smOutput.currentState, smOutput.isSeated);
  };

  return (
    // In a car the seated character is drawn there instead (world/vehicles/FleetCar.tsx).
    <group ref={groupRef}>
    {/* First child, so the step runs before the character and camera read the motion. */}
    <FrameDriver step={step} />
    <ContactShadow motion={motion} />
    <GltfCharacter
      motion={motion}
      position={ORIGIN}
      rotationY={0}
      velocity={ORIGIN}
      animation={animView.animation}
      displayName={displayName}
      isLocalPlayer={true}
      gender={gender}
      shirtColor={shirtColor}
      skinTone={skinTone}
      assetId={assetId}
      isSeated={animView.isSeated}
      fade={standingFade}
      heldItem={missionState.activeProgress?.carriedItem ?? null}
    />
    </group>
  );
};

const ORIGIN = { x: 0, y: 0, z: 0 };
const standingFade = () => boarding.standingOpacity();

let sharedContactShadowGeo: THREE.CircleGeometry | null = null;
let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;

function getContactShadowResources() {
  if (!sharedContactShadowGeo) {
    sharedContactShadowGeo = new THREE.CircleGeometry(0.44, 20);
    sharedContactShadowGeo.rotateX(-Math.PI / 2);
    sharedContactShadowGeo.userData.shared = true;
  }
  if (!sharedContactShadowMat) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
      g.addColorStop(0, 'rgba(0,0,0,0.52)');
      g.addColorStop(0.62, 'rgba(0,0,0,0.24)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.userData.shared = true;
    sharedContactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    sharedContactShadowMat.userData.shared = true;
  }
  return { geo: sharedContactShadowGeo, mat: sharedContactShadowMat };
}

const ContactShadow: React.FC<{ motion: CharacterMotion }> = React.memo(({ motion }) => {
  const { geo, mat } = useMemo(() => getContactShadowResources(), []);
  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const m = meshRef.current;
    if (!m) return;
    const p = motion.position;
    const gy = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(p.x, p.z) : NaN;
    const ground = Number.isFinite(gy) ? gy : p.y;
    m.position.set(p.x, ground + 0.015, p.z);
    m.visible = !motion.isSeated && Math.max(0, p.y - ground) < 1.5;
  });
  return <mesh ref={meshRef} geometry={geo} material={mat} position={[0, 0.015, 0]} renderOrder={1} />;
});

/**
 * Runs the player step in the frame loop. R3F calls frame callbacks in subscription order and
 * React subscribes children before parents, so a first-child driver runs before the avatar's
 * motion wrapper and before the camera (a later sibling): no one-frame lag between them.
 */
const FrameDriver: React.FC<{ step: (state: unknown, delta: number) => void }> = ({ step }) => {
  useFrame(step);
  return null;
};

/** Memoised: with stable props it never re-renders from its parent's HUD updates. */
export const LocalPlayer = React.memo(LocalPlayerImpl);
