import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { physicsWorld } from '../../engine/physics/collision';
import { BuildingPlacement } from '../buildings/BuildingShell';
import { MamaChidiShop } from '../buildings/MamaChidiShop';
import { RestaurantBuilding } from '../buildings/RestaurantBuilding';
import { StarterHome } from '../buildings/StarterHomeBuilding';
import { CanvasTextPanel } from '../components/CanvasTextPanel';
import { earthTexture } from '../components/earthTexture';
import { markShadowsDirty } from '../wuse2/geo/shadowDirty';
import { tileAt, tileStore } from '../wuse2/tiles/tileStore';
import { DELIVERY_JOB, neighboursOf, useEconomy } from '../../gameplay/demoEconomy';
import { StreetNpcLayer } from '../StreetNpcLayer';
import { BeaconAt } from '../streetlife/RouteMarkers';
import { communityJobPoint } from './jobPoint';
import { buildCommunityResidents, neighbourResidents } from './residents';
import { NEIGHBOUR_ROSTER } from '../../gameplay/housing';
import { PARCEL_DESK, onCommunityStreet, COMMUNITY_BUILDINGS, COMMUNITY_TILES, EARTH_H, FOOT_LANES, FORECOURT, PLOT, SURFACE_H, communityColliders, plotToWorld, type PlotRect } from './communityPlan';
import { LIGHTS, STREET_LAYERS, TREES } from './streetscape';
import { GeoRoads } from '../wuse2/GeoRoads';
import { solarLightGeometry } from '../wuse2/geo/furnitureMeshes';
import { furnitureLamps } from '../wuse2/geo/furnitureLamps';
import { UploadedTrees } from '../UploadedTrees';
import { addLamps, wetWithRain } from '../../engine/sky/nightLights';
import { PART_SIZE, ROOMS_ALLOWED, SHANTY, wallRect, type PartId } from './shanty';
import { NEIGHBOUR_ROOMS, SLUM_ROOM_INDEX } from './slumRoomPlan';
import { SlumRoom } from './SlumRoom';

/**
 * New Dawn Community in the world of Wuse II (communityPlan.ts): its earth, streets and lanes, street lights, trees, the starter home, the two
 * shops, a water point and a bus stop. Drawn and solid only while the player is near and its two sections are loaded.
 * The rooms on the west side use an unlicensed model: development and the owner's private test app only (shanty.ts).
 */
const NEAR = 260, FAR = 300;
const PREFIX = 'ndc_';
const KIT = '/models/dev-only/slum-kit.glb';
declare const __SLUM_KIT__: boolean;
/**
 * Whether the rooms' model is on this machine (vite.config.ts looks when the server starts). It is never in the
 * repository (shanty.ts), so a copy from GitHub has no rooms on the west side, and no walls for them, and never asks for
 * the missing file.
 */
const KIT_PRESENT = typeof __SLUM_KIT__ !== 'undefined' && __SLUM_KIT__;
const terrainY = (x: number, z: number) => tileAt(x, z)?.groundY(x, z) ?? 0;

const mats = {
  earth: new THREE.MeshStandardMaterial({ color: '#a27650', roughness: 1 }),
  lane: new THREE.MeshStandardMaterial({ color: '#b98e66', roughness: 1 }),
  concrete: new THREE.MeshStandardMaterial({ color: '#b5b0a6', roughness: 0.9 }),
  post: new THREE.MeshStandardMaterial({ color: '#47525e', roughness: 0.6, metalness: 0.4 }),
  tank: new THREE.MeshStandardMaterial({ color: '#1f2a37', roughness: 0.55 }),
  roof: new THREE.MeshStandardMaterial({ color: '#7d8a94', roughness: 0.5, metalness: 0.4 }),
  wood: new THREE.MeshStandardMaterial({ color: '#8a6240', roughness: 0.8 }),
};

/** Metres that one earth texture covers. */
const EARTH_REPEAT = 7;
mats.earth.map = mats.lane.map = earthTexture();

/** Plot rectangles laid on the terrain, one mesh. */
function draped(rects: PlotRect[], lift: number, step = 3) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [x0, z0, x1, z1] of rects) {
    const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step)), base = pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [x, z] = plotToWorld(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz);
      pos.push(x, terrainY(x, z) + lift, z);
      uv.push((x - PLOT.x0) / EARTH_REPEAT, (z - PLOT.z0) / EARTH_REPEAT);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const Ground: React.FC = () => {
  const g = useMemo(() => ({
    earth: draped([[0, 0, 150, 150]], EARTH_H),
    lane: draped(FOOT_LANES, SURFACE_H),
    concrete: draped([FORECOURT], SURFACE_H),
  }), []);
  useEffect(() => {
    const undo = [mats.earth, mats.lane, mats.concrete].map((m) => wetWithRain(m, 0.72));
    return () => { undo.forEach((f) => f()); Object.values(g).forEach((q) => q.dispose()); };
  }, [g]);
  return <>{(Object.keys(g) as (keyof typeof g)[]).map((k) => <mesh key={k} geometry={g[k]} material={mats[k]} receiveShadow />)}</>;
};

