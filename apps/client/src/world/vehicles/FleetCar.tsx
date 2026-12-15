import React, { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { fleetSpecOf, seatGeometry } from './fleet';
import { prepareCabin, prepareDistantCar } from './prepareCabin';
import { vehicleTransform, type VehiclePlacement } from './vehiclePlacements';
import { autoDrive, carMotion } from '../../gameplay/vehicleDriving';
import { useVehicleOccupancy, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { useCameraMode } from '../../engine/camera/cameraMode';
import { boarding } from '../../gameplay/boarding';
import { SeatedFigure } from '../../character/SeatedFigure';
import { resolveCharacterAsset, type CharacterAssetId } from '../../character/config/characterAssets';
import { CharacterAppearanceContext } from '../../character/CharacterAppearance';
import { useEconomy } from '../../gameplay/demoEconomy';
import { TAXI_KEY } from '../../gameplay/taxiCar';
import { besidePlayer } from '../streetCast';

// Exterior-only mid meshes have open cabins. Keep the complete car nearby,
// with a wider exit radius so the model stays stable around the threshold.
const NEAR_IN = 32, NEAR_OUT = 42;
const TRAFFIC_NEAR_IN = 24, TRAFFIC_NEAR_OUT = 32;
/** Steering-wheel turns per radian of road-wheel angle (a typical steering ratio). */
const STEERING_RATIO = 12;
const UNLOAD_AFTER_MS = 30000;

/** Put a car's drawn model at the placement's pose. */
function placeAt(o: THREE.Object3D, p: VehiclePlacement) {
  const t = vehicleTransform(p);
  o.position.copy(t.position);
  o.quaternion.copy(t.quaternion);
}

const users = new Map<string, number>();
const unloadTimers = new Map<string, ReturnType<typeof setTimeout>>();
const warmed = new Set<string>();
function useModelLifetime(url: string) {
  useEffect(() => {
    users.set(url, (users.get(url) ?? 0) + 1);
    clearTimeout(unloadTimers.get(url));
    return () => {
      const n = (users.get(url) ?? 1) - 1;
      users.set(url, n);
      if (n > 0) return;
      unloadTimers.set(url, setTimeout(() => { if (!users.get(url)) { warmed.delete(url); useGLTF.clear(url); } }, UNLOAD_AFTER_MS));
    };
  }, [url]);
}

const polishedMaterials = new WeakSet<THREE.Material>();

let sharedCarShadowGeo: THREE.PlaneGeometry | null = null;
let sharedCarShadowMat: THREE.MeshBasicMaterial | null = null;

function getCarShadowResources() {
  if (!sharedCarShadowGeo) {
    sharedCarShadowGeo = new THREE.PlaneGeometry(1, 1);
    sharedCarShadowGeo.rotateX(-Math.PI / 2);
    sharedCarShadowGeo.userData.shared = true;
  }
  if (!sharedCarShadowMat) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 16, 64, 64, 60);
      g.addColorStop(0, 'rgba(0,0,0,0.56)');
      g.addColorStop(0.65, 'rgba(0,0,0,0.30)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.userData.shared = true;
    sharedCarShadowMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    sharedCarShadowMat.userData.shared = true;
  }
  return { geo: sharedCarShadowGeo, mat: sharedCarShadowMat };
}

function polishVehicleMaterials(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    const mats = Array.isArray(m) ? m : [m];
    for (const mat of mats) {
      if (polishedMaterials.has(mat)) continue;
      polishedMaterials.add(mat);
      if (mat instanceof THREE.MeshStandardMaterial) {
        const name = mat.name.toLowerCase();
        const isGlass = mat.transparent || name.includes('glass') || name.includes('window') || name.includes('windshield');
        if (isGlass) {
          mat.envMapIntensity = 1.45;
          mat.roughness = Math.min(mat.roughness, 0.1);
        } else if (mat.roughness < 0.6) {
          mat.envMapIntensity = 1.35;
          mat.roughness = Math.min(mat.roughness, 0.28);
          if (mat.metalness > 0.85) mat.metalness = 0.82;
        }
      }
    }
  });
}

type WheelTravel = React.RefObject<number>;

