import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DisposeOnLeave } from '../DisposeOnLeave';
import { MusicBillboard } from '../effects/MusicBillboard';
import { RoadBillboards } from '../effects/RoadBillboards';
import { StreetNpcLayer } from '../StreetNpcLayer';
import { buildWuse2NpcSpecs } from './wuse2Npcs';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { districtById, placeById, roadExits, streamDecision, type PlaceRecord } from '@naija-life/shared';
import { districtMap, type MapRoad } from '../mapData';
import { physicsWorld } from '../../engine/physics/collision';
import { GeoRoads, prepareWuse2Roads } from './GeoRoads';
import { StyledBuildings, prewarmWuse2BuildingsAsync } from './GeoBuildings';
import { KitBuildings } from './kit/KitBuildings';
import { Wuse2EstateCopies } from './Wuse2EstateCopies';
import { CityGate } from '../link/CityGate';
import { EstateInWuse } from '../link/EstateInWuse';
import { WUSE2_COPY_IDS } from './wuse2CopyPlan';
import { MODEL_SITE_IDS } from './modelSites';
import { Wuse2ModelSites } from './Wuse2ModelSites';
import { GeoStreetFurniture } from './GeoStreetFurniture';
import { GeoVegetation, ajesaVegetationPlan } from './GeoVegetation';
import { GeoDistrict } from './GeoDistrict';
import { TerrainMesh, prepareWuse2Terrain } from './TerrainMesh';
import { StreetFeatures } from './StreetFeatures';
import { GeoTiles } from './tiles/GeoTiles';
import { NewDawnCommunity } from '../community/NewDawnCommunity';
import { COMMUNITY_NAME, communityPlaceName } from '../community/communityPlan';
import { SLUM_ROOM_NUMBER, inSlumRoom } from '../community/slumRoomPlan';
import { SELF_ID, tenancyOf, useEconomy } from '../../gameplay/demoEconomy';
import { AdzopeTown } from '../town/AdzopeTown';
import { TOWN_ALLOWED, TOWN_NAME, inTown } from '../town/townPlan';
import { arrival, tileAt, tileStore } from './tiles/tileStore';
import { hudArea } from '../hudArea';
import { keptNear } from './tiles/tileCache';
import { useDistrictNameAt } from '../districtAt';
import { useAbujaNetwork } from '../link/networkStore';
import type { DistrictEnv } from './geo/district';
import { layerGrid } from './geo/layerGrid';
import { ringsWithin } from './geo/ringIndex';
import { inSlices, setPace, type Job } from '../../engine/timeSlice';
import { prepareSky, skyEnvironment } from '../../engine/sky/skyDome';
import { uploadInTurn } from '../../engine/scene/warmScene';
import { addLamps } from '../../engine/sky/nightLights';
import { WorldSky, sunlight } from '../sky/WorldSky';
import { furnitureLamps } from './geo/furnitureLamps';
import { markShadowsDirty, takeShadowsDirty } from './geo/shadowDirty';
import { BOUNDS, BOUTIQUE_ID, D, DETAIL_IDS, OBSTACLES, ROAD_GRAPH, ROAD_LAYERS, ROAD_META, STYLED_BUILDINGS, T, groundY, onDrivableLayer, onLayer, onRoadSurface, roadDistance, wuse2Ground } from './wuse2Data';
import { prepareWuse2BuildingPrisms, registerAjesaColliders, registerDistrictColliders, registerWuse2Base, vehicleFootprint } from './wuse2Physics';
import { FLAGSHIP_VENUES, wuse2PlaceSites } from './wuse2Places';
import { Wuse2Landmarks } from './Wuse2Landmarks';
import { laneSpawns, nearestEdge } from './geo/roadGraph';
import { routeBetween } from './geo/routing';
import { LinkWatcher } from '../link/LinkWatcher';
import { insideEntrance } from '../link/estateDriving';
import { registerLinkWuse, withLinkRoad } from '../link/linkPhysics';
import { LINK_NAME, onLink, onMouth } from '../link/abujaLink';
import { laneOffsets, lanePath } from '../../gameplay/autoDrive';
import { VEHICLE_TYPES } from '../vehicles/vehicleRegistry';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { registerDynamicPlacement, vehicleTransform, type VehiclePlacement } from '../vehicles/vehiclePlacements';
import { accessPointsWorld, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { clearDrivableArea, drivingState, setBeyondArea, setDrivableArea } from '../../gameplay/vehicleDriving';
import { FleetVehicles } from '../vehicles/FleetVehicles';
import { ConvoyVehicle } from '../vehicles/ConvoyVehicle';
import { TrafficLayer } from '../vehicles/TrafficLayer';
import { traffic } from '../../gameplay/traffic';
import { savedVehiclePoses } from '../../gameplay/saveGame';
import { registerInteractable } from '../../gameplay/interactions';
import type { GraphicsQuality } from '../../types';

/**
 * Wuse II — the first playable geographic district (lazy-loaded world module; one location is
 * mounted at a time). Renders the approved environment (GEO-3A roads, GEO-3B buildings and
 * boutique, GEO-3C furniture and vegetation, the district environment), registers its colliders
 * and ground with the shared physics world, places the vertical-slice places and publishes its map
 * data (minimap, Locations app). Drivable cars on the road graph are withheld with the vehicle
 * models (world/vehicles/vehicleAvailability.ts). Uses the shared player, camera, wallet, phone and vehicle systems.
 */
export interface Wuse2WorldProps {
  shadows: boolean;
  shadowMapSize: number;
  quality: GraphicsQuality;
  focusRef: React.MutableRefObject<THREE.Vector3>;
  /** Base physics registered: the player can be placed. */
  onReady?: () => void;
  onInitialViewReady?: (ready: true) => void;
  playActive?: boolean;
}

const DISTRICT = districtById('wuse-2')!;
/** Styled OSM buildings, without those drawn by a copy of an uploaded building (wuse2CopyPlan.ts). */
const STYLED_IDS = D.buildings.map((b) => b.osmId).filter((id) => !WUSE2_COPY_IDS.has(id) && !MODEL_SITE_IDS.has(id)); // (and a building model: modelSites.ts)
const onCarriageway = (x: number, z: number) => onLayer('asphalt', x, z) || onLayer('markings', x, z);
const LAYERS_ALL = { furniture: true, vegetation: true, compounds: true, commercial: true, vehicles: VEHICLE_MODELS_ACTIVE }; // parked cars withheld with the models
// shared cached models (also used in Abuja Estate): never disposed on leaving
const KEEP = ['wuse2-car', 'fleet-vehicles', 'mission-convoy', 'traffic', 'wuse2-street-npcs'];
const BOUTIQUE_CENTRE = ((f) => [f.reduce((t, q) => t + q[0], 0) / f.length, f.reduce((t, q) => t + q[1], 0) / f.length] as [number, number])(D.buildings.find((b) => b.osmId === BOUTIQUE_ID)!.footprint);

const AJESA_ARGS = { buildings: D.buildings, roads: D.roads, terrain: T, roadLayers: ROAD_LAYERS };
/** What arriving in Wuse II works out before it can be drawn or walked on, a step at a time. */
function* prepareWuse2Base(): Job<{ terrain: { geo: THREE.BufferGeometry; mat: THREE.Material }; roadParts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] }> {
  for (const l of Object.values(ROAD_LAYERS)) { layerGrid(l); yield; }
  yield* prepareWuse2BuildingPrisms();
  const terrain = yield* prepareWuse2Terrain(T, groundY);
  const roadParts = yield* prepareWuse2Roads(groundY);
  wuse2PlaceSites(); yield;
  buildWuse2NpcSpecs(); yield;
  ajesaVegetationPlan(AJESA_ARGS); yield;
  return { terrain, roadParts };
}

