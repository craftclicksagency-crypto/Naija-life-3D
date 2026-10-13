import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { streetPoint } from './layout';
import { currentRouteStep, testRoute, useTestRoute } from './testRoute';

/**
 * In-world beacon for the active test-route step (ring + soft light column), and
 * the per-frame position check that advances the route.
 */
export const RouteMarkers: React.FC<{ playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ playerRef }) => {
  const route = useTestRoute();
  const step = currentRouteStep(route);
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);

  const position = useMemo(() => {
    if (!step) return null;
    const p = streetPoint(step.s, step.u, step.y + 0.03);
    return [p.x, p.y, p.z] as [number, number, number];
  }, [step]);

  useFrame(({ clock }) => {
    const p = playerRef.current;
    testRoute.update(p.x, p.z);
    if (ring.current) {
      const t = clock.getElapsedTime();
      const pulse = 1 + 0.08 * Math.sin(t * 3);
      ring.current.scale.set(pulse, pulse, 1);
    }
  });

  if (!step || !position) return null;
  return (
    <group ref={group} position={position}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[step.radius - 0.18, step.radius, 48]} />
        <meshBasicMaterial color="#00d67d" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[step.radius - 0.18, 48]} />
        <meshBasicMaterial color="#00d67d" transparent opacity={0.16} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 3.2, 20, 1, true]} />
        <meshBasicMaterial color="#5dffb4" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
};
