import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { inputManager } from '../input/InputManager';
import { physicsWorld } from '../physics/collision';
import { cameraMode } from './cameraMode';
import { localPlayerMotion } from '../playerMotion';
import { boarding } from '../../gameplay/boarding';
import { playerPlacement } from '../playerPlacement';

/** Exterior camera around an occupied vehicle (orbit and zoom still work). */
export interface VehicleCameraView {
  target: { x: number; y: number; z: number };
  distance: number;
  /** Vehicle heading (world yaw, nose direction) — the camera starts behind it. */
  heading: number;
  /**
   * Live values updated in place every frame while driven (the occupancy record): the heading and, for
   * cars with a measured cabin, the seated eye position used by the first-person view.
   */
  live?: { heading: number; speed?: number; eye?: { x: number; y: number; z: number } | null };
}

interface ThirdPersonCameraProps {
  bodyScale?: number;
  /** Followed point, read every frame (pass a vector that is updated in place, e.g. the player's motion position). */
  targetPosition: THREE.Vector3;
  resetSignal?: number;
  vehicleView?: VehicleCameraView | null;
  /** Player heading after a reset (default π, the spawn heading); the view faces it. */
  resetYaw?: number;
  /** Keep the current pitch on reset (road transitions between areas). */
  keepPitchOnReset?: boolean;
}

const WALK_DISTANCE = { def: 4.8, min: 2.2, max: 8.0 };
/** First person: eye height above the feet (1.8 m character), seated eye height, look limits. */
const EYE_HEIGHT = 1.62, EYE_SEATED = 1.15, FP_PITCH = { min: -1.2, max: 1.3 };
const VEHICLE_DISTANCE = { min: 4.5, max: 10 };

