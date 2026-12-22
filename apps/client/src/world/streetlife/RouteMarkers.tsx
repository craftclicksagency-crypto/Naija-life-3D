import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { streetPoint } from './layout';
import { currentRouteStep, testRoute, useTestRoute } from './testRoute';
import { groundAt } from './physics';
import { jobObjective, useEconomy, DELIVERY_JOB } from '../../gameplay/demoEconomy';

/** Pulsing ground ring + soft light column at a street-frame point. */
export const Beacon: React.FC<{ s: number; u: number; radius: number; color: string }> = ({ s, u, radius, color }) => {
  const position = useMemo(() => {
    const p = streetPoint(s, u, groundAt(s, u) + 0.03);
    return [p.x, p.y, p.z] as [number, number, number];
  }, [s, u]);
  return <BeaconAt position={position} radius={radius} color={color} />;
};
/** The same marker at a world position. */
export const BeaconAt: React.FC<{ position: [number, number, number]; radius: number; color: string }> = ({ position, radius, color }) => {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const pulse = 1 + 0.08 * Math.sin(clock.getElapsedTime() * 3);
    ring.current.scale.set(pulse, pulse, 1);
  });
  return (
    <group position={position}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius - 0.18, radius, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <circleGeometry args={[radius - 0.18, 48]} />
        <meshBasicMaterial color={color} transparent opacity={0.16} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 3.2, 20, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
};

/** Test-route beacon (green) and the per-frame position check that advances the route. */
export const RouteMarkers = React.memo(function RouteMarkers({ playerRef }: { playerRef: React.MutableRefObject<THREE.Vector3> }) {
  const route = useTestRoute();
  const step = currentRouteStep(route);
  useFrame(() => {
    const p = playerRef.current;
    testRoute.update(p.x, p.z);
  });
  if (!step) return null;
  return <Beacon s={step.s} u={step.u} radius={step.radius} color="#00d67d" />;
});

/** Delivery job beacon (amber) at the current pickup/drop-off. */
export const JobMarkers = React.memo(function JobMarkers() {
  const econ = useEconomy();
  const objective = jobObjective(econ);
  if (!objective?.target) return null;
  return <Beacon s={objective.target.s} u={objective.target.u} radius={DELIVERY_JOB.interactRadius} color="#f5a623" />;
});
