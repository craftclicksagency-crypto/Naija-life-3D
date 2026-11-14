import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { registerInteractable } from '../../gameplay/interactions';
import { VEHICLE_TYPES } from '../vehicles/vehicleRegistry';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { groundY } from './wuse2Data';
import { tileAt, tileStore } from './tiles/tileStore';
import { FLAGSHIP_VENUES, flagshipVenueById } from './wuse2Places';

function markShared<T extends THREE.BufferGeometry | THREE.Material>(obj: T): T {
  obj.userData.shared = true;
  return obj;
}

interface SharedLandmarkAssets {
  boxGeo: THREE.BoxGeometry;
  cylGeo: THREE.CylinderGeometry;
  ringGeo: THREE.RingGeometry;
  darkWallMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  neonPinkMat: THREE.MeshStandardMaterial;
  neonPurpleMat: THREE.MeshStandardMaterial;
  neonCyanMat: THREE.MeshStandardMaterial;
  neonRedMat: THREE.MeshStandardMaterial;
  greenFlagMat: THREE.MeshStandardMaterial;
  whiteFlagMat: THREE.MeshStandardMaterial;
  velvetRopeMat: THREE.MeshStandardMaterial;
}

let cachedAssets: SharedLandmarkAssets | null = null;
function getAssets(): SharedLandmarkAssets {
  if (cachedAssets) return cachedAssets;
  cachedAssets = {
    boxGeo: markShared(new THREE.BoxGeometry(1, 1, 1)),
    cylGeo: markShared(new THREE.CylinderGeometry(1, 1, 1, 16)),
    ringGeo: markShared(new THREE.RingGeometry(1.1, 1.35, 32)),
    darkWallMat: markShared(new THREE.MeshStandardMaterial({ color: '#181a24', roughness: 0.55, metalness: 0.25 })),
    concreteMat: markShared(new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.8, metalness: 0.1 })),
    glassMat: markShared(new THREE.MeshStandardMaterial({ color: '#7dd3fc', roughness: 0.08, metalness: 0.85, transparent: true, opacity: 0.48, envMapIntensity: 1.4 })),
    goldMat: markShared(new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#b45309', emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.88 })),
    neonPinkMat: markShared(new THREE.MeshStandardMaterial({ color: '#ec4899', emissive: '#ec4899', emissiveIntensity: 1.8, roughness: 0.2 })),
    neonPurpleMat: markShared(new THREE.MeshStandardMaterial({ color: '#a855f7', emissive: '#a855f7', emissiveIntensity: 1.6, roughness: 0.2 })),
    neonCyanMat: markShared(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.4, roughness: 0.2 })),
    neonRedMat: markShared(new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.5, roughness: 0.2 })),
    greenFlagMat: markShared(new THREE.MeshStandardMaterial({ color: '#008751', roughness: 0.6 })),
    whiteFlagMat: markShared(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55 })),
    velvetRopeMat: markShared(new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.5 })),
  };
  return cachedAssets;
}

const ShowroomShowcaseCar: React.FC = () => {
  const gltf = useGLTF(VEHICLE_TYPES.mercedes_w201.farUrl);
  const obj = useMemo(() => {
    const c = gltf.scene.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return c;
  }, [gltf]);
  const spinRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (spinRef.current) spinRef.current.rotation.y += delta * 0.45;
  });
  return (
    <group ref={spinRef} position={[0, 0.36, 0]}>
      <primitive object={obj} />
    </group>
  );
};

const NightclubBuilding: React.FC<{ x: number; y: number; z: number; yaw: number; a: SharedLandmarkAssets }> = ({ x, y, z, yaw, a }) => {
  const pulseRef = useRef<THREE.PointLight>(null);
  useFrame(({ clock }) => {
    if (pulseRef.current) {
      pulseRef.current.intensity = 2.4 + Math.sin(clock.elapsedTime * 3.6) * 0.9;
    }
  });
  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]} name="w2-nightclub">
      {/* Main multi-story nightlife structure */}
      <mesh geometry={a.boxGeo} material={a.darkWallMat} position={[0, 4.2, -7]} scale={[14, 8.4, 10]} castShadow receiveShadow />
      {/* VIP Rooftop Deck */}
      <mesh geometry={a.boxGeo} material={a.concreteMat} position={[0, 8.6, -7]} scale={[14.6, 0.4, 10.6]} />
      <mesh geometry={a.boxGeo} material={a.glassMat} position={[0, 9.3, -1.8]} scale={[14, 1.0, 0.16]} />
      {/* Glowing Magenta & Gold Neon Trim */}
      <mesh geometry={a.boxGeo} material={a.neonPinkMat} position={[0, 8.3, -1.9]} scale={[14.2, 0.28, 0.28]} />
      <mesh geometry={a.boxGeo} material={a.goldMat} position={[0, 4.2, -1.9]} scale={[12.8, 0.22, 0.24]} />
      {/* Entrance Canopy & Velvet Ropes */}
      <mesh geometry={a.boxGeo} material={a.darkWallMat} position={[0, 3.1, -0.6]} scale={[5.2, 0.35, 2.8]} />
      <mesh geometry={a.boxGeo} material={a.neonPinkMat} position={[0, 3.3, 0.75]} scale={[5.2, 0.14, 0.14]} />
      <mesh geometry={a.cylGeo} material={a.goldMat} position={[-1.4, 0.5, 0.9]} scale={[0.07, 1.0, 0.07]} />
      <mesh geometry={a.cylGeo} material={a.goldMat} position={[1.4, 0.5, 0.9]} scale={[0.07, 1.0, 0.07]} />
      <mesh geometry={a.boxGeo} material={a.velvetRopeMat} position={[-1.4, 0.85, 0.0]} scale={[0.08, 0.08, 1.8]} />
      <mesh geometry={a.boxGeo} material={a.velvetRopeMat} position={[1.4, 0.85, 0.0]} scale={[0.08, 0.08, 1.8]} />
      <mesh geometry={a.ringGeo} material={a.neonPinkMat} position={[0, 0.05, 1.6]} rotation={[-Math.PI / 2, 0, 0]} />
      <pointLight ref={pulseRef} position={[0, 4.5, 1.2]} color="#ec4899" distance={18} decay={2} intensity={2.6} />
    </group>
  );
};