/** Wheel distance is shared across detail levels, so swapping models keeps the wheel phase. */
function useWheelAnimation(obj: THREE.Object3D, p: VehiclePlacement, travel: WheelTravel) {
  const spec = fleetSpecOf(p.type)!;
  const parts = useMemo(() => spec.wheels.flatMap(wheel => {
    const node = obj.getObjectByName('wheel_' + wheel.id);
    return node ? [{ node, rest: node.quaternion.clone(), front: wheel.id[0] === 'F', radius: wheel.radius }] : [];
  }), [obj, spec]);
  const fork = useMemo(() => obj.getObjectByName('steer_FL'), [obj]);
  const axes = useMemo(() => ({
    x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0),
    roll: new THREE.Quaternion(), yaw: new THREE.Quaternion(),
  }), []);
  useFrame(() => {
    if (parts.length === 0) return;
    const steer = carMotion(p.key)?.steer ?? 0;
    axes.yaw.setFromAxisAngle(axes.y, -steer);
    if (fork) fork.quaternion.copy(axes.yaw);
    for (const { node, rest, front, radius } of parts) {
      axes.roll.setFromAxisAngle(axes.x, (travel.current / radius) % (Math.PI * 2));
      node.quaternion.copy(rest).multiply(axes.roll);
      if (front && !fork) node.quaternion.premultiply(axes.yaw);
    }
  });
}

const NearModel: React.FC<{ p: VehiclePlacement; url: string; travel: WheelTravel; shadows: boolean; fallback: React.ReactNode; children?: React.ReactNode }> = ({ p, url, travel, shadows, fallback, children }) => {
  const spec = fleetSpecOf(p.type)!;
  const { scene } = useGLTF(url);
  useModelLifetime(url);
  const { gl, camera, scene: world } = useThree();
  const obj = useMemo(() => {
    // Uploaded vehicles already have authored paint, rubber and glass in their PBR maps.
    if (spec.licence.id !== 'user-supplied') polishVehicleMaterials(scene);
    prepareCabin(scene, p.type);
    const c = scene.clone(true);
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = shadows; o.receiveShadow = true; } });
    c.name = `fleet_near_${p.key}`;
    placeAt(c, p); // drawn where the car is from its first frame (not one frame at the world origin)
    return c;
  }, [scene, p.key, p.type, shadows, spec.licence.id]);
  useWheelAnimation(obj, p, travel);
  const steering = obj.getObjectByName('steering_wheel');
  // Compile unique materials staggered across frames (2 meshes per frame) so ANGLE/D3D11
  // never freezes a single frame compiling all 15-30 interior PBR shaders at once.
  const [ready, setReady] = useState(() => warmed.has(url));
  useEffect(() => {
    if (warmed.has(url)) { setReady(true); return; }
    let live = true;
    const meshes: THREE.Mesh[] = [];
    const seenMats = new Set<THREE.Material>();
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.some((x) => !seenMats.has(x))) {
        mats.forEach((x) => seenMats.add(x));
        meshes.push(m);
      }
    });
    (async () => {
      for (let i = 0; i < meshes.length; i += 2) {
        if (!live) return;
        const batch = new THREE.Scene();
        for (const m of meshes.slice(i, i + 2)) {
          const proxy = new THREE.Mesh(m.geometry, m.material);
          proxy.frustumCulled = false;
          proxy.castShadow = m.castShadow;
          proxy.receiveShadow = m.receiveShadow;
          batch.add(proxy);
        }
        await gl.compileAsync(batch, camera, world).catch(() => undefined);
        await new Promise<void>((r) => setTimeout(r, 16));
      }
      if (!live) return;
      warmed.add(url);
      setReady(true);
    })();
    return () => { live = false; };
  }, [url, obj, gl, camera, world]);
  const swAxis = useMemo(() => (spec.steeringWheel ? new THREE.Vector3(...spec.steeringWheel.axis).normalize() : null), [spec]);
  useFrame(() => {
    placeAt(obj, p);
    const steer = carMotion(p.key)?.steer ?? 0;
    if (steering && swAxis) steering.quaternion.setFromAxisAngle(swAxis, Math.max(-2.6, Math.min(2.6, steer * STEERING_RATIO)));
  });
  const carShadow = useMemo(() => getCarShadowResources(), []);
  if (!ready) return <>{fallback}</>;
  return (
    <primitive object={obj}>
      <mesh
        geometry={carShadow.geo}
        material={carShadow.mat}
        position={[0, 0.015, 0]}
        scale={[spec.size.width * 1.14, 1, spec.size.length * 1.06]}
        renderOrder={1}
      />
      {p.motorcade?.security && spec.licence.id !== 'user-supplied' && <SecurityBar height={spec.size.height} />}
      {children}
    </primitive>
  );
};

/**
 * The driver of a car: the ride-hailing car always has the Driver (owner upload, 15 Dec 2026); the bus, traffic
 * and convoy cars alternate between him and the resident in the patterned tunic, by key, so the road is not
 * filled with one face.
 */