/** The solar street lights (one draw call; the sky lights them at night) and the trees. */
const Greenery: React.FC = () => {
  const { lights, trees, mesh } = useMemo(() => {
    const at = (px: number, pz: number) => { const [x, z] = plotToWorld(px, pz); return { x, y: terrainY(x, z) + EARTH_H, z }; };
    const lights = LIGHTS.map(([px, pz, yaw]) => ({ ...at(px, pz), yaw }));
    const mesh = new THREE.InstancedMesh(solarLightGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }), lights.length), M = new THREE.Matrix4();
    lights.forEach((l, i) => mesh.setMatrixAt(i, M.makeRotationY(l.yaw).setPosition(l.x, l.y, l.z)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return { lights, mesh, trees: TREES.map(({ px, pz, height, yaw, model }) => ({ ...at(px, pz), height, yaw, model })) };
  }, []);
  useEffect(() => {
    const off = addLamps(furnitureLamps(lights));
    return () => { off(); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); };
  }, [lights, mesh]);
  return <><primitive object={mesh} dispose={null} /><UploadedTrees sites={trees} /></>;
};

/** The water point and the bus stop: simple original shapes. [plot x, plot z] */
const WATER: [number, number] = [121.5, 76], STOP: [number, number] = [118, 22], BOARD: [number, number] = [118, 14.5];

const Extras: React.FC = () => {
  const at = ([px, pz]: [number, number]): [number, number, number] => { const [x, z] = plotToWorld(px, pz); return [x, terrainY(x, z), z]; };
  return (
    <>
      {/* water tank on its stand, with two taps over a concrete apron */}
      <group position={at(WATER)}>
        <mesh position={[0, 0.06, 0]} material={mats.concrete} receiveShadow><boxGeometry args={[4, 0.16, 4]} /></mesh>
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x * 0.85, 1.3, z * 0.85]} material={mats.post} castShadow><boxGeometry args={[0.1, 2.4, 0.1]} /></mesh>)}
        <mesh position={[0, 2.5, 0]} material={mats.post} castShadow><boxGeometry args={[2, 0.1, 2]} /></mesh>
        <mesh position={[0, 3.4, 0]} material={mats.tank} castShadow><cylinderGeometry args={[0.9, 0.9, 1.7, 20]} /></mesh>
        {[-0.5, 0.5].map((z) => <mesh key={z} position={[-0.95, 0.95, z]} material={mats.roof}><boxGeometry args={[0.28, 0.06, 0.06]} /></mesh>)}
      </group>
      {/* bus and ride stop: a shelter open to the street */}
      <group position={at(STOP)}>
        {[-1.8, 1.8].map((z) => <mesh key={z} position={[0.9, 1.25, z]} material={mats.post} castShadow><boxGeometry args={[0.1, 2.5, 0.1]} /></mesh>)}
        <mesh position={[0.2, 2.5, 0]} material={mats.roof} castShadow><boxGeometry args={[1.9, 0.08, 4.2]} /></mesh>
        <mesh position={[0.65, 0.48, 0]} material={mats.wood} castShadow><boxGeometry args={[0.45, 0.07, 3]} /></mesh>
        {[-1.2, 1.2].map((z) => <mesh key={z} position={[0.65, 0.22, z]} material={mats.post}><boxGeometry args={[0.35, 0.45, 0.08]} /></mesh>)}
        <CanvasTextPanel position={[-0.78, 2.32, 0]} rotation={[0, -Math.PI / 2, 0]} width={2.6} height={0.34} background="#0f3d2e" radius={0.1} lines={[{ text: 'BUS STOP', size: 0.55, weight: 800, color: '#ffffff' }]} />
      </group>
      {/* the name board, facing the car that has just turned in from the lane */}
      <group position={at(BOARD)}>
        {[-2, 2].map((x) => <mesh key={x} position={[x, 1.3, 0]} material={mats.post} castShadow><boxGeometry args={[0.1, 2.6, 0.1]} /></mesh>)}
        <mesh position={[0, 2.1, 0]} material={mats.wood} castShadow><boxGeometry args={[4.4, 1.1, 0.08]} /></mesh>
        <CanvasTextPanel position={[0, 2.1, -0.06]} rotation={[0, Math.PI, 0]} width={4.2} height={0.95} background="#0f3d2e" border={{ color: '#d4af37', width: 0.03 }} radius={0.06} lines={[{ text: 'NEW DAWN', size: 0.4, weight: 800, color: '#ffffff' }, { text: 'COMMUNITY', size: 0.26, weight: 700, color: '#d4af37', letterSpacing: 0.1 }]} />
      </group>
    </>
  );
};