const StudioBuilding: React.FC<{ x: number; y: number; z: number; yaw: number; a: SharedLandmarkAssets }> = ({ x, y, z, yaw, a }) => (
  <group position={[x, y, z]} rotation={[0, yaw, 0]} name="w2-studio">
    <mesh geometry={a.boxGeo} material={a.darkWallMat} position={[0, 3.2, -6]} scale={[11, 6.4, 8.5]} castShadow receiveShadow />
    {/* Acoustic storefront & purple neon */}
    <mesh geometry={a.boxGeo} material={a.glassMat} position={[0, 2.2, -1.65]} scale={[7.6, 3.2, 0.2]} />
    <mesh geometry={a.boxGeo} material={a.neonPurpleMat} position={[0, 6.2, -1.65]} scale={[11.2, 0.24, 0.24]} />
    {/* Gold Record Plaque Signage */}
    <mesh geometry={a.cylGeo} material={a.goldMat} position={[0, 4.6, -1.6]} rotation={[Math.PI / 2, 0, 0]} scale={[1.05, 0.16, 1.05]} />
    <mesh geometry={a.ringGeo} material={a.neonPurpleMat} position={[0, 0.05, 1.4]} rotation={[-Math.PI / 2, 0, 0]} />
    <pointLight position={[0, 4.2, 1.0]} color="#a855f7" distance={14} decay={2} intensity={1.8} />
  </group>
);

const ShowroomBuilding: React.FC<{ x: number; y: number; z: number; yaw: number; a: SharedLandmarkAssets }> = ({ x, y, z, yaw, a }) => (
  <group position={[x, y, z]} rotation={[0, yaw, 0]} name="w2-showroom">
    {/* Glass Pavilion & Roof */}
    <mesh geometry={a.boxGeo} material={a.concreteMat} position={[0, 0.15, -5]} scale={[13, 0.3, 10]} receiveShadow />
    <mesh geometry={a.boxGeo} material={a.darkWallMat} position={[0, 5.4, -5]} scale={[13.4, 0.45, 10.4]} castShadow />
    <mesh geometry={a.boxGeo} material={a.goldMat} position={[0, 5.65, 0.25]} scale={[13.4, 0.18, 0.2]} />
    <mesh geometry={a.boxGeo} material={a.glassMat} position={[-6.4, 2.7, -5]} scale={[0.16, 5.1, 9.8]} />
    <mesh geometry={a.boxGeo} material={a.glassMat} position={[6.4, 2.7, -5]} scale={[0.16, 5.1, 9.8]} />
    <mesh geometry={a.boxGeo} material={a.darkWallMat} position={[0, 2.7, -9.9]} scale={[13, 5.1, 0.2]} />
    {/* Turntable Display Pad */}
    <mesh geometry={a.cylGeo} material={a.concreteMat} position={[0, 0.3, -4.5]} scale={[3.2, 0.25, 3.2]} />
    <mesh geometry={a.ringGeo} material={a.goldMat} position={[0, 0.44, -4.5]} rotation={[-Math.PI / 2, 0, 0]} scale={[2.7, 2.7, 1]} />
    {VEHICLE_MODELS_ACTIVE && (
      <group position={[0, 0.12, -4.5]}>
        <React.Suspense fallback={null}>
          <ShowroomShowcaseCar />
        </React.Suspense>
      </group>
    )}
    <mesh geometry={a.ringGeo} material={a.goldMat} position={[0, 0.05, 1.8]} rotation={[-Math.PI / 2, 0, 0]} />
    <pointLight position={[0, 4.8, -4.5]} color="#fde68a" distance={16} decay={2} intensity={2.2} />
  </group>
);