/** The preparation is running: an arrival waits for it instead of doing the same work again, all at once. */
let preparing = false;
let prewarmWuse2Promise: Promise<void> | null = null;
/**
 * Moves Wuse II's blocking setup ahead of Gate T, split across frame slices:
 *  1. Sky PMREM environment
 *  2. Base building collider prisms (registerWuse2Base becomes <1 ms)
 *  3. Terrain & GeoRoads geometry + procedural textures; place sites, street people's routes, Ajesa Street's plan
 *  4. Terrain & GeoRoads shader pre-compilation, lit as the scene the player is in (both sides have the same lights and fog)
 *  5. StyledBuildings chunked geometry + wall/roof shader pre-compilation; the boutique (worker)
 * Each piece is kept where its component looks for it, so arriving does none of it again.
 */
export function prewarmWuse2(gl?: THREE.WebGLRenderer, camera?: THREE.Camera, scene?: THREE.Scene): Promise<void> {
  if (prewarmWuse2Promise) return prewarmWuse2Promise;
  preparing = true;
  const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 24));
  prewarmWuse2Promise = (async () => {
    if (gl) skyEnvironment(gl);
    await yieldFrame();
    await inSlices(prepareSky());
    await yieldFrame();

    const { terrain, roadParts } = (await inSlices(prepareWuse2Base()))!;
    await yieldFrame();

    const warmScene = scene;
    if (gl && camera && warmScene) {
      // Compile terrain + road materials in tiny batches (2 per frame)
      const stage0Pairs: [THREE.BufferGeometry, THREE.Material][] = [
        [terrain.geo, terrain.mat],
        ...roadParts.map((p): [THREE.BufferGeometry, THREE.Material] => [p.geo, p.mat]),
      ];
      for (let i = 0; i < stage0Pairs.length; i += 2) {
        const sc = new THREE.Scene();
        for (const [geo, mat] of stage0Pairs.slice(i, i + 2)) {
          const m = new THREE.Mesh(geo, mat);
          m.frustumCulled = false;
          m.receiveShadow = true;
          sc.add(m);
        }
        await gl.compileAsync(sc, camera, warmScene).catch(() => undefined);
        await yieldFrame();
      }
    }

    await prewarmWuse2BuildingsAsync({
      buildings: STYLED_BUILDINGS,
      ids: STYLED_IDS,
      detailIds: DETAIL_IDS,
      groundY,
      roadDistance,
      onRoadSurface,
      terrain: T,
      roads: D.roads,
      roadLayers: ROAD_LAYERS,
      gl,
      camera,
      warmScene,
    });

    if (gl && camera && warmScene) {
      // pictures of the ground and roads, one per frame
      const pictures = new Set<THREE.Texture>();
      for (const m of [terrain.mat, ...roadParts.map((p) => p.mat)] as THREE.Material[]) {
        const u = (m.userData?.uniforms ?? {}) as Record<string, { value?: unknown }>;
        for (const v of [...Object.values(m), ...Object.values(u).map((x) => x?.value)]) if (v instanceof THREE.Texture && v.image) pictures.add(v);
      }
      for (const t of pictures) await uploadInTurn(gl, t);
      // the kinds of material first drawn on arriving (GeoStreetFurniture, Places): stand-ins that build the same programs
      const geo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
      geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
      const picture = new THREE.Texture(); picture.colorSpace = THREE.SRGBColorSpace;
      const painted = new THREE.MeshStandardMaterial({ vertexColors: true });
      for (const o of [
        new THREE.InstancedMesh(geo, painted, 1), new THREE.Mesh(geo, painted),
        new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: picture })),
        new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
        new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true })),
      ]) {
        o.receiveShadow = (o.material as THREE.MeshStandardMaterial).vertexColors;
        const sc = new THREE.Scene(); sc.add(o);
        await gl.compileAsync(sc, camera, warmScene).catch(() => undefined);
        await yieldFrame();
      }
    }
  })().finally(() => { preparing = false; });
  return prewarmWuse2Promise;
}

