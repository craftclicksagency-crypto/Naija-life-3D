import React, { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import basisTranscoderJs from 'three/examples/jsm/libs/basis/basis_transcoder.js?url';
import { fleetCars, fleetRegistration, seatGeometry } from '../world/vehicles/fleet';
import type { VehicleModelSpec } from '../world/vehicles/vehicleAdapter';
import { SeatedFigure } from '../character/SeatedFigure';
import { FleetBenchScreen } from './FleetBenchScreen';

/**
 * Dev tool (?fleetPreview[&lod=far][&still][&occupants]): `occupants` seats a driver (hands on the wheel) and a
 * rear passenger in each car, as the game draws them (character/SeatedFigure.tsx).
 * the approved collection in a row, nose toward +Z, each beside
 * a 1.8 m reference post on a y = 0 grid (scale, facing, ground contact). Wheels spin and steer and the
 * steering wheel turns (pivots and axes), unless `still`. Yellow rings mark the measured hubs.
 * window.__fleetCam(id, view) frames one car: 'front' | 'side' | 'other_side' | 'rear' | 'top' | 'interior' | 'wheel' | 'overview'.
 * window.__fleetLook(id, [x, y, z], [x, y, z]) places the camera freely in that car's own frame (close-ups of a badge).
 * &plain: every surface in plain grey, without its textures, so shapes raised in the mesh itself (badges, lettering)
 * can be told from printed ones (vehicle audit, 17 Dec 2026).
 * &lod=lod0…lod3: the optimisation levels (F08.2-A) in place of near/far; &only=id,id: just those cars, for a side-by-side
 * comparison under the same camera and lights (cars without that level fall back to their near model); with &only,
 * &suffix=_x loads <id>_lodN_x.glb (trial builds).
 */
const SPACING = 3.4;
const q = new URLSearchParams(window.location.search);
const lodParam = q.get('lod') ?? '';
const lod = lodParam === 'far' ? 'far' : lodParam === 'mid' ? 'mid' : /^lod[0-3]$/.test(lodParam) ? lodParam : 'near';
const only = q.get('only')?.split(',') ?? null;
const still = q.has('still');
const occupants = q.has('occupants');
/** &bare: transparent background, no grid, post or hub rings (dealership preview pictures, view 'three_quarter'). */
const bare = q.has('bare');
const plain = q.has('plain');
/**
 * KTX2 evaluation (F08.2-A.1, 18 Dec 2026): trial files whose name contains _ktx (tools/asset-pipeline/compare-ktx2.mjs)
 * are read with three's own Basis transcoder, served from node_modules by the dev server (works offline). The game
 * itself does not load KTX2. window.__timeGlb(url) loads a file afresh, uploads every texture, and returns the time.
 */
let ktx2: KTX2Loader | null = null;
const ktx2For = (gl: THREE.WebGLRenderer) => {
  if (!ktx2) ktx2 = new KTX2Loader().setTranscoderPath(basisTranscoderJs.replace(/basis_transcoder\.js.*$/, '')).detectSupport(gl);
  return ktx2;
};
const plainMaterial = new THREE.MeshStandardMaterial({ color: '#b8b8b8', roughness: 0.55, metalness: 0 });
/**
 * &rig (VR01, 17 Dec 2026): the rig anchors drawn on each car, for checking a vehicle against the rigging standard
 * (docs/assets/vehicle-rigging-vr01.md): collision box (white wireframe), seats (blue), door access points with their
 * reach (green), exit spots (orange), first-person eye (magenta). &xray: the body at 30 % opacity, so seated figures
 * (&occupants) can be checked for head room, hands and feet inside a closed body.
 */
const rig = q.has('rig');
const xray = q.has('xray');

const RigOverlay: React.FC<{ spec: VehicleModelSpec }> = ({ spec }) => {
  const c = spec.collision;
  return (
    <group name={`rig:${spec.typeId}`}>
      <mesh position={[0, c.height / 2, 0]}>
        <boxGeometry args={[c.width, c.height, c.length]} />
        <meshBasicMaterial color="#ffffff" wireframe />
      </mesh>
      {spec.seats.map((s) => (
        <mesh key={s.id} position={s.local}><sphereGeometry args={[0.07, 12, 8]} /><meshBasicMaterial color="#2563eb" depthTest={false} /></mesh>
      ))}
      {spec.access.map((a) => (
        <group key={a.id} position={[a.local[0], 0.02, a.local[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.16, 20]} /><meshBasicMaterial color="#16a34a" /></mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[a.reach - 0.02, a.reach, 48]} /><meshBasicMaterial color="#16a34a" transparent opacity={0.5} /></mesh>
        </group>
      ))}
      {spec.exits.map((e) => (
        <mesh key={e.id} position={[e.local[0], 0.03, e.local[1]]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.1, 0.18, 20]} /><meshBasicMaterial color="#f97316" /></mesh>
      ))}
      <mesh position={spec.eye}><sphereGeometry args={[0.045, 10, 8]} /><meshBasicMaterial color="#d946ef" depthTest={false} /></mesh>
    </group>
  );
};

