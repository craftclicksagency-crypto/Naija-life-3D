import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { GraphicsQuality } from '../../types';
import { VEHICLE_TYPES, type VehicleTypeId } from './vehicleRegistry';
import { VEHICLE_PLACEMENTS, vehicleTransform, type VehiclePlacement } from './vehiclePlacements';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';

/**
 * Renders every street vehicle from the supplied models with distance-based detail:
 *  - far layer: each type's single-draw-call far model, one InstancedMesh per type for
 *    all its placements (loaded progressively after entering the world);
 *  - near layer: the detailed model (interior, full materials), loaded only when the
 *    player comes within the preset's near radius, cloned per car (geometry and
 *    materials shared); the matching far instance is hidden meanwhile.
 * Cars beyond the preset's draw distance are hidden. Nothing here blocks entry.
 */
const DETAIL: Record<GraphicsQuality, { near: number; far: number; shadows: boolean; nearShadows: boolean }> = {
  low: { near: 6, far: 90, shadows: false, nearShadows: false },
  // Near models skip the shadow pass on Medium: it would draw their many parts twice.
  medium: { near: 9, far: 130, shadows: true, nearShadows: false },
  high: { near: 18, far: 180, shadows: true, nearShadows: true },
};
/** Start loading a type's near model this much before a car of that type is in range. */
const PRELOAD_MARGIN = 3;
/** A near model no longer needed is dropped from the loader cache after this long (memory). */
const UNLOAD_AFTER_MS = 20000;
const HYSTERESIS = 2;

interface Placed extends VehiclePlacement {
  matrix: THREE.Matrix4;
  position: THREE.Vector3;
}

const placed: Placed[] = VEHICLE_PLACEMENTS.map((p) => {
  const { position, matrix } = vehicleTransform(p);
  return { ...p, position, matrix };
});
const byType = new Map<VehicleTypeId, Placed[]>();
for (const p of placed) byType.set(p.type as VehicleTypeId, [...(byType.get(p.type as VehicleTypeId) ?? []), p]);

/** Shared per-frame state: which cars show their near model, and which are in draw range. */
const fleet = {
  nearShown: new Set<string>(),
  inRange: new Set<string>(),
  version: 0,
  loaded: { far: new Set<VehicleTypeId>(), near: new Set<VehicleTypeId>() },
};
if (import.meta.env.DEV) (window as unknown as { __vehicles: unknown }).__vehicles = { placements: VEHICLE_PLACEMENTS, fleet };

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** All placements of one type as instances of its far model. */
const FarInstances: React.FC<{ type: VehicleTypeId; shadows: boolean }> = ({ type, shadows }) => {
  const gltf = useGLTF(VEHICLE_TYPES[type].farUrl);
  const list = byType.get(type) ?? [];
  const meshes = useMemo(() => {
    const found: THREE.Mesh[] = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => (o as THREE.Mesh).isMesh && found.push(o as THREE.Mesh));
    return found.map((m) => {
      const geo = (m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrixWorld);
      const inst = new THREE.InstancedMesh(geo, m.material, list.length);
      inst.name = `vehicles_far_${type}`;
      list.forEach((p, i) => inst.setMatrixAt(i, p.matrix));
      inst.computeBoundingSphere();
      return inst;
    });
  }, [gltf, list]);
  useEffect(() => {
    fleet.loaded.far.add(type);
    return () => {
      fleet.loaded.far.delete(type);
      meshes.forEach((m) => {
        m.geometry.dispose();
        m.dispose();
      });
    };
  }, [meshes, type]);

  const seen = useRef(-1);
  useFrame(() => {
    if (seen.current === fleet.version) return;
    seen.current = fleet.version;
    for (const inst of meshes) {
      list.forEach((p, i) => inst.setMatrixAt(i, fleet.inRange.has(p.key) && !fleet.nearShown.has(p.key) ? p.matrix : ZERO));
      inst.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} castShadow={shadows} receiveShadow />
      ))}
    </>
  );
};

/** One car's detailed model (clone shares geometry and materials with the loaded scene). */
const NearCar: React.FC<{ scene: THREE.Object3D; p: Placed; shadows: boolean }> = ({ scene, p, shadows }) => {
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = shadows;
        o.receiveShadow = true;
      }
    });
    c.matrixAutoUpdate = false;
    c.matrix.copy(p.matrix);
    c.name = `vehicle_near_${p.key}`;
    return c;
  }, [scene, p, shadows]);
  useEffect(() => {
    fleet.nearShown.add(p.key);
    fleet.version++;
    return () => {
      fleet.nearShown.delete(p.key);
      fleet.version++;
    };
  }, [p.key]);
  return <primitive object={obj} />;
};