/**
 * Sun or moon (engine/sky; WorldSky.tsx): the shadow area (±80 m, ~8 cm texels at 2048 px) follows
 * the player. The static district is heavy, so the shadow map is not redrawn every frame: it is
 * redrawn when the area moves, when the sun has moved half a degree, when the scene changes, and at most 6 times a second while the
 * player or a car moves (so their shadows follow).
 */
const Sun: React.FC<{ shadows: boolean; size: number; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ shadows, size, focusRef }) => {
  const light = useMemo(() => {
    const l = new THREE.DirectionalLight('#fff4e2', 2.8);
    l.castShadow = true;
    l.shadow.mapSize.set(Math.max(1024, size * 2), Math.max(1024, size * 2));
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = cam.bottom = -80; cam.right = cam.top = 80; cam.near = 100; cam.far = 700;
    l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05;
    return l;
  }, [size]);
  const gl = useThree((s) => s.gl);
  useEffect(() => { light.castShadow = shadows; markShadowsDirty(); }, [light, shadows]);
  useEffect(() => { gl.shadowMap.autoUpdate = false; markShadowsDirty(); return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  const snap = useRef(new THREE.Vector3()), lastMover = useRef(new THREE.Vector3(Infinity, 0, 0)), lastRefresh = useRef(0), turned = useRef(-1);
  useFrame(({ clock }) => {
    const f = focusRef.current, S = 16;
    snap.current.set(Math.round(f.x / S) * S, 0, Math.round(f.z / S) * S);
    snap.current.y = groundY(snap.current.x, snap.current.z);
    light.color.copy(sunlight.colour); light.intensity = sunlight.power;
    if (light.target.position.distanceToSquared(snap.current) > 0.01 || turned.current !== sunlight.turn) {
      turned.current = sunlight.turn;
      light.target.position.copy(snap.current);
      light.position.copy(snap.current).addScaledVector(sunlight.towards, 400);
      light.target.updateMatrixWorld();
      markShadowsDirty();
    }
    const t = clock.elapsedTime;
    if ((f.distanceToSquared(lastMover.current) > 0.04 || Math.abs(drivingState.speed) > 0.2) && t - lastRefresh.current > 1 / 6) { lastMover.current.copy(f); markShadowsDirty(); }
    if (takeShadowsDirty()) { gl.shadowMap.needsUpdate = true; lastRefresh.current = t; }
  });
  return (<><primitive object={light} /><primitive object={light.target} /></>);
};

/** Terrain mesh of the Wuse II window (TerrainMesh.tsx; expansion tiles draw theirs the same way). */
const Terrain: React.FC = () => <TerrainMesh T={T} groundY={groundY} />;
/** Drivable cars (dynamic placements on the road graph near the spawn). */
const CAR_TYPE = 'mercedes_w201' as const;
function carPlacements(): VehiclePlacement[] {
  const s = DISTRICT.spawns[0];
  const spots = laneSpawns(ROAD_GRAPH, { spacing: 25, classes: ['residential', 'unclassified'], ok: (x, z) => onLayer('asphalt', x, z) && physicsWorld.isSpaceFree(x, groundY(x, z), z, 2.6, 1.6) })
    .sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
  const out: VehiclePlacement[] = [];
  for (const sp of spots) {
    if (out.length >= 2) break;
    if (out.some((o) => Math.hypot(o.world!.x - sp.x, o.world!.z - sp.z) < 30)) continue;
    out.push({ key: `w2car${out.length}`, type: CAR_TYPE, s: 0, u: 0, yaw: 0, kind: 'road', world: { x: sp.x, y: groundY(sp.x, sp.z), z: sp.z, yaw: sp.yaw }, drivable: true, location: 'wuse-2' });
  }
  // a saved game puts each car back where it was left (validated: finite and inside the district)
  for (const p of out) {
    const s = savedVehiclePoses.take(p.key);
    if (s && [s.x, s.y, s.z, s.yaw].every(Number.isFinite) && s.x > BOUNDS.min[0] && s.x < BOUNDS.max[0] && s.z > BOUNDS.min[1] && s.z < BOUNDS.max[1]) p.world = { ...s };
  }
  return out;
}

const DrivableCar: React.FC<{ p: VehiclePlacement }> = ({ p }) => {
  const gltf = useGLTF(VEHICLE_TYPES[p.type as typeof CAR_TYPE].farUrl);
  const obj = useMemo(() => { const c = gltf.scene.clone(true); c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); c.matrixAutoUpdate = false; return c; }, [gltf]);
  useFrame(() => { obj.matrix.copy(vehicleTransform(p).matrix); obj.matrixWorldNeedsUpdate = true; });
  // named: its materials are shared with the cached model (Abuja Estate uses it too), never disposed here
  return <group name="wuse2-car"><primitive object={obj} /></group>;
};

const Wuse2Cars: React.FC = () => {
  const [cars] = useState(() => carPlacements());
  useEffect(() => {
    const offs: (() => void)[] = [];
    const size = VEHICLE_TYPES[CAR_TYPE].size;
    const collider = (p: VehiclePlacement) => {
      physicsWorld.removeById(`veh_${p.key}`);
      if (vehicleOccupancy.get().occupied?.instanceId === p.key) return; // no self-collision while driven
      const w = p.world!;
      physicsWorld.addPolygon(`veh_${p.key}`, vehicleFootprint(w.x, w.z, w.yaw, { l: size.length, w: size.width }), w.y - 1, w.y + size.height, 'Car');
    };
    for (const p of cars) {
      offs.push(registerDynamicPlacement(p));
      collider(p);
      // enter at the driver's door (it moves with the car), exit while seated
      offs.push(registerInteractable({
        id: `w2_enter_${p.key}`, label: () => 'Enter car', icon: '🚗', s: 0, u: 0, radius: 1.1, priority: 7, location: 'wuse-2',
        at: () => { const a = accessPointsWorld(p.key)[0]; return a ? [a.world.x, a.world.z] : [p.world!.x, p.world!.z]; },
        available: () => !vehicleOccupancy.get().occupied,
        run: (x, z) => { const r = vehicleOccupancy.enter(p.key, x, z); return r.ok ? { toast: { ok: true, text: r.message } } : r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } }; },
      }));
      offs.push(registerInteractable({
        id: `w2_exit_${p.key}`, label: () => 'Exit car', icon: '🚪', s: 0, u: 0, radius: 6, priority: 20, location: 'wuse-2',
        at: () => [p.world!.x, p.world!.z],
        available: () => vehicleOccupancy.get().occupied?.instanceId === p.key && Math.abs(drivingState.speed) < 1.5,
        run: () => { const r = vehicleOccupancy.exit(); return r.ok ? {} : r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } }; },
      }));
    }
    offs.push(vehicleOccupancy.subscribe(() => cars.forEach(collider)));
    return () => { offs.forEach((o) => o()); cars.forEach((p) => physicsWorld.removeById(`veh_${p.key}`)); };
  }, [cars]);
  return (<>{cars.map((p) => <React.Suspense key={p.key} fallback={null}><DrivableCar p={p} /></React.Suspense>)}</>);
};