const EagleSquareLandmark: React.FC<{ x: number; y: number; z: number; yaw: number; a: SharedLandmarkAssets }> = ({ x, y, z, yaw, a }) => (
  <group position={[x, y, z]} rotation={[0, yaw, 0]} name="cbd-eagle-square">
    {/* Ceremonial Parade Ground & Podium */}
    <mesh geometry={a.boxGeo} material={a.concreteMat} position={[0, 0.2, -6]} scale={[18, 0.4, 12]} receiveShadow />
    <mesh geometry={a.boxGeo} material={a.whiteFlagMat} position={[0, 1.0, -7]} scale={[5.5, 1.4, 3.2]} castShadow />
    {/* Ceremonial Arches */}
    <mesh geometry={a.boxGeo} material={a.whiteFlagMat} position={[-6.5, 4.5, -6]} scale={[1.2, 9, 1.2]} castShadow />
    <mesh geometry={a.boxGeo} material={a.whiteFlagMat} position={[6.5, 4.5, -6]} scale={[1.2, 9, 1.2]} castShadow />
    <mesh geometry={a.boxGeo} material={a.greenFlagMat} position={[0, 9.2, -6]} scale={[14.8, 1.1, 1.4]} castShadow />
    {/* Green-White-Green National Banners */}
    <mesh geometry={a.boxGeo} material={a.greenFlagMat} position={[-3.2, 5.2, -6]} scale={[1.4, 4.4, 0.2]} />
    <mesh geometry={a.boxGeo} material={a.whiteFlagMat} position={[-1.8, 5.2, -6]} scale={[1.4, 4.4, 0.2]} />
    <mesh geometry={a.boxGeo} material={a.greenFlagMat} position={[-0.4, 5.2, -6]} scale={[1.4, 4.4, 0.2]} />
    <mesh geometry={a.ringGeo} material={a.greenFlagMat} position={[0, 0.06, 1.5]} rotation={[-Math.PI / 2, 0, 0]} />
  </group>
);

const CbdMarkerMonument: React.FC<{ x: number; y: number; z: number; yaw: number; mat: THREE.MeshStandardMaterial; a: SharedLandmarkAssets; name: string }> = ({ x, y, z, yaw, mat, a, name }) => (
  <group position={[x, y, z]} rotation={[0, yaw, 0]} name={name}>
    <mesh geometry={a.boxGeo} material={a.concreteMat} position={[0, 0.5, -2]} scale={[3.4, 1.0, 2.2]} castShadow />
    <mesh geometry={a.boxGeo} material={mat} position={[0, 2.1, -2]} scale={[2.6, 2.0, 0.4]} />
    <mesh geometry={a.ringGeo} material={mat} position={[0, 0.06, 1.2]} rotation={[-Math.PI / 2, 0, 0]} />
  </group>
);

export const Wuse2Landmarks: React.FC = () => {
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const cbdLoaded = tileStore.has('cbd');
  const assets = useMemo(() => getAssets(), []);

  useEffect(() => {
    const offs = FLAGSHIP_VENUES.map((v) =>
      registerInteractable({
        id: `flagship_${v.id}`,
        label: () =>
          v.id === 'w2-showroom' ? `${v.name} (Open Dealership)` : v.name,
        icon: v.icon,
        s: 0,
        u: 0,
        radius: 3.4,
        priority: 8,
        location: 'wuse-2',
        at: () => [v.x, v.z],
        run: () =>
          v.id === 'w2-showroom'
            ? { open: { kind: 'dealership' } }
            : { open: { kind: 'landmark', venueId: v.id } },
      }),
    );
    return () => offs.forEach((off) => off());
  }, []);

  const yAt = (x: number, z: number) => {
    const t = tileAt(x, z);
    return t ? t.groundY(x, z) : groundY(x, z);
  };

  const club = flagshipVenueById('w2-nightclub')!;
  const studio = flagshipVenueById('w2-studio')!;
  const showroom = flagshipVenueById('w2-showroom')!;
  const eagle = flagshipVenueById('cbd-eagle-square')!;
  const towers = flagshipVenueById('cbd-skyscrapers')!;
  const vault = flagshipVenueById('cbd-vault')!;

  return (
    <group name="wuse2-flagship-landmarks">
      <NightclubBuilding x={club.x} y={yAt(club.x, club.z)} z={club.z} yaw={club.yaw} a={assets} />
      <StudioBuilding x={studio.x} y={yAt(studio.x, studio.z)} z={studio.z} yaw={studio.yaw} a={assets} />
      <ShowroomBuilding x={showroom.x} y={yAt(showroom.x, showroom.z)} z={showroom.z} yaw={showroom.yaw} a={assets} />
      {cbdLoaded && (
        <>
          <EagleSquareLandmark x={eagle.x} y={yAt(eagle.x, eagle.z)} z={eagle.z} yaw={eagle.yaw} a={assets} />
          <CbdMarkerMonument x={towers.x} y={yAt(towers.x, towers.z)} z={towers.z} yaw={towers.yaw} mat={assets.neonCyanMat} a={assets} name="cbd-skyscrapers" />
          <CbdMarkerMonument x={vault.x} y={yAt(vault.x, vault.z)} z={vault.z} yaw={vault.yaw} mat={assets.neonRedMat} a={assets} name="cbd-vault" />
        </>
      )}
    </group>
  );
};