/** The parcel desk: a table under a small roof, open to the street on its west side. */
const ParcelDesk: React.FC = () => {
  const [x, z] = plotToWorld(...PARCEL_DESK);
  return (
    <group position={[x, terrainY(x, z), z]}>
      <mesh position={[0.1, 0.04, 0]} material={mats.concrete} receiveShadow><boxGeometry args={[2.2, 0.12, 3]} /></mesh>
      <mesh position={[0, 0.95, 0]} material={mats.wood} castShadow><boxGeometry args={[0.7, 0.07, 2.2]} /></mesh>
      <mesh position={[-0.28, 0.5, 0]} material={mats.wood}><boxGeometry args={[0.05, 0.85, 2.1]} /></mesh>
      {[[-0.75, -1.35], [-0.75, 1.35], [0.95, -1.35], [0.95, 1.35]].map(([px, pz]) => <mesh key={`${px}${pz}`} position={[px, 1.2, pz]} material={mats.post} castShadow><boxGeometry args={[0.08, 2.4, 0.08]} /></mesh>)}
      <mesh position={[0.1, 2.44, 0]} material={mats.roof} castShadow><boxGeometry args={[2.1, 0.07, 3.1]} /></mesh>
      <CanvasTextPanel position={[-0.98, 2.2, 0]} rotation={[0, -Math.PI / 2, 0]} width={2.5} height={0.36} background="#0f3d2e" radius={0.1} lines={[{ text: 'PARCEL DESK', size: 0.55, weight: 800, color: '#ffffff' }]} />
    </group>
  );
};

/** Amber marker at the first job's next point while the player is here. */
const JobMarker: React.FC = () => {
  const p = communityJobPoint(useEconomy().job?.state);
  if (!p) return null;
  const y = p.indoors ? COMMUNITY_BUILDINGS[0].floorY : terrainY(p.x, p.z) + SURFACE_H;
  return <BeaconAt position={[p.x, y + 0.03, p.z]} radius={DELIVERY_JOB.interactRadius} color="#f5a623" />;
};

const residentGround = (x: number, z: number) => physicsWorld.getGroundHeight(x, z);

/** One instanced mesh per kind of part: the whole settlement is a few draw calls. */
const Rooms: React.FC = () => {
  const { nodes } = useGLTF(KIT) as unknown as { nodes: Record<string, THREE.Mesh> };
  const meshes = useMemo(() => (Object.keys(PART_SIZE) as PartId[]).map((part) => {
    const src = nodes[part], list = SHANTY.filter((p, i) => p.part === part && i !== SLUM_ROOM_INDEX), m = new THREE.InstancedMesh(src.geometry, src.material, list.length);
    const M = new THREE.Matrix4();
    list.forEach((p, i) => { const r = wallRect(p); M.makeRotationY((p.turn * Math.PI) / 2).setPosition(p.x, Math.min(...[[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]].map(([x, z]) => terrainY(x, z))) + EARTH_H, p.z); m.setMatrixAt(i, M); });
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    return m;
  }), [nodes]);
  useEffect(() => { markShadowsDirty(); return () => meshes.forEach((m) => m.dispose()); }, [meshes]);
  return <>{meshes.map((m) => <primitive key={m.uuid} object={m} dispose={null} />)}</>;
};