const ThirdPersonCameraImpl: React.FC<ThirdPersonCameraProps> = ({ bodyScale = 1, targetPosition, resetSignal, vehicleView = null, resetYaw = Math.PI, keepPitchOnReset = false }) => {
  const { camera } = useThree();

  const normalNear = useRef(camera.near);
  const setNear = (near: number) => {
    if (camera.near === near) return;
    camera.near = near;
    camera.updateProjectionMatrix();
  };
  React.useEffect(() => () => {
    camera.near = normalNear.current;
    camera.updateProjectionMatrix();
  }, [camera]);

  // Spherical camera coordinates
  const sphericalRef = useRef({
    distance: 4.8,
    yaw: 0, // Radians
    pitch: 0.28, // Radians (~16 degrees elevation)
  });

  const lastResetRef = useRef(resetSignal);
  const smoothedLookTarget = useRef(new THREE.Vector3(0, 1.3, 0));
  const desiredCamPos = useRef(new THREE.Vector3());
  const rayDir = useRef(new THREE.Vector3());
  const targetOffset = useRef(new THREE.Vector3()).current;
  // Switching between walking and vehicle views: remember the walking distance.
  const lastVehicle = useRef<VehicleCameraView | null>(null);
  const walkDistance = useRef(WALK_DISTANCE.def);
  const eyeY = useRef<number | null>(null);
  /** First person in a car: where you look relative to the car (yaw, pitch). */
  const carLook = useRef<{ yaw: number; pitch: number } | null>(null);
  const fpDir = useRef(new THREE.Vector3()).current;
  /** When the player last looked around (the chase view waits a moment after). */
  const lastLook = useRef(0);
  /** Smoothed effective boom distance (prevents raycast pull-in/out jitter while driving). */
  const smoothedDist = useRef(WALK_DISTANCE.def);

  useFrame((_, rawDelta) => {
    // Clamp delta so frame spikes never snap or shake the chase camera.
    const delta = Math.min(rawDelta, vehicleView ? 0.125 : 0.05);
    // 0. Reset camera orientation if reset triggered
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetRef.current)) {
      sphericalRef.current.yaw = resetYaw - Math.PI; // yaw 0 faces a player heading of π
      if (!keepPitchOnReset) sphericalRef.current.pitch = cameraMode.get() === 'first' ? 0.05 : 0.28; // first person: eyes level
      sphericalRef.current.distance = 4.8;
      lastResetRef.current = resetSignal;
    }

    const spherical = sphericalRef.current;
    // a placement that asked for it (entering or leaving a building): straight behind the player, no swing
    const snapYaw = vehicleView ? null : playerPlacement.takeCameraYaw();
    if (snapYaw !== null) spherical.yaw = snapYaw - Math.PI;
    if (vehicleView !== lastVehicle.current) {
      if (vehicleView && !lastVehicle.current) {
        // Entering: start behind the car at the vehicle distance.
        walkDistance.current = spherical.distance;
        spherical.distance = Math.max(8.3, vehicleView.distance + 1.2);
        spherical.yaw = vehicleView.heading + Math.PI;
        spherical.pitch = 0.39;
      } else if (!vehicleView && lastVehicle.current) {
        // Leaving: back to the walking distance.
        spherical.distance = walkDistance.current;
        spherical.pitch = 0.28;
      }
      lastVehicle.current = vehicleView;
    }
    const zoomLimits = vehicleView ? VEHICLE_DISTANCE : WALK_DISTANCE;

    // 1. Ingest input deltas
    const { yawDelta, pitchDelta, zoomDelta } = inputManager.consumeCameraDelta();

    spherical.yaw -= yawDelta;
    // an eased turn (playerPlacement.swingCamera): dragging the view, or a vehicle, ends it
    const swingTo = playerPlacement.cameraSwing();
    if (swingTo !== null) {
      const err = Math.atan2(Math.sin(swingTo - Math.PI - spherical.yaw), Math.cos(swingTo - Math.PI - spherical.yaw));
      if (vehicleView || yawDelta !== 0 || Math.abs(err) < 0.01) playerPlacement.endCameraSwing();
      else spherical.yaw += err * (1 - Math.exp(-10 * delta));
    }
    // Chase view while driving: the camera eases round behind the car (ahead of it when reversing, to
    // see where it goes), more firmly the faster it goes; looking around pauses this for a moment.
    const now = performance.now();
    if (yawDelta !== 0 || pitchDelta !== 0) lastLook.current = now;
    const live = vehicleView?.live;
    if (live && cameraMode.get() !== 'first' && now - lastLook.current > 850 && Math.abs(live.speed ?? 0) > 1) {
      const behind = live.heading + ((live.speed ?? 0) < -1 ? 0 : Math.PI);
      const err = Math.atan2(Math.sin(behind - spherical.yaw), Math.cos(behind - spherical.yaw));
      spherical.yaw += err * (1 - Math.exp(-Math.min(8, 4 + 0.22 * Math.abs(live.speed ?? 0)) * delta));
    }
    // First person in a car with a measured cabin: the seated eye, looking along the car (look around
    // with drag / mouse, relative to the car, limited to what you can see from a seat). During the
    // boarding transition, stay on the third-person exterior camera so the player sees getting in.
    const carEye = cameraMode.get() === 'first' && !boarding.entering() ? vehicleView?.live?.eye : null;
    if (!vehicleView || carEye) setNear(normalNear.current);
    if (carEye && vehicleView?.live) {
      const look = (carLook.current ??= { yaw: 0, pitch: -0.06 });
      look.yaw = THREE.MathUtils.clamp(look.yaw - yawDelta, -2.2, 2.2);
      look.pitch = THREE.MathUtils.clamp(look.pitch + pitchDelta, -0.7, 0.6);
      const Y = vehicleView.live.heading + look.yaw, cp = Math.cos(look.pitch);
      camera.position.set(carEye.x, carEye.y, carEye.z);
      fpDir.set(Math.sin(Y) * cp, -Math.sin(look.pitch), Math.cos(Y) * cp);
      camera.lookAt(carEye.x + fpDir.x, carEye.y + fpDir.y, carEye.z + fpDir.z);
      smoothedLookTarget.current.set(vehicleView.target.x, vehicleView.target.y, vehicleView.target.z);
      return;
    }
    carLook.current = null;
    // First person (walking only; a vehicle without a cabin view uses the exterior view): eye level, same yaw/pitch.
    const firstPerson = cameraMode.get() === 'first' && !vehicleView;
    spherical.pitch = firstPerson
      ? THREE.MathUtils.clamp(spherical.pitch + pitchDelta, FP_PITCH.min, FP_PITCH.max)
      : THREE.MathUtils.clamp(
          spherical.pitch + pitchDelta,
          -0.1, // Minimum pitch (slight low angle)
          1.25 // Maximum pitch (~72 degrees high angle)
        );

    if (firstPerson) {
      // Eye at head height (kerbs and steps are smoothed), looking along the reverse of the orbit
      // offset, so switching views keeps the direction. The character is hidden in this mode
      // (LocalPlayer), so no head or hair blocks the view; the body keeps walls ≥ 0.35 m away
      // (beyond the 0.2 m near plane), and indoors the eye stays under the ceiling.
      const eyeTarget = targetPosition.y + (localPlayerMotion.isSeated ? EYE_SEATED : EYE_HEIGHT) * bodyScale;
      eyeY.current = eyeY.current === null || Math.abs(eyeY.current - eyeTarget) > 1.5 ? eyeTarget : THREE.MathUtils.lerp(eyeY.current, eyeTarget, 1 - Math.exp(-14 * delta));
      let y = eyeY.current;
      const ceil = physicsWorld.ceilingAt(targetPosition.x, targetPosition.z);
      if (Number.isFinite(ceil)) y = Math.min(y, ceil - 0.15);
      camera.position.set(targetPosition.x, y, targetPosition.z);
      const cp = Math.cos(spherical.pitch);
      fpDir.set(-Math.sin(spherical.yaw) * cp, -Math.sin(spherical.pitch), -Math.cos(spherical.yaw) * cp);
      camera.lookAt(camera.position.x + fpDir.x, camera.position.y + fpDir.y, camera.position.z + fpDir.z);
      // keep the third-person follow point current, so switching back is smooth
      smoothedLookTarget.current.set(targetPosition.x, targetPosition.y + 1.3 * bodyScale, targetPosition.z);
      return;
    }
    eyeY.current = null;
    if (spherical.pitch < -0.1) spherical.pitch = -0.1;

    spherical.distance = THREE.MathUtils.clamp(spherical.distance + zoomDelta, zoomLimits.min, zoomLimits.max);

    // 2. Smoothly follow the player (chest height ~1.3 m) or the occupied vehicle
    if (vehicleView) targetOffset.set(vehicleView.target.x, vehicleView.target.y, vehicleView.target.z);
    else if (localPlayerMotion.pose === 'sit') targetOffset.set(targetPosition.x, targetPosition.y + 0.5, targetPosition.z); // seated at home: the chest, above the seat
    else if (localPlayerMotion.pose === 'lie') {
      // lying at home (the position is the heels): the middle of the body
      const yaw = localPlayerMotion.rotationY;
      targetOffset.set(targetPosition.x - Math.sin(yaw) * 0.85, targetPosition.y + 0.3, targetPosition.z - Math.cos(yaw) * 0.85);
    } else targetOffset.set(targetPosition.x, targetPosition.y + 1.3, targetPosition.z);

    // Frame-rate-independent exponential damping (tighter in vehicles to eliminate rubber-band shake)
    const followRate = vehicleView ? 24 : 16;
    const followFactor = 1.0 - Math.exp(-followRate * delta);
    if (smoothedLookTarget.current.distanceToSquared(targetOffset) > 100) {
      smoothedLookTarget.current.copy(targetOffset);
    } else {
      smoothedLookTarget.current.lerp(targetOffset, followFactor);
    }
    if (snapYaw !== null) smoothedLookTarget.current.copy(targetOffset);

    // Match the rendered chassis exactly on the road plane. Only damp suspension height.
    if (vehicleView) {
      smoothedLookTarget.current.x = targetOffset.x;
      smoothedLookTarget.current.z = targetOffset.z;
    }

    // 3. Compute camera eye position from spherical coordinates
    const cosPitch = Math.cos(spherical.pitch);
    const sinPitch = Math.sin(spherical.pitch);
    const sinYaw = Math.sin(spherical.yaw);
    const cosYaw = Math.cos(spherical.yaw);

    const offsetX = spherical.distance * cosPitch * sinYaw;
    const offsetY = spherical.distance * sinPitch;
    const offsetZ = spherical.distance * cosPitch * cosYaw;

    desiredCamPos.current.set(
      smoothedLookTarget.current.x + offsetX,
      // Prevent camera going below ground (terrain worlds provide a floor; otherwise the original 0.4 m)
      Math.max(physicsWorld.cameraFloor ? physicsWorld.cameraFloor(smoothedLookTarget.current.x + offsetX, smoothedLookTarget.current.z + offsetZ) : 0.4, smoothedLookTarget.current.y + offsetY),
      smoothedLookTarget.current.z + offsetZ
    );

    // 3b. Obstruction: pull the camera in front of walls, fences and buildings between
    // the player and the desired eye position (smoothed boom distance avoids rapid pull-in/out shake).
    rayDir.current.subVectors(desiredCamPos.current, smoothedLookTarget.current);
    const wanted = rayDir.current.length();
    let targetDist = wanted;
    if (wanted > 0.001) {
      rayDir.current.divideScalar(wanted);
      const hit = physicsWorld.raycast(smoothedLookTarget.current, rayDir.current, wanted);
      if (hit < wanted) {
        targetDist = Math.max(0.35, hit - 0.35);
      }
      if (snapYaw !== null) smoothedDist.current = targetDist;
      const pullingIn = targetDist < smoothedDist.current;
      const distRate = pullingIn ? 24 : 10;
      smoothedDist.current = THREE.MathUtils.lerp(smoothedDist.current, targetDist, 1 - Math.exp(-distRate * delta));
      desiredCamPos.current.copy(smoothedLookTarget.current).addScaledVector(rayDir.current, smoothedDist.current);
      if (smoothedDist.current < 1.8) {
        desiredCamPos.current.y += (1.8 - smoothedDist.current) * 1.1;
      }
    }

    // 3c. Indoors: keep the eye under the ceiling.
    const ceiling = physicsWorld.ceilingAt(smoothedLookTarget.current.x, smoothedLookTarget.current.z);
    if (Number.isFinite(ceiling)) desiredCamPos.current.y = Math.min(desiredCamPos.current.y, ceiling - 0.3);

    // 4. Single-stage smooth placement (eliminates double-lag shake when moving fast in a vehicle)
    if (vehicleView) {
      camera.position.copy(desiredCamPos.current);
      // Clip foliage and thin poles between the chase camera and rear bumper.
      // Keep the whole vehicle when a wall shortens the boom or the user zooms.
      const clearance = Math.max(3.2, vehicleView.distance / 2);
      const depth = camera.position.distanceTo(smoothedLookTarget.current);
      setNear(Math.max(normalNear.current, Math.floor((depth - clearance) * 10) / 10));
    } else {
      const camFactor = 1.0 - Math.exp(-18 * delta);
      if (snapYaw !== null) camera.position.copy(desiredCamPos.current);
      else camera.position.lerp(desiredCamPos.current, camFactor);
    }

    // 5. Look at the smoothed target
    if (vehicleView) {
      // Aim beyond the roof to leave the approaching road visible above the car.
      const lead = Math.min(3.6, 1.9 + Math.abs(live?.speed ?? 0) * 0.09, smoothedDist.current * 0.42);
      const t = smoothedLookTarget.current;
      camera.lookAt(t.x - sinYaw * lead, t.y + 0.38, t.z - cosYaw * lead);
    } else camera.lookAt(smoothedLookTarget.current);
  });

  return null;
};

/** Memoised: re-renders only when its props change (the target is read every frame). */
export const ThirdPersonCamera = React.memo(ThirdPersonCameraImpl);
