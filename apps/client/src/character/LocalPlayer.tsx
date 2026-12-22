import React, { useEffect, useRef, useState, useMemo } from 'react';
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
import { cameraMode, useCameraMode } from '../engine/camera/cameraMode';
import { useEconomy } from '../gameplay/demoEconomy';
import { homeRest, restSpotWorld, type RestSpot } from '../gameplay/homeRest';
import type { BodyPose } from './animation/bodyPoses';

type Gesture = Extract<BodyPose, 'wave' | 'thumbs_up' | 'point'>;
const GESTURES: readonly string[] = ['wave', 'thumbs_up', 'point'];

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
  family?: boolean;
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
  family = false,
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
  /** Until when (ms) a freshly placed player is kept on the ground instead of falling to it. */
  const landingUntilRef = useRef(0);
  const stuckOriginRef = useRef(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
  const stuckNotifiedRef = useRef(false);

  // Character-specific locomotion and the actions it has real clips for
  const econ = useEconomy();

  const assetConfig = resolveCharacterAsset(assetId, gender, {
    pillar: econ.pillar,
  });
  const { walkSpeed, sprintSpeed } = assetConfig.locomotion;
  const supportedActions = useMemo(() => getSupportedActions(assetConfig), [assetConfig]);

  // Animation State Machine instance
  const stateMachineRef = useRef(new CharacterStateMachine('idle'));
  // Sitting or lying on the home's furniture (gameplay/homeRest.ts), and the gesture being shown: poses made in code
  const restRef = useRef<{ spot: RestSpot; seat: SeatAnchor; stand: { x: number; y: number; z: number }; firstPerson: boolean } | null>(null);
  const gestureRef = useRef<Gesture>('wave');
  // While a gesture plays the view swings round to the front of the figure (from behind, or in first person where the
  // body is not drawn, it cannot be seen); `yaw` is where the camera looked before, put back afterwards
  const gestureViewRef = useRef<{ yaw: number; held: boolean } | null>(null);
  // leaving the walking player mid-pose (a scene change) must not leave the view held in third person
  useEffect(() => () => { if (gestureViewRef.current?.held || restRef.current?.firstPerson) cameraMode.release(); }, []);
  const playbackRateRef = useRef(1.0);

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
    const delta = Math.min(rawDelta, 0.1);

    // 1. Handle Reset Signal
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetSignalRef.current)) {
      let spawnY = spawn.y;
      if (physicsWorld.groundSampler) {
        const ground = physicsWorld.getPlayerGroundHeight(spawn.x, spawn.z, spawn.y);
        const ceil = physicsWorld.ceilingAt(spawn.x, spawn.z);
        const isValidIndoor = Number.isFinite(ceil) && spawnY >= ground - 0.2 && spawnY <= ceil;
        if (!isValidIndoor) spawnY = ground;
      }
      posRef.current.set(spawn.x, spawnY, spawn.z);
      lastSafeRef.current.set(spawn.x, spawnY, spawn.z);
      landingUntilRef.current = performance.now() + 2500;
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
      const gy = physicsWorld.groundSampler ? physicsWorld.getPlayerGroundHeight(exitPlacement.x, exitPlacement.z, exitPlacement.y) : NaN;
      const groundedY = Number.isFinite(gy) ? gy : exitPlacement.y;
      posRef.current.set(exitPlacement.x, groundedY, exitPlacement.z);
      lastSafeRef.current.copy(posRef.current);
      velRef.current.set(0, 0, 0);
      rotationYRef.current = exitPlacement.yaw;
      isGroundedRef.current = true;
      stuckTimeRef.current = 0;
      stuckOriginRef.current.copy(posRef.current);
      stateMachineRef.current.forceState('idle');
      // moved away while sitting or lying (reset, travel): the rest is over, never put back beside the furniture
      if (restRef.current) { if (restRef.current.firstPerson) cameraMode.release(); restRef.current = null; }
      if (gestureViewRef.current) { if (gestureViewRef.current.held) cameraMode.release(); gestureViewRef.current = null; }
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
      const carInput = inputManager.sampleInput(true);
      vehicleDriving.step(entering ? { moveX: 0, moveZ: 0 } : carInput, Math.min(rawDelta, 0.125), isPaused);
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

    // A seat at home, chosen on the interaction buttons: sit or lie there (any character: the pose is made in code)
    const restReq = homeRest.take();
    let restSeat: SeatAnchor | null = null;
    if (restReq && !stateMachineRef.current.getIsSeated()) {
      const w = restSpotWorld(restReq, pos.y, pos.x, pos.z);
      if (w) {
        restSeat = { id: 'home:' + restReq.id, position: w.seat, rotationY: w.yaw, label: restReq.label };
        // seen from the room (first person would look at the back of one's own head, or from the heels when lying):
        // the view swings round to the front of the figure, and goes back to first person on getting up
        // a held view is not saved: closing the game while seated still comes back in first person
        const firstPerson = (restRef.current?.firstPerson ?? false) || cameraMode.hold();
        restRef.current = { spot: restReq, seat: restSeat, stand: w.stand, firstPerson };
        playerPlacement.faceCamera(w.yaw + Math.PI - 0.55);
        autoWalk.cancel();
      }
    }

    // 4. Determine contextual action (only actions this character has clips for)
    let requestedAction: ActionIdentifier | null = restSeat ? 'sit' : input.requestedAction || null;
    if (!requestedAction && input.actionRequested) {
      if (stateMachineRef.current.getIsSeated()) {
        requestedAction = 'stand';
      } else if (nearbySeat) {
        requestedAction = 'sit';
      } else {
        requestedAction = 'wave';
      }
    }
    const atHome = restSeat !== null || restRef.current !== null;
    if ((requestedAction === 'sit' || requestedAction === 'stand') && !supportedActions.sit && !atHome) requestedAction = null;
    // gestures are poses made in code (animation/bodyPoses.ts): every character has them; the state machine runs them as 'wave'
    if (requestedAction && GESTURES.includes(requestedAction)) {
      gestureRef.current = requestedAction as Gesture;
      requestedAction = 'wave';
      if (!gestureViewRef.current && !stateMachineRef.current.getIsSeated()) {
        camera.getWorldDirection(camForward);
        gestureViewRef.current = { yaw: Math.atan2(camForward.x, camForward.z), held: cameraMode.hold() };
      }
      if (gestureViewRef.current) playerPlacement.faceCamera(rotationYRef.current + Math.PI - 0.55);
    }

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

    // Walking somewhere on their own (gameplay/autoWalk.ts, e.g. to the taxi's door): any move input takes over
    let autoRun = false;
    if (hasMoveIntent) autoWalk.cancel();
    else if (isPaused) autoWalk.hold(delta * 1000);
    else if (!isSeatedCurrently) {
      const step = autoWalk.step(pos.x, pos.z);
      if (step) { wishDir.set(step.x, 0, step.z); autoRun = step.run; }
    }

    const touchMovement = hasMoveIntent && inputManager.isTouchActive;
    const walkingPace = walkSpeed * (touchMovement ? 1.2 : 1);
    const runningPace = sprintSpeed * (touchMovement ? 1.15 : 1);
    stateMachineRef.current.configureLocomotion(walkingPace, runningPace);
    const maxSpeed = input.isRunning || autoRun ? runningPace : walkingPace;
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
      // Keep each horizontal step within the collider radius, even in a slow frame.
      const slices = Math.max(1, Math.ceil(horizontalSpeed * delta / PLAYER_RADIUS));
      const dx = currentVel.x * delta / slices;
      const dz = currentVel.z * delta / slices;
      let collided = false;
      for (let i = 1; i < slices; i++) {
        pos.x += dx;
        pos.z += dz;
        collided = physicsWorld.resolveObstacleCollision(pos, PLAYER_RADIUS, PLAYER_HEIGHT).collided || collided;
      }
      pos.x += dx;
      pos.z += dz;

      // Ground detection and vertical physics (smooth small kerb/slope steps so running never snaps).
      // Never snap or recover against the fallback y=0 when no world groundSampler is registered yet.
      const hasGround = Boolean(physicsWorld.groundSampler);
      if (hasGround) {
        const groundElevation = physicsWorld.getPlayerGroundHeight(pos.x, pos.z, pos.y);
        const stepDiff = pos.y - groundElevation;
        // just put down (a map pin, a load): the ground under the spot may still be settling as its section streams in
        if (stepDiff > 0.35 && performance.now() < landingUntilRef.current) { pos.y = groundElevation; currentVel.y = 0; isGroundedRef.current = true; }
        else if (stepDiff > 0.35) {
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
          pos.y = THREE.MathUtils.lerp(pos.y, groundElevation, 1 - Math.exp(-24 * delta));
          currentVel.y = 0;
          isGroundedRef.current = true;
        }
      }

      // Resolve obstacle collision with wall sliding
      collided = physicsWorld.resolveObstacleCollision(pos, PLAYER_RADIUS, PLAYER_HEIGHT).collided || collided;

      // Recovery: restore the last safe position if the state is ever invalid
      // (non-finite, fell below the walking surface, or escaped the safe bounds).
      const ground = hasGround ? physicsWorld.getPlayerGroundHeight(pos.x, pos.z, pos.y) : pos.y;
      const invalid = !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z);
      const fell = !invalid && hasGround && pos.y < ground - 1.5;
      const outside = !invalid && hasGround && !physicsWorld.isInsideBounds(pos.x, pos.z, 1.0);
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
      targetSeat: restSeat ?? nearbySeat,
    });

    playbackRateRef.current = smOutput.playbackRate;

    // Align player cleanly to bench when sitting down
    if (smOutput.currentSeat && (smOutput.currentState === 'sit_down' || smOutput.currentState === 'seated_idle')) {
      pos.x = THREE.MathUtils.lerp(pos.x, smOutput.currentSeat.position.x, 1.0 - Math.exp(-8 * delta));
      pos.z = THREE.MathUtils.lerp(pos.z, smOutput.currentSeat.position.z, 1.0 - Math.exp(-8 * delta));
      pos.y = smOutput.currentSeat.position.y;
      // turn the short way round (a heading may be across the ±π seam)
      const turn = smOutput.currentSeat.rotationY - rotationYRef.current;
      rotationYRef.current += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1.0 - Math.exp(-8 * delta));
      currentVel.set(0, 0, 0);
    }

    // At home: back on one's feet beside the furniture (clear of its collider), then done
    const rest = restRef.current;
    if (rest) {
      const k = 1.0 - Math.exp(-8 * delta);
      if (smOutput.currentState === 'stand_up') {
        pos.x = THREE.MathUtils.lerp(pos.x, rest.stand.x, k);
        pos.z = THREE.MathUtils.lerp(pos.z, rest.stand.z, k);
        pos.y = THREE.MathUtils.lerp(pos.y, rest.stand.y, k);
        currentVel.set(0, 0, 0);
      } else if (!smOutput.isSeated) {
        pos.set(rest.stand.x, rest.stand.y, rest.stand.z);
        if (rest.firstPerson) cameraMode.release();
        restRef.current = null;
      }
    }
    // the gesture is over (or walked out of): the view goes back to where it looked before, and to first person if it was
    const gv = gestureViewRef.current;
    if (gv && smOutput.currentState !== 'wave') {
      // back to the view from before, so the stick still means the way the player was going: an instant cut when
      // standing still, a quick swing when walking on out of the gesture (no jump while moving)
      if (hasMoveIntent) playerPlacement.swingCamera(gv.yaw);
      else playerPlacement.faceCamera(gv.yaw);
      if (gv.held) cameraMode.release();
      gestureViewRef.current = null;
    }
    homeRest.setResting(restRef.current && smOutput.isSeated ? restRef.current.spot : null);
    motion.pose = restRef.current && smOutput.isSeated ? restRef.current.spot.pose : smOutput.currentState === 'wave' ? gestureRef.current : null;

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
      isLocalPlayer={!family}
      clothingEnabled={!family}
      gender={gender}
      shirtColor={shirtColor}
      skinTone={skinTone}
      assetId={assetId}
      isSeated={animView.isSeated}
      fade={standingFade}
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
    const gy = physicsWorld.groundSampler ? physicsWorld.getPlayerGroundHeight(p.x, p.z, p.y) : NaN;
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
  // Step before fleet meshes and the camera, regardless of mount order.
  useFrame(step, -1);
  return null;
};

/** Memoised: with stable props it never re-renders from its parent's HUD updates. */
export const LocalPlayer = React.memo(LocalPlayerImpl);
