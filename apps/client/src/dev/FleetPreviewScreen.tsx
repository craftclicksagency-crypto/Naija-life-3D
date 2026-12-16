import React, { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { fleetCars, fleetRegistration, seatGeometry } from '../world/vehicles/fleet';
import type { VehicleModelSpec } from '../world/vehicles/vehicleAdapter';
import { SeatedFigure } from '../character/SeatedFigure';

/**
 * Dev tool (?fleetPreview[&lod=far][&still][&occupants]): `occupants` seats a driver (hands on the wheel) and a
 * rear passenger in each car, as the game draws them (character/SeatedFigure.tsx).
 * the approved collection in a row, nose toward +Z, each beside
 * a 1.8 m reference post on a y = 0 grid (scale, facing, ground contact). Wheels spin and steer and the
 * steering wheel turns (pivots and axes), unless `still`. Yellow rings mark the measured hubs.
 * window.__fleetCam(id, view) frames one car: 'front' | 'side' | 'rear' | 'top' | 'interior' | 'wheel' | 'overview'.
 */
const SPACING = 3.4;
const q = new URLSearchParams(window.location.search);
const lod = q.get('lod') === 'far' ? 'far' : q.get('lod') === 'mid' ? 'mid' : 'near';
const still = q.has('still');
const occupants = q.has('occupants');
/** &bare: transparent background, no grid, post or hub rings (dealership preview pictures, view 'three_quarter'). */
const bare = q.has('bare');

const Car: React.FC<{ spec: VehicleModelSpec; x: number }> = ({ spec, x }) => {
  const { scene } = useGLTF(lod === 'far' ? spec.files.far! : lod === 'mid' ? spec.files.mid! : spec.files.near);
  const clone = useMemo(() => scene.clone(true), [scene]);
  const parts = useMemo(() => ({ w: ['FL', 'FR', 'RL', 'RR'].map((id) => clone.getObjectByName(`wheel_${id}`)), s: clone.getObjectByName('steering_wheel') }), [clone]);
  const axis = useMemo(() => (spec.steeringWheel ? new THREE.Vector3(...spec.steeringWheel.axis).normalize() : null), [spec]);
  useFrame(({ clock }) => {
    if (still) return;
    const t = clock.elapsedTime, steer = Math.sin(t * 0.8) * 0.5, spin = t * 4;
    const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spin);
    parts.w.forEach((w, i) => { if (!w) return; if (i < 2) w.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -steer).multiply(qx); else w.quaternion.copy(qx); });
    if (parts.s && axis) parts.s.quaternion.setFromAxisAngle(axis, steer * 4);
  });
  const drv = seatGeometry(spec.typeId, 'driver'), rear = seatGeometry(spec.typeId, 'rear_right') ?? seatGeometry(spec.typeId, 'front_passenger');
  return (
    <group position={[x, 0, 0]} name={`car:${spec.typeId}`}>
      <primitive object={clone}>
        {occupants && drv && <SeatedFigure name={`preview-driver-${spec.typeId}`} {...drv} role="driver" wheelAngle={still ? undefined : () => Math.sin(performance.now() / 1250) * 0.9} />}
        {occupants && rear && <SeatedFigure name={`preview-passenger-${spec.typeId}`} {...rear} role="passenger" />}
      </primitive>
      {!bare && <mesh position={[spec.size.width / 2 + 0.35, 0.9, 0]}>
        <boxGeometry args={[0.08, 1.8, 0.08]} />
        <meshStandardMaterial color="#e11d48" />
      </mesh>}
      {!bare && spec.wheels.map((w) => (
        <mesh key={w.id} position={[w.hub[0] + Math.sign(w.hub[0]) * 0.16, w.hub[1], w.hub[2]]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[w.radius, 0.012, 6, 32]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      ))}
    </group>
  );
};

/**
 * &src=<id>&file=<url>&front=+z|-z|+x|-x&len=<m>: the untouched source file in place of the processed car
 * (normalised the same way by its bounds), to tell source defects from processing ones.
 */
const srcId = q.get('src');
const SourceCar: React.FC<{ spec: VehicleModelSpec; x: number }> = ({ spec, x }) => {
  const { scene } = useGLTF(q.get('file')!);
  const obj = useMemo(() => {
    const c = scene.clone(true);
    const yaw = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 }[q.get('front') ?? '+z'] ?? 0;
    const g = new THREE.Group();
    c.rotation.y = yaw;
    g.add(c);
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), size = b.getSize(new THREE.Vector3());
    const s = Number(q.get('len') ?? spec.size.length) / size.z;
    g.scale.setScalar(s);
    g.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(g), ctr = b2.getCenter(new THREE.Vector3());
    g.position.set(-ctr.x, -b2.min.y, -ctr.z);
    return g;
  }, [scene, spec]);
  return <group position={[x, 0, 0]} name={`car:${spec.typeId}`}><primitive object={obj} /></group>;
};