/** Vertical-slice places: discovery markers and their interaction points. */
const PLACE_COLOUR: Record<string, string> = { commerce: '#f59e0b', food: '#ef4444', financial: '#10b981', healthcare: '#3b82f6', 'education-public': '#eab308' };
const placeIcon = (p: PlaceRecord) => (p.category === 'financial' ? '🏧' : p.category === 'food' ? '🍢' : p.category === 'healthcare' ? '💊' : p.category === 'education-public' ? '🚕' : '🛒');
/** Level-1 places: what the player is told (the taxi rank points to the Locations app). */
const comingSoon = (p: PlaceRecord) => (p.services.includes('transport') ? `${p.name}: book a taxi from the map (tap the minimap, choose a place, then Directions).` : `${p.name} is opening soon.`);

/** Map data for the minimap and the Locations app: OSM roads and names, data bounds, places. */
function publishMap() {
  const roads: MapRoad[] = D.roads.map((r) => ({ name: r.name, highway: r.highway, widthM: ROAD_META.find((m) => m.osmId === r.osmId)?.widthM ?? 7, points: r.points }));
  const markers = [
    ...wuse2PlaceSites().map((s) => {
      const p = placeById(s.placeId)!;
      const category = ({ commerce: 'shopping', food: 'food', financial: 'banks', healthcare: 'health', 'education-public': 'public' } as const)[p.category as 'commerce'] ?? 'other';
      return { id: s.placeId, label: p.name ?? 'Place', icon: placeIcon(p), colour: PLACE_COLOUR[p.category] ?? '#9ca3af', x: s.x, z: s.z, note: p.level >= 2 ? 'Open' : 'Coming soon', category };
    }),
    ...FLAGSHIP_VENUES.map((v) => ({
      id: v.id,
      label: v.name,
      icon: v.icon,
      colour: v.colour,
      x: v.x,
      z: v.z,
      note: v.note,
      category: v.category,
    })),
  ];
  districtMap.set({
    districtId: 'wuse-2', bounds: BOUNDS, roads, markers, exits: roadExits(roads, BOUNDS),
    source: '© OpenStreetMap contributors',
    route: (ax, az, bx, bz, mode) => routeBetween(ROAD_GRAPH, ax, az, bx, bz, mode),
    lanePath: (r) => lanePath(r.points, laneOffsets(ROAD_GRAPH, r.edgeAt ?? [])),
  });
}
const Places: React.FC<{ onOpenService: (placeId: string) => void }> = ({ onOpenService }) => {
  const sites = useMemo(() => wuse2PlaceSites(), []);
  useEffect(() => {
    const offs = sites.map((s) => {
      const p = placeById(s.placeId)!;
      return registerInteractable({
        id: `w2_place_${s.placeId}`, label: () => (p.services.includes('transport') ? `${p.name}: book a taxi` : p.level >= 2 ? `${p.name}` : `${p.name} (opening soon)`), icon: placeIcon(p),
        s: 0, u: 0, radius: 2.2, priority: 5, location: 'wuse-2', at: () => [s.x, s.z],
        run: () => (p.services.includes('transport') ? { open: { kind: 'map' } } : p.level >= 2 ? { open: { kind: 'service', placeId: s.placeId } } : { toast: { ok: true, text: comingSoon(p) } }),
      });
    });
    ((import.meta.env?.DEV ? window : {}) as unknown as { __wuse2Places?: unknown }).__wuse2Places = sites;
    return () => offs.forEach((o) => o());
  }, [sites]);
  void onOpenService;
  return (
    <group name="wuse2-places">
      {sites.map((s) => {
        const p = placeById(s.placeId)!, y = wuse2Ground(s.x, s.z);
        return (
          <group key={s.placeId} position={[s.x, y, s.z]}>
            <mesh position={[0, 1.2, 0]}><cylinderGeometry args={[0.04, 0.04, 2.4, 6]} /><meshStandardMaterial color="#e5e7eb" /></mesh>
            <mesh position={[0, 2.55, 0]}><sphereGeometry args={[0.22, 16, 12]} /><meshStandardMaterial color={PLACE_COLOUR[p.category] ?? '#9ca3af'} emissive={PLACE_COLOUR[p.category] ?? '#9ca3af'} emissiveIntensity={0.6} /></mesh>
            <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.9, 1.05, 32]} /><meshBasicMaterial color={PLACE_COLOUR[p.category] ?? '#9ca3af'} transparent opacity={0.7} /></mesh>
          </group>
        );
      })}
    </group>
  );
};