const unloadTimers = new Map<VehicleTypeId, ReturnType<typeof setTimeout>>();

/** Near models whose shaders and textures are already on the GPU. */
const warmed = new Set<string>();

const NearType: React.FC<{ type: VehicleTypeId; keys: string[]; shadows: boolean }> = ({ type, keys, shadows }) => {
  const url = VEHICLE_TYPES[type].nearUrl;
  const { scene } = useGLTF(url);
  const { gl, camera, scene: world } = useThree();
  // Warm-up before first display: compiling a car's shaders inside a frame froze the page for
  // 2.1 s (measured, 8 programs). compileAsync uses parallel shader compilation where the
  // browser supports it; until it resolves the car keeps showing its far model.
  const [ready, setReady] = useState(() => warmed.has(url));
  useEffect(() => {
    if (warmed.has(url)) {
      setReady(true);
      return;
    }
    let cancelled = false;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // Same flags as the clones, so the compiled programs are the ones they will use.
      m.castShadow = shadows;
      m.receiveShadow = true;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material])
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) gl.initTexture(v);
    });
    gl.compileAsync(scene, camera, world)
      .catch(() => undefined)
      .then(() => {
        warmed.add(url);
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url, scene, gl, camera, world, shadows]);
  useEffect(() => {
    clearTimeout(unloadTimers.get(type));
    fleet.loaded.near.add(type);
    return () => {
      // Free the detailed model if the player doesn't come back soon.
      unloadTimers.set(
        type,
        setTimeout(() => {
          fleet.loaded.near.delete(type);
          warmed.delete(url);
          scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.geometry.dispose();
            for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
              for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
              mat.dispose();
            }
          });
          useGLTF.clear(url);
        }, UNLOAD_AFTER_MS)
      );
    };
  }, [type, url, scene]);
  const list = ready ? (byType.get(type) ?? []).filter((p) => keys.includes(p.key)) : [];
  return (
    <>
      {list.map((p) => (
        <NearCar key={p.key} scene={scene} p={p} shadows={shadows} />
      ))}
    </>
  );
};

export const VehicleFleet: React.FC<{ playerRef: React.MutableRefObject<THREE.Vector3>; quality: GraphicsQuality }> = ({ playerRef, quality }) => {
  const d = DETAIL[quality];
  // Near cars (shown) and types to keep loaded (shown + preloading), updated a few times a second.
  const [near, setNear] = useState<{ keys: string[]; types: VehicleTypeId[] }>({ keys: [], types: [] });
  const last = useRef({ t: 0, sig: '' });
  useFrame((state) => {
    if (state.clock.elapsedTime - last.current.t < 0.25 && last.current.sig) return;
    last.current.t = state.clock.elapsedTime;
    const pl = playerRef.current;
    // The player position is the origin until the character spawns; don't load anything for it.
    if (pl.x === 0 && pl.z === 0) return;
    const keys: string[] = [];
    const types = new Set<VehicleTypeId>();
    let rangeChanged = false;
    // The occupied car always keeps its detailed model (distance-based loading never swaps it).
    const pinned = vehicleOccupancy.get().occupied?.instanceId;
    for (const p of placed) {
      const dist = Math.hypot(p.position.x - pl.x, p.position.z - pl.z);
      const wasNear = near.keys.includes(p.key);
      if (p.key === pinned || dist < d.near + (wasNear ? HYSTERESIS : 0)) keys.push(p.key);
      if (p.key === pinned) types.add(p.type as VehicleTypeId);
      if (dist < d.near + PRELOAD_MARGIN) types.add(p.type as VehicleTypeId);
      const inRange = dist < d.far;
      if (inRange !== fleet.inRange.has(p.key)) {
        rangeChanged = true;
        if (inRange) fleet.inRange.add(p.key);
        else fleet.inRange.delete(p.key);
      }
    }
    if (rangeChanged) fleet.version++;
    const sig = keys.join(',') + '|' + [...types].sort().join(',');
    if (sig !== last.current.sig) {
      last.current.sig = sig;
      setNear({ keys, types: [...types] });
    }
  });

  const ids = useMemo(() => [...byType.keys()], []);
  return (
    <group name="vehicle-fleet">
      {ids.map((type) => (
        <Suspense key={`far-${type}`} fallback={null}>
          <FarInstances type={type} shadows={d.shadows} />
        </Suspense>
      ))}
      {near.types.map((type) => (
        <Suspense key={`near-${type}`} fallback={null}>
          <NearType type={type} keys={near.keys} shadows={d.nearShadows} />
        </Suspense>
      ))}
    </group>
  );
};
