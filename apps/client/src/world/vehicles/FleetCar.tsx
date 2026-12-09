import React, { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { fleetSpecOf, seatGeometry } from './fleet';
import { vehicleTransform, type VehiclePlacement } from './vehiclePlacements';
import { autoDrive, carMotion } from '../../gameplay/vehicleDriving';
import { useVehicleOccupancy, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { cameraMode, useCameraMode } from '../../engine/camera/cameraMode';
import { boarding } from '../../gameplay/boarding';
import { SeatedFigure } from '../../character/SeatedFigure';
import { resolveCharacterAsset } from '../../character/config/characterAssets';
import { useEconomy } from '../../gameplay/demoEconomy';

/**
 * One car of the approved collection in the world, at three levels of detail: near (within 10 m, or the
 * car in use: interior and steering wheel), mid (to 45 m: exterior, moving wheels) and far (one draw
 * call). Wheels turn with the car's speed, and the front wheels and steering wheel follow the steering
 * (the car's own simulation, gameplay/vehicleDriving.ts). A model is loaded only for cars that exist in the area, and dropped from memory a while
 * after the last car using it is gone, so the six detailed models are never all held at once.
 */
/** Level-of-detail distances (metres, with hysteresis). */
const NEAR_IN = 10, NEAR_OUT = 13, MID_IN = 45, MID_OUT = 52;
/** Tighter LOD & driver culling thresholds for ambient AI traffic cars. */
const TRAFFIC_NEAR_IN = 7, TRAFFIC_NEAR_OUT = 9, TRAFFIC_MID_IN = 20, TRAFFIC_MID_OUT = 24;
const TRAFFIC_DRIVER_IN = 22, TRAFFIC_DRIVER_OUT = 25;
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

const NearModel: React.FC<{ p: VehiclePlacement; url: string; shadows: boolean; fallback: React.ReactNode; children?: React.ReactNode }> = ({ p, url, shadows, fallback, children }) => {
  const spec = fleetSpecOf(p.type)!;
  const { scene } = useGLTF(url);
  useModelLifetime(url);
  const { gl, camera, scene: world } = useThree();
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = shadows; o.receiveShadow = true; } });
    polishVehicleMaterials(c);
    c.name = `fleet_near_${p.key}`;
    placeAt(c, p); // drawn where the car is from its first frame (not one frame at the world origin)
    return c;
  }, [scene, p.key, shadows]);
  const parts = useMemo(() => {
    const wheel = (id: string) => obj.getObjectByName(`wheel_${id}`) ?? null;
    return { FL: wheel('FL'), FR: wheel('FR'), RL: wheel('RL'), RR: wheel('RR'), steering: obj.getObjectByName('steering_wheel') ?? null };
  }, [obj]);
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
  const spin = useRef(0);
  const qx = useMemo(() => new THREE.Quaternion(), []), qy = useMemo(() => new THREE.Quaternion(), []);
  const axisX = useMemo(() => new THREE.Vector3(1, 0, 0), []), axisY = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const swAxis = useMemo(() => (spec.steeringWheel ? new THREE.Vector3(...spec.steeringWheel.axis).normalize() : null), [spec]);
  const radius = spec.wheels[0]?.radius ?? 0.32;
  useFrame((_, dt) => {
    const t = vehicleTransform(p);
    obj.position.copy(t.position);
    obj.quaternion.copy(t.quaternion);
    const m = carMotion(p.key);
    const speed = m?.speed ?? 0, steer = m?.steer ?? 0;
    spin.current = (spin.current + (speed * Math.min(dt, 0.1)) / radius) % (Math.PI * 2);
    qx.setFromAxisAngle(axisX, spin.current);
    for (const id of ['FL', 'FR', 'RL', 'RR'] as const) {
      const w = parts[id];
      if (!w) continue;
      // positive steer turns right (clockwise seen from above): front wheels yaw by -steer
      if (id[0] === 'F') w.quaternion.copy(qy.setFromAxisAngle(axisY, -steer)).multiply(qx);
      else w.quaternion.copy(qx);
    }
    // seen from the driver along the column (pointing forward), a right turn is clockwise: +angle
    if (parts.steering && swAxis) parts.steering.quaternion.setFromAxisAngle(swAxis, Math.max(-2.6, Math.min(2.6, steer * STEERING_RATIO)));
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
      {children}
    </primitive>
  );
};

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
  const playerAssetId = resolveCharacterAsset(undefined, econ.wardrobe.bodyTypeId, {
    outfitId: econ.wardrobe.equippedOutfitId ?? econ.wardrobe.selected?.outfitId,
    pillar: econ.pillar,
  }).id;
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
  const mine = effectivePlayerSeat ? seatGeometry(p.type, effectivePlayerSeat) : null;
  return (
    <Suspense fallback={null}>
      {showNpcDriver && driver && (
        <SeatedFigure name={`driver-${p.key}`} assetId="citizen_male" {...driver} role="driver" wheelAngle={wheel} />
      )}
      {mine && mode !== 'first' && (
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

const FarModel: React.FC<{ p: VehiclePlacement; url: string }> = ({ p, url }) => {
  const { scene } = useGLTF(url);
  useModelLifetime(url);
  const obj = useMemo(() => { const c = scene.clone(true); c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); c.name = `fleet_far_${p.key}`; placeAt(c, p); return c; }, [scene, p]);
  useFrame(() => { const t = vehicleTransform(p); obj.position.copy(t.position); obj.quaternion.copy(t.quaternion); });
  return <primitive object={obj} />;
};

/** A placed car of the approved collection, with distance-based detail. */
export const FleetCar: React.FC<{ p: VehiclePlacement; npcDriver?: boolean; shadows?: boolean }> = ({ p, npcDriver = false, shadows = true }) => {
  const spec = fleetSpecOf(p.type);
  const { camera } = useThree();
  const isTraffic = p.key.startsWith('traffic_') || p.key.startsWith('traffic-');
  const [level, setLevel] = useState<'near' | 'mid' | 'far'>(() => {
    const inUse = vehicleOccupancy.get().occupied?.instanceId === p.key;
    if (!inUse) return 'far';
    return cameraMode.get() === 'first' || !spec?.files.mid ? 'near' : 'mid';
  });
  const [showDriver, setShowDriver] = useState(() => !isTraffic);
  const last = useRef(-1);
  const wasInUse = useRef(false);
  useFrame((state) => {
    const inUse = vehicleOccupancy.get().occupied?.instanceId === p.key;
    const occChanged = inUse !== wasInUse.current;
    if (!occChanged && last.current >= 0 && state.clock.elapsedTime - last.current < 0.12) return;
    wasInUse.current = inUse;
    last.current = state.clock.elapsedTime;
    const w = p.world;
    if (!w) return;
    const d = Math.hypot(camera.position.x - w.x, camera.position.z - w.z);
    const nearIn = isTraffic ? TRAFFIC_NEAR_IN : NEAR_IN;
    const nearOut = isTraffic ? TRAFFIC_NEAR_OUT : NEAR_OUT;
    const midIn = isTraffic ? TRAFFIC_MID_IN : MID_IN;
    const midOut = isTraffic ? TRAFFIC_MID_OUT : MID_OUT;
    // Preload `near` GLB lazily as the player walks up to a drivable car (ahead of boarding)
    if (!isTraffic && spec?.files.near && d < 14) {
      useGLTF.preload(spec.files.near);
    }
    // Use preloaded `mid` GLB (full exterior + spinning wheels, ~5x fewer tris) for third-person driving & close exterior;
    // only load heavy interior `near` GLB when sitting in first-person cockpit view (eliminates boarding stall!).
    const wantFirstPerson = inUse && cameraMode.get() === 'first' && !boarding.active();
    const want = wantFirstPerson
      ? 'near'
      : inUse && spec?.files.mid
        ? 'mid'
        : inUse
          ? 'near'
          : !isTraffic && !spec?.files.mid && d < (level === 'near' ? nearOut : nearIn)
            ? 'near'
            : spec?.files.mid && d < (level === 'far' ? midIn : midOut)
              ? 'mid'
              : 'far';
    if (want !== level) setLevel(want);
    if (isTraffic) {
      const wantDriver = d < (showDriver ? TRAFFIC_DRIVER_OUT : TRAFFIC_DRIVER_IN);
      if (wantDriver !== showDriver) setShowDriver(wantDriver);
    }
  });
  if (!spec) return null;
  const farUrl = spec.files.far!;
  const activeUrl = level === 'far' ? farUrl : level === 'near' ? spec.files.near : spec.files.mid!;
  const safeFar = (
    <FleetModelErrorBoundary key={`far-${farUrl}`} url={farUrl}>
      <Suspense fallback={null}>
        <FarModel p={p} url={farUrl} />
      </Suspense>
    </FleetModelErrorBoundary>
  );
  return (
    <group name={`fleet-car-${p.key}`}>
      {/* the far model stays until the near/mid one is ready, and any fetch hiccup degrades cleanly instead of crashing the scene */}
      <FleetModelErrorBoundary key={activeUrl} url={activeUrl} fallback={level === 'far' ? null : safeFar}>
        <Suspense fallback={safeFar}>
          {level === 'far' ? (
            <FarModel p={p} url={farUrl} />
          ) : (
            <NearModel p={p} url={activeUrl} shadows={shadows && !isTraffic} fallback={safeFar}>
              <Occupants p={p} npcDriver={npcDriver && showDriver} />
            </NearModel>
          )}
        </Suspense>
      </FleetModelErrorBoundary>
    </group>
  );
};