const Wuse2WorldImpl: React.FC<Wuse2WorldProps> = ({ shadows, shadowMapSize, quality, focusRef, onReady, onInitialViewReady, playActive = true }) => {
  const [base, setBase] = useState(false);
  // Progressive mount stages eliminate multi-second frame freezes on entry:
  // stage 0: Sky + Terrain + LinkRoad + GeoRoads + FleetVehicles + ConvoyVehicle (instant)
  // stage 1 (180 ms): StyledBuildings (skip heavy nearDetail sub-meshes on Low preset)
  // stage 2 (550 ms): Furniture + Vegetation + Ajesa colliders + Landmarks + Street NPCs
  // stage 3 (1100 ms): GeoDistrict worker + StreetFeatures + GeoTiles + Traffic
  const [mountStage, setMountStage] = useState(0);
  // arriving while the preparation still runs (a fast drive to the gate): the stages start once it is done
  const [prepared, setPrepared] = useState(() => !preparing);
  useEffect(() => {
    if (prepared) return;
    let alive = true;
    const go = () => { if (alive) setPrepared(true); };
    const limit = setTimeout(go, 20000); // never wait on it for good
    void prewarmWuse2Promise?.then(go, go);
    return () => { alive = false; clearTimeout(limit); };
  }, [prepared]);
  useLayoutEffect(() => { setPace(playActive ? 'play' : 'covered'); return () => setPace('play'); }, [playActive]);
  // expansion tiles near where the player arrives stream in the background
  const [tilesReady, setTilesReady] = useState(false);
  // out of Abuja Estate by road: the streets round it are already prepared, so they join at once
  const [streetsAtHand] = useState(() => { const p = arrival.get(); return !!p && keptNear(p.x, p.z, 150).length > 0; });
  // arriving outside the first 600 m window (a map pin, a journey's end on an expansion section): that section's ground
  // must be in before the player is placed, or they are held at the window's edge
  const [arrivalNeedsTiles] = useState(() => {
    const p = arrival.get(), b = DISTRICT.bounds;
    return !!p && !!b && (p.x < b.min[0] || p.x > b.max[0] || p.z < b.min[1] || p.z > b.max[1]);
  });
  const onTilesInitial = useCallback(() => setTilesReady(true), []);
  useEffect(() => {
    if (!prepared) return;
    let alive = true;
    const t1 = setTimeout(() => { if (alive) setMountStage(1); }, 180);
    const t2 = setTimeout(() => { if (alive) setMountStage(2); }, 550);
    const t3 = setTimeout(() => { if (alive) setMountStage(3); }, 1100);
    return () => { alive = false; clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [prepared]);
  // Base physics (ground, bounds, building prisms) and Estate Link collision.
  // Registered in useLayoutEffect so collision & Estate Link ground are live before frame 1 paints.
  useLayoutEffect(() => {
    registerWuse2Base();
    registerLinkWuse(); // Abuja Estate's walls and the first metres of its entrance road
    setDrivableArea(withLinkRoad(onDrivableLayer), 'wuse-2');
    setBeyondArea(insideEntrance);
    publishMap();
    setBase(true);
    return () => { physicsWorld.clearIfOwner('wuse-2'); clearDrivableArea('wuse-2'); vehicleOccupancy.reset(); districtMap.set(null); };
  }, []);
  // Defer Ajesa furniture/tree collider planning out of Frame 1 (200 m away from Gate T)
  useEffect(() => {
    if (!base || mountStage < 2) return;
    const veg = ajesaVegetationPlan(AJESA_ARGS);
    registerAjesaColliders(veg.furniture.p, veg.veg);
    return addLamps(furnitureLamps(veg.furniture.p.lights));
  }, [base, mountStage]);
  // Base physics + Estate Link collision are ready immediately; expansion GeoTiles stream in the background.
  useEffect(() => { if (base && (!arrivalNeedsTiles || tilesReady)) onReady?.(); }, [base, arrivalNeedsTiles, tilesReady, onReady]);
  useEffect(() => { if (base && tilesReady) onInitialViewReady?.(true); }, [base, tilesReady, onInitialViewReady]);
  // where traffic may pull out to pass a parked car: the asphalt
  useEffect(() => traffic.setCarriageway('wuse-2', onCarriageway), []);
  // District plan (worker): walls, gates, hedges, posts, trunks, parked cars; forecourts become drivable.
  const onPlan = useCallback((env: DistrictEnv) => {
    registerDistrictColliders(env);
    const paved = [...env.frontages.map((f) => f.paved), ...env.compounds.filter((c) => c.apron).map((c) => c.apron!)], onPaved = ringsWithin(paved);
    setDrivableArea(withLinkRoad((x, z) => onDrivableLayer(x, z) || onPaved(x, z, 0)), 'wuse-2');
    setBeyondArea(insideEntrance); // (a new drivable area clears it)
    markShadowsDirty();
  }, []);
  return (
    // leaving frees its GPU resources; the car model's materials are shared (cached GLB), so kept
    <DisposeOnLeave name="wuse2-world" keep={KEEP}>
      <WorldSky />
      <Sun shadows={shadows} size={shadowMapSize} focusRef={focusRef} />
      <Terrain />
      <GeoRoads groundY={groundY} show />
      {playActive && <LinkWatcher world="wuse" quality={quality} />}
      {mountStage >= 1 && (
        <>
        <StyledBuildings buildings={STYLED_BUILDINGS} obstacles={OBSTACLES} ids={STYLED_IDS} terrain={T} roads={D.roads} detailIds={DETAIL_IDS} groundY={groundY} roadDistance={roadDistance} onRoadSurface={onRoadSurface} roadLayers={ROAD_LAYERS} show evidence={false} nearDetail={quality !== 'low'} renderLabel={() => null} />
        <KitBuildings buildings={STYLED_BUILDINGS} groundY={groundY} roadDistance={roadDistance} onRoadSurface={onRoadSurface} colliderPrefix="w2kit_" />
        </>
      )}
      {mountStage >= 2 && (
        <>
          <GeoStreetFurniture show evidence={false} buildings={D.buildings} roads={D.roads} terrain={T} roadLayers={ROAD_LAYERS} />
          <GeoVegetation show evidence={false} buildings={D.buildings} roads={D.roads} terrain={T} roadLayers={ROAD_LAYERS} />
        </>
      )}
      {mountStage >= 3 && (
        <GeoDistrict show evidence={false} layers={LAYERS_ALL} terrain={T} boutique={BOUTIQUE_CENTRE} onPlan={onPlan} buildVehicles={VEHICLE_MODELS_ACTIVE} />
      )}
      {base && VEHICLE_MODELS_ACTIVE && <Wuse2Cars />}
      {base && <Places onOpenService={() => undefined} />}
      {base && <Wuse2EstateCopies active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} />}
      {base && <Wuse2ModelSites active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} />}
      {base && <CityGate active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} />}
      {/* Abuja Estate at its place in the city, by Sani Abacha Way */}
      {base && <EstateInWuse active={playActive} quality={quality} shadows={shadows} focusRef={focusRef} />}
      {/* Isolate async GLTF/tile subtrees in local Suspense boundaries so nothing can ever suspend the base world */}
      {base && mountStage >= 2 && <React.Suspense fallback={null}><Wuse2Landmarks /></React.Suspense>}
      {/* after the base physics (it clears the physics world when it registers) */}
      {base && <React.Suspense fallback={null}><FleetVehicles area="wuse-2" groundY={wuse2Ground} proxiesOnly={!playActive} /></React.Suspense>}
      {base && playActive && <React.Suspense fallback={null}><ConvoyVehicle area="wuse-2" groundY={wuse2Ground} /></React.Suspense>}
      {/* traffic signals and bus stops mapped in OSM */}
      {base && mountStage >= 3 && <React.Suspense fallback={null}><StreetFeatures url="/geo/features/wuse-2.json" area="wuse-2" groundY={wuse2Ground} onCarriageway={onCarriageway} colliderPrefix="w2sf_" /></React.Suspense>}
      {/* expansion tiles next to the window, streamed in and out as the player moves */}
      {base && (mountStage >= 3 || streetsAtHand) && <React.Suspense fallback={null}><GeoTiles onInitial={onTilesInitial} /></React.Suspense>}
      {/* the fictional starter neighbourhood south of the district (H03) */}
      {base && mountStage >= 3 && <React.Suspense fallback={null}><NewDawnCommunity active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} /></React.Suspense>}
      {TOWN_ALLOWED && base && mountStage >= 3 && <AdzopeTown lowQuality={quality === 'low'} focusRef={focusRef} />}
      {/* AI traffic on the roads of the area and its loaded tiles */}
      {base && playActive && mountStage >= 3 && tilesReady && <React.Suspense fallback={null}><TrafficLayer /></React.Suspense>}
      {base && playActive && mountStage >= 2 && (
        <React.Suspense fallback={null}>
          <StreetNpcLayer
            district="wuse-2"
            quality={quality}
            buildSpecs={buildWuse2NpcSpecs}
            groundY={wuse2Ground}
            isCarriageway={onCarriageway}
          />
        </React.Suspense>
      )}
      <React.Suspense fallback={null}>
        <MusicBillboard
          position={[
            DISTRICT.spawns[0].x + 14,
            groundY(DISTRICT.spawns[0].x + 14, DISTRICT.spawns[0].z - 12),
            DISTRICT.spawns[0].z - 12,
          ]}
          rotationY={-0.6}
        />
      </React.Suspense>
      {/* roadside billboards on the main roads (game and owner adverts, placed by rule) */}
      {base && mountStage >= 3 && <RoadBillboards />}
    </DisposeOnLeave>
  );
};
export const Wuse2World = React.memo(Wuse2WorldImpl);
export default Wuse2World;

