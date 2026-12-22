import React, { useEffect, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { traffic } from '../../gameplay/traffic';
import { setListener } from '../../engine/audio/audio';
import { stopAllHorns } from '../../engine/audio/horn';
import { stepEngines, stopAllEngines } from '../../engine/audio/engineSound';
import { runningEngines } from './engineCars';
import { FleetCar } from './FleetCar';

/**
 * AI traffic in the loaded area (gameplay/traffic.ts): stepped every frame and drawn at the collection's levels
 * of detail with a seated driver. Also keeps the sound listener at the camera, so horns fade with distance,
 * and gives every running car near it its engine sound (engineCars.ts).
 * Everything is removed when the area unloads.
 */
const _f = new THREE.Vector3();
export const TrafficLayer: React.FC = () => {
  const v = useSyncExternalStore(traffic.subscribe, traffic.version, traffic.version);
  const cars = React.useMemo(() => traffic.placements(), [v]);
  const { camera } = useThree();
  const view = React.useMemo(() => new THREE.Frustum(), []);
  const clip = React.useMemo(() => new THREE.Matrix4(), []);
  useEffect(() => () => { traffic.clear(); stopAllHorns(); stopAllEngines(); }, []);
  useFrame((_, dt) => {
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    traffic.step(dt, view);
    camera.getWorldDirection(_f);
    setListener(camera.position.x, camera.position.y, camera.position.z, _f.x, _f.y, _f.z);
    stepEngines(dt, camera.position, runningEngines);
  });
  return <group name="traffic">{cars.map((p) => <FleetCar key={p.key} p={p} npcDriver />)}</group>;
};