const PreviewEnvironment: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.6;
    return () => { scene.environment = null; env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);
  return null;
};

const CameraRig: React.FC<{ specs: VehicleModelSpec[] }> = ({ specs }) => {
  const { camera, scene } = useThree();
  useEffect(() => {
    const at = (id: string) => { const i = specs.findIndex((s) => s.typeId === id); return { x: (i - (specs.length - 1) / 2) * SPACING, s: specs[i] }; };
    const frame = (id: string, view: string) => {
      // one car at a time (side views would otherwise look through the neighbours)
      for (const s of specs) { const o = scene.getObjectByName(`car:${s.typeId}`); if (o) o.visible = id === 'all' || view === 'overview' || s.typeId === id; }
      if (id === 'all' || view === 'overview') { camera.position.set(0, 4.5, 11); camera.lookAt(0, 0.5, 0); return; }
      const { x, s } = at(id);
      const L = s.size.length;
      const v: Record<string, [number[], number[]]> = {
        front: [[x + 1.2, 1.3, L / 2 + 3.2], [x, 0.6, 0]],
        side: [[x + 6.5, 1.1, 0.2], [x, 0.6, 0]],
        rear: [[x - 1.2, 1.4, -L / 2 - 3.4], [x, 0.6, 0]],
        top: [[x, 7, 0.01], [x, 0, 0]],
        interior: [[x + s.eye[0], s.eye[1], s.eye[2]], [x + s.eye[0], s.eye[1] - 0.1, s.eye[2] + 2]],
        wheel: [[x + s.size.width / 2 + 1.4, 0.5, s.wheels[0].hub[2] + 0.6], [x + s.wheels[0].hub[0], s.wheels[0].hub[1], s.wheels[0].hub[2]]],
        // the driver seen through the open side window (occupants), and the cabin from the back seat
        driver: [[x + s.size.width / 2 + 1.1, 1.15, s.seats[0].local[2] + 0.4], [x + s.seats[0].local[0], 0.8, s.seats[0].local[2] + 0.2]],
        // the dealership picture's angle: front left, slightly above
        three_quarter: [[x + s.size.width / 2 + 3.2, 1.9, L / 2 + 3.4], [x, 0.55, 0.15]],
        cabin: [[x - 0.1, s.size.height - 0.25, s.seats[0].local[2] - 1.25], [x + 0.2, 0.75, s.seats[0].local[2] + 1.2]],
      };
      const [p, t] = v[view] ?? v.side;
      camera.position.set(p[0], p[1], p[2]);
      camera.lookAt(t[0], t[1], t[2]);
      (camera as THREE.PerspectiveCamera).near = view === 'interior' ? 0.05 : 0.1;
      camera.updateProjectionMatrix();
    };
    (window as unknown as { __fleetCam: unknown }).__fleetCam = frame;
    frame('all', 'overview');
  }, [camera, scene, specs]);
  return null;
};

export const FleetPreviewScreen: React.FC = () => {
  const specs = fleetCars();
  return (
    <div style={{ position: 'fixed', inset: 0, background: bare ? 'transparent' : '#9fb3c8' }}>
      <Canvas camera={{ fov: 50 }} shadows gl={{ preserveDrawingBuffer: true }}>
        {!bare && <color attach="background" args={['#b9c7d6']} />}
        <hemisphereLight args={['#ffffff', '#8a7d68', 0.9]} />
        <directionalLight position={[6, 10, 6]} intensity={1.6} castShadow />
        <PreviewEnvironment />
        {!bare && <Grid args={[40, 40]} cellSize={0.5} sectionSize={1} position={[0, 0, 0]} infiniteGrid fadeDistance={45} />}
        <Suspense fallback={null}>
          {specs.map((s, i) => (s.typeId === srcId ? <SourceCar key={s.typeId} spec={s} x={(i - (specs.length - 1) / 2) * SPACING} /> : <Car key={s.typeId} spec={s} x={(i - (specs.length - 1) / 2) * SPACING} />))}
        </Suspense>
        <CameraRig specs={specs} />
      </Canvas>
      <pre data-testid="fleet-registration" style={{ position: 'absolute', left: 8, top: 8, margin: 0, font: '11px monospace', color: '#0f172a', background: 'rgba(255,255,255,0.8)', padding: 6, borderRadius: 6 }}>
        {Object.entries(fleetRegistration).map(([id, r]) => `${id}: ${r.ok ? 'registered' : 'REFUSED ' + r.errors.join('; ')}`).join('\n')}
      </pre>
    </div>
  );
};
