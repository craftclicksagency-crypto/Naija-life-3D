import { useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { REFERENCE_CAMERA, streetPoint } from './layout';

/**
 * Dedicated camera matching the Wuse 2 Street Life reference photo's viewpoint
 * (position, heading, pitch and field of view). Separate from the third-person
 * gameplay camera: mount it instead of ThirdPersonCamera.
 *
 * The reference is 2:1. On other aspect ratios the horizontal field of view is
 * kept (wider screens are not cropped; taller screens see more sky/ground).
 */
export function applyReferenceCamera(camera: THREE.PerspectiveCamera, aspect: number) {
  const { s, u, eyeHeight, yaw, pitch, verticalFov, aspect: refAspect } = REFERENCE_CAMERA;
  streetPoint(s, u, eyeHeight, camera.position);
  camera.rotation.order = 'YXZ';
  camera.rotation.set(pitch, -yaw, 0);
  const hTan = Math.tan(THREE.MathUtils.degToRad(verticalFov / 2)) * refAspect;
  camera.fov = aspect >= refAspect ? verticalFov : THREE.MathUtils.radToDeg(2 * Math.atan(hTan / aspect));
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

export const ReferenceCamera: React.FC = () => {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const size = useThree((st) => st.size);

  useEffect(() => {
    const previousFov = camera.fov;
    return () => {
      camera.fov = previousFov;
      camera.rotation.order = 'XYZ';
      camera.updateProjectionMatrix();
    };
  }, [camera]);

  useFrame(() => applyReferenceCamera(camera, size.width / size.height));
  return null;
};
