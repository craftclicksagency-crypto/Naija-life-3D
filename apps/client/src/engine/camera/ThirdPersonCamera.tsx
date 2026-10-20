import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { inputManager } from '../input/InputManager';
import { physicsWorld } from '../physics/collision';

/** Exterior camera around an occupied vehicle (orbit and zoom still work). */
export interface VehicleCameraView {
  target: { x: number; y: number; z: number };
  distance: number;
  /** Vehicle heading (world yaw, nose direction) — the camera starts behind it. */
  heading: number;
}

interface ThirdPersonCameraProps {
  /** Followed point, read every frame (pass a vector that is updated in place, e.g. the player's motion position). */
  targetPosition: THREE.Vector3;
  resetSignal?: number;
  vehicleView?: VehicleCameraView | null;
}

const WALK_DISTANCE = { def: 4.8, min: 2.2, max: 8.0 };
const VEHICLE_DISTANCE = { min: 4.5, max: 10 };

const ThirdPersonCameraImpl: React.FC<ThirdPersonCameraProps> = ({ targetPosition, resetSignal, vehicleView = null }) => {
  const { camera } = useThree();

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

  useFrame((_, delta) => {
    // 0. Reset camera orientation if reset triggered
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetRef.current)) {
      sphericalRef.current.yaw = 0;
      sphericalRef.current.pitch = 0.28;
      sphericalRef.current.distance = 4.8;
      lastResetRef.current = resetSignal;
    }

    const spherical = sphericalRef.current;
    if (vehicleView !== lastVehicle.current) {
      if (vehicleView && !lastVehicle.current) {
        // Entering: start behind the car at the vehicle distance.
        walkDistance.current = spherical.distance;
        spherical.distance = vehicleView.distance;
        spherical.yaw = vehicleView.heading + Math.PI;
        spherical.pitch = 0.32;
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
    spherical.pitch = THREE.MathUtils.clamp(
      spherical.pitch + pitchDelta,
      -0.1, // Minimum pitch (slight low angle)
      1.25 // Maximum pitch (~72 degrees high angle)
    );

    spherical.distance = THREE.MathUtils.clamp(spherical.distance + zoomDelta, zoomLimits.min, zoomLimits.max);

    // 2. Smoothly follow the player (chest height ~1.3 m) or the occupied vehicle
    if (vehicleView) targetOffset.set(vehicleView.target.x, vehicleView.target.y, vehicleView.target.z);
    else targetOffset.set(targetPosition.x, targetPosition.y + 1.3, targetPosition.z);

    // Frame-rate-independent exponential damping
    const followFactor = 1.0 - Math.exp(-12 * delta);
    smoothedLookTarget.current.lerp(targetOffset, followFactor);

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
      Math.max(0.4, smoothedLookTarget.current.y + offsetY), // Prevent camera going below ground
      smoothedLookTarget.current.z + offsetZ
    );

    // 3b. Obstruction: pull the camera in front of walls, fences and buildings between
    // the player and the desired eye position (never closer than the near clip margin).
    rayDir.current.subVectors(desiredCamPos.current, smoothedLookTarget.current);
    const wanted = rayDir.current.length();
    if (wanted > 0.001) {
      rayDir.current.divideScalar(wanted);
      const hit = physicsWorld.raycast(smoothedLookTarget.current, rayDir.current, wanted);
      if (hit < wanted) {
        // Keep ≥ 0.35 m in front of the wall, clear of the 0.2 m near plane.
        const safe = Math.max(0.35, hit - 0.35);
        desiredCamPos.current.copy(smoothedLookTarget.current).addScaledVector(rayDir.current, safe);
        // Pushed in close: rise over the shoulder so the character doesn't fill the screen.
        desiredCamPos.current.y += Math.max(0, 1.8 - safe) * 1.1;
      }
    }

    // 3c. Indoors: keep the eye under the ceiling.
    const ceiling = physicsWorld.ceilingAt(smoothedLookTarget.current.x, smoothedLookTarget.current.z);
    if (Number.isFinite(ceiling)) desiredCamPos.current.y = Math.min(desiredCamPos.current.y, ceiling - 0.3);

    // 4. Smooth camera motion (snap inward quickly when obstructed, ease back out)
    const obstructed = camera.position.distanceTo(smoothedLookTarget.current) > desiredCamPos.current.distanceTo(smoothedLookTarget.current) + 0.05;
    const camFactor = 1.0 - Math.exp(-(obstructed ? 30 : 14) * delta);
    camera.position.lerp(desiredCamPos.current, camFactor);

    // 5. Look at the smoothed target
    camera.lookAt(smoothedLookTarget.current);
  });

  return null;
};

/** Memoised: re-renders only when its props change (the target is read every frame). */
export const ThirdPersonCamera = React.memo(ThirdPersonCameraImpl);
