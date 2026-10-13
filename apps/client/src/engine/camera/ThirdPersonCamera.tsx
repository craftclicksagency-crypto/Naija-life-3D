import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { inputManager } from '../input/InputManager';
import { physicsWorld } from '../physics/collision';

interface ThirdPersonCameraProps {
  targetPosition: THREE.Vector3;
  resetSignal?: number;
}

export const ThirdPersonCamera: React.FC<ThirdPersonCameraProps> = ({ targetPosition, resetSignal }) => {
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

  useFrame((_, delta) => {
    // 0. Reset camera orientation if reset triggered
    if (inputManager.resetRequested || (resetSignal !== undefined && resetSignal !== lastResetRef.current)) {
      sphericalRef.current.yaw = 0;
      sphericalRef.current.pitch = 0.28;
      sphericalRef.current.distance = 4.8;
      lastResetRef.current = resetSignal;
    }

    // 1. Ingest input deltas
    const { yawDelta, pitchDelta, zoomDelta } = inputManager.consumeCameraDelta();

    const spherical = sphericalRef.current;
    spherical.yaw -= yawDelta;
    spherical.pitch = THREE.MathUtils.clamp(
      spherical.pitch + pitchDelta,
      -0.1, // Minimum pitch (slight low angle)
      1.25 // Maximum pitch (~72 degrees high angle)
    );

    spherical.distance = THREE.MathUtils.clamp(
      spherical.distance + zoomDelta,
      2.2, // Closest zoom
      8.0 // Farthest zoom
    );

    // 2. Smoothly follow target position (chest height offset ~1.3m)
    const targetOffset = new THREE.Vector3(
      targetPosition.x,
      targetPosition.y + 1.3,
      targetPosition.z
    );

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
        // Stay out of the character's body (≥ 0.8 m) but always short of the wall.
        const safe = Math.min(hit - 0.08, Math.max(0.8, hit - 0.3));
        desiredCamPos.current.copy(smoothedLookTarget.current).addScaledVector(rayDir.current, safe);
        // Pushed in close: rise over the shoulder so the character doesn't fill the screen.
        desiredCamPos.current.y += Math.max(0, 1.8 - safe) * 1.1;
      }
    }

    // 4. Smooth camera motion (snap inward quickly when obstructed, ease back out)
    const obstructed = camera.position.distanceTo(smoothedLookTarget.current) > desiredCamPos.current.distanceTo(smoothedLookTarget.current) + 0.05;
    const camFactor = 1.0 - Math.exp(-(obstructed ? 30 : 14) * delta);
    camera.position.lerp(desiredCamPos.current, camFactor);

    // 5. Look at the smoothed target
    camera.lookAt(smoothedLookTarget.current);
  });

  return null;
};