function addColliders() {
  const box = (id: string, r: { x0: number; z0: number; x1: number; z1: number }, y: number, h: number, label?: string) =>
    physicsWorld.addPolygon(PREFIX + id, [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]], y - 0.3, y + h, label);
  const ceilings = COMMUNITY_BUILDINGS.map((b) => ({ min: new THREE.Vector2(b.at[0] - b.def.width / 2, b.at[1] - b.def.depth / 2), max: new THREE.Vector2(b.at[0] + b.def.width / 2, b.at[1] + b.def.depth / 2), y: b.floorY + b.def.ceiling }));
  COMMUNITY_BUILDINGS.forEach((b) => communityColliders(b).forEach((c, i) => box(`${b.def.id}_${i}`, c, b.floorY, c.h, c.label)));
  physicsWorld.ceilings.push(...ceilings);
  const post = (id: string, [px, pz]: [number, number], dx: number, dz: number, r: number, h: number, label: string) => { const [x, z] = plotToWorld(px + dx, pz + dz), y = terrainY(x, z); physicsWorld.addCircle(PREFIX + id, x, z, r, y - 0.3, y + h, label); };
  post('desk', PARCEL_DESK, 0.1, 0, 0.75, 1, 'Parcel desk');
  post('water', WATER, 0, 0, 1.25, 4, 'Water tank');
  for (const z of [-1.8, 1.8]) post(`stop${z}`, STOP, 0.9, z, 0.1, 2.5, 'Bus stop');
  for (const x of [-2, 2]) post(`board${x}`, BOARD, x, 0, 0.1, 2.6, 'Name board');
  LIGHTS.forEach(([px, pz], i) => post(`light${i}`, [px, pz], 0, 0, 0.2, 8.5, 'Street light'));
  TREES.forEach((t, i) => post(`tree${i}`, [t.px, t.pz], 0, 0, 0.25, 3, 'Tree'));
  if (ROOMS_ALLOWED && KIT_PRESENT) SHANTY.forEach((p, i) => {
    if (i === SLUM_ROOM_INDEX) return; // the player's room stands here, built in code (SlumRoom.tsx)
    const y = terrainY(p.x, p.z), s = PART_SIZE[p.part];
    if (s.round) physicsWorld.addCircle(`${PREFIX}room_${i}`, p.x, p.z, 0.5, y - 0.3, y + s.height, 'Barrels and crates');
    else box(`room_${i}`, wallRect(p), y, s.height, 'Room');
  });
  return () => {
    physicsWorld.removeById(PREFIX);
    physicsWorld.ceilings = physicsWorld.ceilings.filter((c) => !ceilings.includes(c));
  };
}

const Content: React.FC<{ active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ active, lowQuality, focusRef }) => {
  useLayoutEffect(() => { const off = addColliders(); markShadowsDirty(); return off; }, []);
  // the people of New Dawn, and the neighbours who have moved in next to the player's room since (gameplay/housing.ts)
  const moved = neighboursOf(useEconomy()).list;
  const movedKey = moved.map((n) => n.id).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const buildResidents = useMemo(() => () => [...buildCommunityResidents(), ...neighbourResidents(moved, NEIGHBOUR_ROSTER, NEIGHBOUR_ROOMS)], [movedKey]);
  const [shop, kitchen, home] = useMemo(() => COMMUNITY_BUILDINGS.map((b) => ({ position: [b.at[0], b.floorY, b.at[1]] as [number, number, number], rotationY: 0 })), []);
  return (
    <group name="new-dawn-community">
      <Ground />
      <GeoRoads groundY={terrainY} show layers={STREET_LAYERS} />
      <Greenery />
      <Extras />
      <ParcelDesk />
      {active && <JobMarker />}
      <React.Suspense fallback={null}>
        <StreetNpcLayer district="wuse-2" quality={lowQuality ? 'low' : 'medium'} buildSpecs={buildResidents} groundY={residentGround} isCarriageway={onCommunityStreet} />
      </React.Suspense>
      <BuildingPlacement.Provider value={shop}><MamaChidiShop playerRef={focusRef} /></BuildingPlacement.Provider>
      <BuildingPlacement.Provider value={kitchen}><RestaurantBuilding playerRef={focusRef} active={active} lowQuality={lowQuality} /></BuildingPlacement.Provider>
      <BuildingPlacement.Provider value={home}><StarterHome playerRef={focusRef} /></BuildingPlacement.Provider>
      {ROOMS_ALLOWED && KIT_PRESENT && <React.Suspense fallback={null}><Rooms /></React.Suspense>}
      <SlumRoom terrainY={terrainY} />
    </group>
  );
};

export const NewDawnCommunity: React.FC<{ active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = (props) => {
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const [near, setNear] = useState(false), nearRef = useRef(false);
  useFrame(() => {
    const p = props.focusRef.current, dx = Math.max(PLOT.x0 - p.x, 0, p.x - PLOT.x1), dz = Math.max(PLOT.z0 - p.z, 0, p.z - PLOT.z1);
    const next = Math.hypot(dx, dz) < (nearRef.current ? FAR : NEAR);
    if (next !== nearRef.current) { nearRef.current = next; setNear(next); }
  });
  return near && COMMUNITY_TILES.every((id) => tileStore.has(id)) ? <Content {...props} /> : null;
};