const Car: React.FC<{ spec: VehicleModelSpec; x: number }> = ({ spec, x }) => {
  const trial = only && q.get('suffix') ? `/models/vehicles/collection/${spec.typeId}_${lod}${q.get('suffix')}.glb` : null;
  const level = lod.startsWith('lod') ? trial ?? spec.files.lods?.[Number(lod[3])] ?? (only ? `/models/vehicles/collection/${spec.typeId}_${lod}.glb` : null) : null;
  const gl = useThree((t) => t.gl);
  const url = level ?? (lod === 'far' ? spec.files.far! : lod === 'mid' ? spec.files.mid! : spec.files.near);
  const { scene } = useGLTF(url, undefined, undefined, url.includes('_ktx') ? (l) => { (l as unknown as GLTFLoader).setKTX2Loader(ktx2For(gl)); } : undefined);
  const clone = useMemo(() => {
    const c = scene.clone(true);
    if (plain) c.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = plainMaterial; });
    if (xray) c.getObjectByName('body')?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const see = (x: THREE.Material) => { const k = x.clone(); k.transparent = true; k.opacity = 0.3; k.depthWrite = false; return k; };
      m.material = Array.isArray(m.material) ? m.material.map(see) : see(m.material);
    });
    return c;
  }, [scene]);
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
        {rig && <RigOverlay spec={spec} />}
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
  const { camera, scene, gl } = useThree();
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
        // the opposite flank, so marks on both sides of a car can be checked
        other_side: [[x - 6.5, 1.1, 0.2], [x, 0.6, 0]],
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
    (window as unknown as { __timeGlb: unknown }).__timeGlb = async (url: string) => {
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2For(gl));
      const t0 = performance.now();
      const g = await loader.loadAsync(url + (url.includes('?') ? '&' : '?') + 't=' + t0);
      const t1 = performance.now();
      const textures = new Set<THREE.Texture>();
      g.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const) if (m[k]) textures.add(m[k]!); });
      for (const t of textures) gl.initTexture(t);
      gl.getContext().finish();
      const t2 = performance.now();
      const info = [...textures].map((t) => ({ w: t.image?.width, h: t.image?.height, compressed: !!(t as THREE.CompressedTexture).isCompressedTexture, format: t.format }));
      for (const t of textures) t.dispose();
      return { loadMs: t1 - t0, uploadMs: t2 - t1, textures: info };
    };
    // Texture coordinates of every screen pixel at the current view, for turning a mark seen on screen into a texture
    // mask (tools/asset-pipeline/mask-from-view.mjs). Use with &bare, so only the cars are drawn. Returns base64 of
    // little-endian uint16 pairs (u, v) × 65535 per pixel, top row first; 65535, 65535 where no car is drawn.
    (window as unknown as { __fleetUV: unknown }).__fleetUV = () => {
      const size = gl.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.FloatType });
      const uvMat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; void main() { gl_FragColor = vec4(fract(vUv), 1.0, 1.0); }',
      });
      const background = scene.background, clear = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
      scene.background = null;
      scene.overrideMaterial = uvMat;
      gl.setRenderTarget(rt);
      gl.setClearColor(0x000000, 0);
      gl.clear();
      gl.render(scene, camera);
      const px = new Float32Array(size.x * size.y * 4);
      gl.readRenderTargetPixels(rt, 0, 0, size.x, size.y, px);
      gl.setRenderTarget(null);
      gl.setClearColor(clear, alpha);
      scene.overrideMaterial = null;
      scene.background = background;
      rt.dispose(); uvMat.dispose();
      const out = new Uint16Array(size.x * size.y * 2);
      for (let y = 0; y < size.y; y++)
        for (let x = 0; x < size.x; x++) {
          const i = ((size.y - 1 - y) * size.x + x) * 4, o = (y * size.x + x) * 2;
          const hit = px[i + 3] > 0.5;
          out[o] = hit ? Math.round(px[i] * 65534) : 65535;
          out[o + 1] = hit ? Math.round(px[i + 1] * 65534) : 65535;
        }
      const bytes = new Uint8Array(out.buffer);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { w: size.x, h: size.y, data: btoa(s) };
    };
    (window as unknown as { __fleetLook: unknown }).__fleetLook =(id: string, p: number[], t: number[]) => {
      frame(id, 'side');
      const { x } = at(id);
      camera.position.set(x + p[0], p[1], p[2]);
      camera.lookAt(x + t[0], t[1], t[2]);
      (camera as THREE.PerspectiveCamera).near = 0.02;
      camera.updateProjectionMatrix();
    };
    // Texture coordinate under a screen point (0–1 from the top left), for finding a mark seen in the preview in
    // the car's texture (badge paint-out, tools/asset-pipeline/paint-out-logo.mjs).
    (window as unknown as { __fleetPick: unknown }).__fleetPick = (x: number, y: number) => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = ray
        .intersectObjects(scene.children, true)
        .find((h) => {
          // The other cars are hidden, not removed, and a ray still meets hidden meshes.
          for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
          return h.uv && ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial)?.map;
        });
      return hit ? { u: hit.uv!.x, v: hit.uv!.y, mesh: hit.object.name } : null;
    };
    frame('all', 'overview');
  }, [camera, scene, gl, specs]);
  return null;
};

/** &bench=<count>: the vehicle benchmark (FleetBenchScreen.tsx) in place of the preview. */
export const FleetPreviewScreen: React.FC = () => (q.has('bench') ? <FleetBenchScreen /> : <FleetPreview />);

const FleetPreview: React.FC = () => {
  const specs = fleetCars().filter((s) => !only || only.includes(s.typeId));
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
