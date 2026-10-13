import React, { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { VEHICLE_TYPES, type VehicleTypeId } from '../world/vehicles/vehicleRegistry';

/**
 * Dev tool (?vehiclePreview[&lod=far]): every processed vehicle in a row, nose toward
 * +Z (the camera), each beside a 1.8 m reference post, on a y = 0 grid to check scale,
 * facing and wheel-to-ground contact. window.__vehicleCam(id, view) frames one car:
 * view = 'front' | 'side' | 'rear' | 'top' | 'interior' | 'overview'.
 */
const SPACING = 3.2;
const lod = new URLSearchParams(window.location.search).get('lod') === 'far' ? 'far' : 'near';

const Car: React.FC<{ id: VehicleTypeId; x: number }> = ({ id, x }) => {
  const def = VEHICLE_TYPES[id];
  const { scene } = useGLTF(lod === 'far' ? def.farUrl : def.nearUrl);
  const clone = useMemo(() => scene.clone(true), [scene]);
  return (
    <group position={[x, 0, 0]} name={`car:${id}`}>
      <primitive object={clone} />
      <mesh position={[def.size.width / 2 + 0.35, 0.9, 0]}>
        <boxGeometry args={[0.08, 1.8, 0.08]} />
        <meshStandardMaterial color="#e11d48" />
      </mesh>
    </group>
  );
};

/** Neutral reflections like the game's PMREM environment (metallic paint looks black without one). */
const PreviewEnvironment: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

const CameraRig: React.FC = () => {
  const { camera, gl, scene, invalidate } = useThree();
  useEffect(() => {
    const ids = Object.keys(VEHICLE_TYPES) as VehicleTypeId[];
    const frame = (id: VehicleTypeId | 'all', view: string) => {
      const i = id === 'all' ? (ids.length - 1) / 2 : ids.indexOf(id);
      const x = i * SPACING;
      const d = id === 'all' ? undefined : VEHICLE_TYPES[id].size;
      const L = d?.length ?? 5;
      const views: Record<string, [number, number, number, number, number, number]> = {
        overview: [x, 7, 20, x, 0.6, 0],
        front: [x + 2.2, 1.3, L / 2 + 4.5, x, 0.6, 0],
        rear: [x - 2.2, 1.3, -L / 2 - 4.5, x, 0.6, 0],
        side: [x + 6.5, 0.9, 0, x, 0.6, 0],
        top: [x, 9, 0.01, x, 0, 0],
        interior: [x + 0.25, 1.15, -0.1, x + 0.25, 0.9, L / 2],
        // Front seats, looking at the dashboard (+X is the car's left side).
        seatLeft: [x + 0.37, 1.12, -0.05, x + 0.37, 0.8, L / 2],
        seatRight: [x - 0.37, 1.12, -0.05, x - 0.37, 0.8, L / 2],
      };
      const v = views[view] ?? views.overview;
      // Single-car views hide the neighbours (side cameras would otherwise sit inside them).
      scene.traverse((o) => {
        if (o.name.startsWith('car:')) o.visible = id === 'all' || view === 'overview' || o.name === `car:${id}`;
      });
      camera.position.set(v[0], v[1], v[2]);
      camera.lookAt(v[3], v[4], v[5]);
      (camera as THREE.PerspectiveCamera).updateProjectionMatrix();
      gl.render(scene, camera);
      invalidate();
      return { id, view, info: id === 'all' ? null : VEHICLE_TYPES[id as VehicleTypeId].size };
    };
    (window as unknown as { __vehicleCam: typeof frame }).__vehicleCam = frame;
    frame('all', 'overview');
  }, [camera, gl, scene, invalidate]);
  return null;
};

export const VehiclePreviewScreen: React.FC = () => {
  const ids = Object.keys(VEHICLE_TYPES) as VehicleTypeId[];
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#9fb3c8' }}>
      <div style={{ position: 'absolute', top: 8, left: 8, zIndex: 2, color: '#0b1118', font: '600 12px system-ui', background: 'rgba(255,255,255,0.8)', padding: '4px 8px', borderRadius: 6 }}>
        Vehicle preview · {lod} models · red post = 1.8 m · nose toward camera (+Z) · left→right: {ids.join(', ')}
      </div>
      <Canvas camera={{ fov: 40, near: 0.05, far: 200 }} gl={{ preserveDrawingBuffer: true }} shadows>
        <color attach="background" args={['#9fb3c8']} />
        <hemisphereLight args={['#ffffff', '#55606a', 1.1]} />
        <directionalLight position={[8, 12, 10]} intensity={2.2} castShadow />
        <Grid position={[0, 0.001, 0]} args={[80, 30]} cellSize={0.5} sectionSize={2.5} cellColor="#6b7a89" sectionColor="#334155" infiniteGrid fadeDistance={60} />
        <Suspense fallback={null}>
          {ids.map((id, i) => (
            <Car key={id} id={id} x={i * SPACING} />
          ))}
        </Suspense>
        <PreviewEnvironment />
        <CameraRig />
      </Canvas>
    </div>
  );
};