function carDriverAsset(key: string): CharacterAssetId {
  if (key === TAXI_KEY) return 'taxi_driver';
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h & 1) ? 'taxi_driver' : 'street_resident';
}

/**
 * Who is seen sitting in the car: the NPC driver of a ride-hailing or traffic car (in the driver's seat, hands
 * on the wheel), and the player in their seat (in the third-person view; in first person the camera is at
 * their eye). Children of the drawn car, so they move with it exactly.
 */
const Occupants: React.FC<{ p: VehiclePlacement; npcDriver: boolean }> = ({ p, npcDriver }) => {
  const spec = fleetSpecOf(p.type);
  const occ = useVehicleOccupancy();
  const mode = useCameraMode();
  const econ = useEconomy();
  const appearance = React.useContext(CharacterAppearanceContext);
  const playerAssetId = resolveCharacterAsset(appearance.assetId as CharacterAssetId | undefined,
    appearance.gender ?? econ.wardrobe.bodyTypeId, {pillar: econ.pillar}).id;
  useSyncExternalStore(autoDrive.subscribe, autoDrive.version, autoDrive.version);
  // the player getting out of this car: still drawn while they fade out
  const [leaving, setLeaving] = useState<string | null>(null);
  useFrame(() => {
    const t = boarding.get();
    const s = t && t.kind === 'exit' && t.key === p.key && boarding.exiting() ? t.seat : null;
    if (s !== leaving) setLeaving(s);
  });
  const wheel = useCallback(() => (carMotion(p.key)?.steer ?? 0) * STEERING_RATIO, [p.key]);
  const fade = useCallback(() => boarding.seatedOpacity(p.key), [p.key]);
  if (!spec) return null;
  const playerSeat = occ?.instanceId === p.key ? occ.seat : leaving;
  const isAutoDriving = Boolean(occ?.instanceId === p.key && autoDrive.status()?.status === 'driving');
  // Manual driving: seat the Politician in the driver's seat and hide the helmeted NPC driver.
  // Auto-drive / chauffeur or taxi/traffic: helmeted NPC driver drives; Politician rides as passenger.
  const showNpcDriver = (npcDriver && playerSeat !== 'driver') || isAutoDriving;
  const effectivePlayerSeat =
    playerSeat === 'driver' && isAutoDriving
      ? (seatGeometry(p.type, 'rear_right') ? 'rear_right' : 'front_passenger')
      : playerSeat;
  const driver = seatGeometry(p.type, 'driver');
  // A player wearing the Driver look is driven by someone else, not by a copy of themself.
  const npcDriverAsset = spec.vehicleClass === 'motorcycle'
    ? (p.type === 'bike_sport' ? 'red_rider' : 'rider')
    : besidePlayer(carDriverAsset(p.key), playerAssetId);
  const vipSeat = p.motorcade?.passenger ? seatGeometry(p.type, 'rear_right') ?? seatGeometry(p.type, 'front_passenger') : null;
  const mine = effectivePlayerSeat ? seatGeometry(p.type, effectivePlayerSeat) : null;
  return (
    <Suspense fallback={null}>
      {showNpcDriver && driver && (
        <SeatedFigure name={`driver-${p.key}`} assetId={npcDriverAsset} {...driver} role="driver" wheelAngle={wheel} />
      )}
      {vipSeat && p.motorcade?.passenger && (
        <SeatedFigure name={`vip-${p.motorcade.vip}-${p.key}`} assetId={p.motorcade.passenger} {...vipSeat} role="passenger" />
      )}
      {mine && (mode !== 'first' || spec.vehicleClass === 'motorcycle') && (
        <SeatedFigure
          name={`player-in-${p.key}`}
          assetId={playerAssetId}
          {...mine}
          role={effectivePlayerSeat === 'driver' ? 'driver' : 'passenger'}
          wheelAngle={effectivePlayerSeat === 'driver' ? wheel : undefined}
          opacity={fade}
        />
      )}
    </Suspense>
  );
};

class FleetModelErrorBoundary extends Component<
  { url: string; fallback?: ReactNode; children: ReactNode },
  { hasError: boolean; retries: number }