/**
 * District HUD: the district the player is in (OSM district boundaries; an expansion tile can reach into
 * the next district), the road you are on (OSM name, from the road network: Wuse II and the loaded tiles)
 * and speed while driving. Near the edge of what is loaded, it says what lies beyond.
 */
// owner, 22 Dec 2026: the strip names the area and street only (the speed is on the speedometer, the way on the map)
export const Wuse2Hud: React.FC<{ playerX: number; playerZ: number; driving: boolean }> = ({ playerX, playerZ }) => {
  const net = useAbujaNetwork();
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const near = nearestEdge(net?.graph ?? ROAD_GRAPH, playerX, playerZ, 25);
  const inWuse = playerX >= BOUNDS.min[0] && playerX <= BOUNDS.max[0] && playerZ >= BOUNDS.min[1] && playerZ <= BOUNDS.max[1];
  const road = onLink(playerX, playerZ) || (onMouth(playerX, playerZ) && !near) ? LINK_NAME : near?.edge.name ?? (near ? 'unnamed road' : null);
  const districtName = useDistrictNameAt(playerX, playerZ);
  // New Dawn Community (H03) is fictional: its own name stands there, never a real district's
  const econ = useEconomy();
  const community = TOWN_ALLOWED && inTown(playerX, playerZ) ? TOWN_NAME
    : inSlumRoom(playerX, playerZ) ? `${COMMUNITY_NAME} · Room ${SLUM_ROOM_NUMBER}${tenancyOf(econ, 'slum_room') ? ', your room' : ', to let'}`
    : communityPlaceName(playerX, playerZ, econ.home.ownerId === SELF_ID);
  const district = community ?? districtName ?? DISTRICT.displayName;
  // FCT road-only ground (stage A1): the top bar names the real district there, not the area that was loaded
  const onFct = !community && !!tileAt(playerX, playerZ)?.entry.fct;
  const topLabel = onFct ? `${districtName ?? 'Abuja'} · roads only` : null;
  useEffect(() => { hudArea.set(topLabel); }, [topLabel]);
  useEffect(() => () => hudArea.set(null), []);
  // the edge of the loaded area (Wuse II and its loaded tiles): what lies beyond (unmapped today)
  const loaded = (x: number, z: number) => (x >= BOUNDS.min[0] && x <= BOUNDS.max[0] && z >= BOUNDS.min[1] && z <= BOUNDS.max[1]) || tileStore.list().some((t) => t.inside(x, z));
  const nearEdge = [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([dx, dz]) => !loaded(playerX + dx, playerZ + dz));
  const stream = streamDecision('abuja-geo', playerX, playerZ, 12); // the spawn is 15 m from the south edge
  const edge = !nearEdge ? null : inWuse && stream.kind === 'edge' && stream.beyond !== 'unmapped' ? `Entering ${stream.beyond.displayName}` : "You've reached the edge of the area open to explore. More of Abuja is coming soon.";
  return (
    <div className="glass-panel" data-testid="wuse2-hud" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', padding: '4px 10px', fontSize: '0.72rem', color: '#e5e7eb', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
      {edge && <div data-testid="map-edge" style={{ color: '#fcd34d' }}>{edge}</div>}
      <b data-testid="hud-district">{district}</b>{road && !community ? ` · ${road}` : ''}
    </div>
  );
};

/** Player spawn of Wuse II (registry). */
export const WUSE2_SPAWN = { x: DISTRICT.spawns[0].x, y: DISTRICT.spawns[0].y, z: DISTRICT.spawns[0].z };
export const WUSE2_BOUNDS = BOUNDS;