> {
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: { url: string; fallback?: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false, retries: 0 };
  }

  static getDerivedStateFromError(): Partial<{ hasError: boolean; retries: number }> {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn(`[FleetCar] Failed to load "${this.props.url}": ${error.message}`);
    if (this.state.retries < 2) {
      useGLTF.clear(this.props.url);
      this.retryTimer = setTimeout(() => {
        this.setState((prev) => ({ hasError: false, retries: prev.retries + 1 }));
      }, 1500);
    }
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

function SecurityBar({height}: {height:number}) {
  return <group position={[0,height + 0.025,0]} name="security-escort">
    <mesh><boxGeometry args={[0.86,0.055,0.17]} /><meshStandardMaterial color="#15191e" /></mesh>
    {[-0.25,0.25].map(x => <mesh key={x} position={[x,0.055,0]}>
      <boxGeometry args={[0.32,0.07,0.15]} /><meshBasicMaterial color="#ffac27" />
    </mesh>)}
  </group>;
}

const FarModel: React.FC<{ p: VehiclePlacement; url: string; travel: WheelTravel }> = ({ p, url, travel }) => {
  const spec = fleetSpecOf(p.type)!;
  const { scene } = useGLTF(url);
  const obj = useMemo(() => {
    prepareDistantCar(scene, p.type);
    const c = scene.clone(true);
    c.traverse(o => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    c.name = 'fleet_far_' + p.key;
    placeAt(c, p);
    return c;
  }, [scene, p]);
  useWheelAnimation(obj, p, travel);
  useFrame(() => placeAt(obj, p));
  return <primitive object={obj}>
    {p.motorcade?.security && spec.licence.id !== 'user-supplied' && <SecurityBar height={spec.size.height} />}
  </primitive>;
};

/** A placed car of the approved collection, with distance-based detail. */
export const FleetCar: React.FC<{ p: VehiclePlacement; npcDriver?: boolean; shadows?: boolean; proxiesOnly?: boolean }> = ({ p, npcDriver = false, shadows = true, proxiesOnly = false }) => {
  const spec = fleetSpecOf(p.type);
  const { camera } = useThree();
  const isTraffic = p.key.startsWith('traffic_') || p.key.startsWith('traffic-');
  const [distanceLevel, setLevel] = useState<'near' | 'far'>(() =>
    vehicleOccupancy.get().occupied?.instanceId === p.key ? 'near' : 'far');
  const level = proxiesOnly ? 'far' : distanceLevel;
  // Retain the proxy while driving so switching back never needs a refetch.
  useModelLifetime(spec?.files.far ?? '');
  const travel = useRef(0);
  const last = useRef(-1);
  const wasInUse = useRef(false);
  useFrame((state, dt) => {
    travel.current += (carMotion(p.key)?.speed ?? 0) * Math.min(dt, 0.1);
    if (proxiesOnly) return;
    const inUse = vehicleOccupancy.get().occupied?.instanceId === p.key;
    const occChanged = inUse !== wasInUse.current;
    if (!occChanged && last.current >= 0 && state.clock.elapsedTime - last.current < 0.12) return;
    wasInUse.current = inUse;
    last.current = state.clock.elapsedTime;
    const w = p.world ?? vehicleTransform(p).position;
    const d = Math.hypot(camera.position.x - w.x, camera.position.z - w.z);
    const nearIn = isTraffic ? TRAFFIC_NEAR_IN : NEAR_IN;
    const nearOut = isTraffic ? TRAFFIC_NEAR_OUT : NEAR_OUT;
    const want = inUse || d < (level === 'near' ? nearOut : nearIn) ? 'near' : 'far';
    if (want !== level) setLevel(want);
  });
  if (!spec) return null;
  const farUrl = spec.files.far!;
  const activeUrl = level === 'far' ? farUrl : spec.files.near;
  const safeFar = (
    <FleetModelErrorBoundary key={`far-${farUrl}`} url={farUrl}>
      <Suspense fallback={null}>
        <FarModel p={p} url={farUrl} travel={travel} />
      </Suspense>
    </FleetModelErrorBoundary>
  );
  return (
    <group name={`fleet-car-${p.key}`}>
      {/* Keep the proxy visible while the full model loads and compiles. */}
      <FleetModelErrorBoundary key={activeUrl} url={activeUrl} fallback={level === 'far' ? null : safeFar}>
        <Suspense fallback={safeFar}>
          {level === 'far' ? (
            <FarModel p={p} url={farUrl} travel={travel} />
          ) : (
            <NearModel p={p} url={activeUrl} travel={travel} shadows={shadows && !isTraffic} fallback={safeFar}>
              <Occupants p={p} npcDriver={npcDriver} />
            </NearModel>
          )}
        </Suspense>
      </FleetModelErrorBoundary>
    </group>
  );
};
