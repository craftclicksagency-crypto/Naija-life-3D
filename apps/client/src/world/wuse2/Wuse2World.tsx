import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DisposeOnLeave } from '../DisposeOnLeave';
import { MusicBillboard } from '../effects/MusicBillboard';
import { StreetNpcLayer } from '../StreetNpcLayer';
import { buildWuse2NpcSpecs } from './wuse2Npcs';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { districtById, placeById, roadExits, streamDecision, type PlaceRecord } from '@naija-life/shared';
import { districtMap, type MapRoad } from '../mapData';
import { physicsWorld } from '../../engine/physics/collision';
import { GeoRoads, ensureWuse2RoadParts } from './GeoRoads';
import { StyledBuildings, prewarmWuse2BuildingsAsync } from './GeoBuildings';
import { Wuse2EstateCopies } from './Wuse2EstateCopies';
import { LinkGate } from '../link/LinkGate';
import { WUSE2_COPY_IDS } from './wuse2CopyPlan';
import { GeoStreetFurniture } from './GeoStreetFurniture';
import { GeoVegetation, ajesaVegetationPlan } from './GeoVegetation';
import { GeoDistrict } from './GeoDistrict';
import { TerrainMesh, ensureWuse2TerrainResources } from './TerrainMesh';
import { StreetFeatures } from './StreetFeatures';
import { GeoTiles } from './tiles/GeoTiles';
import { NewDawnCommunity } from '../community/NewDawnCommunity';
import { communityPlaceName } from '../community/communityPlan';
import { tileStore } from './tiles/tileStore';
import { useDistrictNameAt } from '../districtAt';
import { useAbujaNetwork } from '../link/networkStore';
import type { DistrictEnv } from './geo/district';
import { distToRing } from './geo/streetFurniture';
import { markShadowsDirty, takeShadowsDirty } from './geo/shadowDirty';
import { BOUNDS, BOUTIQUE_ID, D, DETAIL_IDS, OBSTACLES, ROAD_GRAPH, ROAD_LAYERS, ROAD_META, STYLED_BUILDINGS, T, groundY, onDrivableLayer, onLayer, onRoadSurface, roadDistance, wuse2Ground } from './wuse2Data';
import { ensureWuse2BuildingPrisms, registerAjesaColliders, registerDistrictColliders, registerWuse2Base, vehicleFootprint } from './wuse2Physics';
import { FLAGSHIP_VENUES, wuse2PlaceSites } from './wuse2Places';
import { Wuse2Landmarks } from './Wuse2Landmarks';
import { laneSpawns, nearestEdge } from './geo/roadGraph';
import { routeBetween } from './geo/routing';
import { LinkRoad } from '../link/LinkRoad';
import { LinkWatcher } from '../link/LinkWatcher';
import { registerLinkWuse, withLinkRoad } from '../link/linkPhysics';
import { LINK_CENTRELINE, LINK_NAME, T as LINK_GATE, onLink } from '../link/abujaLink';
import { laneOffsets, lanePath } from '../../gameplay/autoDrive';
import { VEHICLE_TYPES } from '../vehicles/vehicleRegistry';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { registerDynamicPlacement, vehicleTransform, type VehiclePlacement } from '../vehicles/vehiclePlacements';
import { accessPointsWorld, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { clearDrivableArea, drivingState, setDrivableArea } from '../../gameplay/vehicleDriving';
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
const STYLED_IDS = D.buildings.map((b) => b.osmId).filter((id) => !WUSE2_COPY_IDS.has(id));
const onCarriageway = (x: number, z: number) => onLayer('asphalt', x, z) || onLayer('markings', x, z);
const LAYERS_ALL = { furniture: true, vegetation: true, compounds: true, commercial: true, vehicles: VEHICLE_MODELS_ACTIVE }; // parked cars withheld with the models
// shared cached models (also used in Abuja Estate): never disposed on leaving
const KEEP = ['wuse2-car', 'fleet-vehicles', 'mission-convoy', 'traffic', 'wuse2-street-npcs'];
const BOUTIQUE_CENTRE = ((f) => [f.reduce((t, q) => t + q[0], 0) / f.length, f.reduce((t, q) => t + q[1], 0) / f.length] as [number, number])(D.buildings.find((b) => b.osmId === BOUTIQUE_ID)!.footprint);

/** Cached procedural sky PMREM environment so re-entering Wuse II never stalls on GPU mipmap generation. */
let cachedSkyEnv: THREE.Texture | null = null;
export function ensureWuse2SkyEnv(gl: THREE.WebGLRenderer): THREE.Texture {
  if (!cachedSkyEnv) {
    const sky = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vD; void main(){ float y = vD.y; vec3 zenith = vec3(0.32, 0.50, 0.80), horizon = vec3(0.86, 0.86, 0.84), ground = vec3(0.42, 0.33, 0.22); vec3 c = y > 0.0 ? mix(horizon, zenith, pow(y, 0.6)) : mix(horizon * 0.8, ground, pow(-y, 0.4)); gl_FragColor = vec4(c, 1.0); }',
    });
    const sphere = new THREE.SphereGeometry(100, 24, 12);
    sky.add(new THREE.Mesh(sphere, mat));
    const pm = new THREE.PMREMGenerator(gl);
    const rt = pm.fromScene(sky, 0.02);
    cachedSkyEnv = rt.texture;
    cachedSkyEnv.userData.shared = true;
    pm.dispose();
    mat.dispose();
    sphere.dispose();
  }
  return cachedSkyEnv;
}

let prewarmWuse2Promise: Promise<void> | null = null;
/**
 * Moves Wuse II's blocking setup ahead of Gate T, split across frame slices:
 *  1. Sky PMREM environment
 *  2. Base building collider prisms (registerWuse2Base becomes <1 ms)
 *  3. Terrain & GeoRoads geometry + procedural textures
 *  4. Terrain & GeoRoads shader pre-compilation against a Wuse-II-matching warmScene
 *  5. StyledBuildings chunked geometry + wall/roof shader pre-compilation
 */
export function prewarmWuse2(gl?: THREE.WebGLRenderer, camera?: THREE.Camera, shadows = false): Promise<void> {
  if (prewarmWuse2Promise) return prewarmWuse2Promise;
  const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 24));
  prewarmWuse2Promise = (async () => {
    const skyEnv = gl ? ensureWuse2SkyEnv(gl) : null;
    await yieldFrame();

    ensureWuse2BuildingPrisms();
    await yieldFrame();

    const terrain = ensureWuse2TerrainResources(T, groundY);
    await yieldFrame();

    const roadParts = ensureWuse2RoadParts(groundY);
    await yieldFrame();

    let warmScene: THREE.Scene | undefined;
    if (gl && camera) {
      warmScene = new THREE.Scene();
      if (skyEnv) warmScene.environment = skyEnv;
      const hemi = new THREE.HemisphereLight('#e8f1fa', '#b59a72', 0.52);
      const sun = new THREE.DirectionalLight('#fff4e2', 2.8);
      sun.castShadow = shadows;
      warmScene.add(hemi, sun);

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
      gl,
      camera,
      warmScene,
    });
  })();
  return prewarmWuse2Promise;
}

const Sky: React.FC = () => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const env = ensureWuse2SkyEnv(gl);
    const prevEnv = scene.environment, prevBg = scene.background;
    scene.environment = env;
    scene.background = new THREE.Color('#cfd8e3');
    return () => { scene.environment = prevEnv; scene.background = prevBg; };
  }, [gl, scene]);
  return null;
};

/**
 * Sun (dry-season mid-morning, ARTISTIC): the shadow area (±80 m, ~8 cm texels at 2048 px) follows
 * the player. The static district is heavy, so the shadow map is not redrawn every frame: it is
 * redrawn when the area moves, when the scene changes, and at most 6 times a second while the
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
  const dir = useMemo(() => { const az = (140 * Math.PI) / 180, alt = (50 * Math.PI) / 180; return new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)); }, []);
  const gl = useThree((s) => s.gl);
  useEffect(() => { light.castShadow = shadows; markShadowsDirty(); }, [light, shadows]);
  useEffect(() => { gl.shadowMap.autoUpdate = false; markShadowsDirty(); return () => { gl.shadowMap.autoUpdate = true; }; }, [gl]);
  const snap = useRef(new THREE.Vector3()), lastMover = useRef(new THREE.Vector3(Infinity, 0, 0)), lastRefresh = useRef(0);
  useFrame(({ clock }) => {
    const f = focusRef.current, S = 16;
    snap.current.set(Math.round(f.x / S) * S, 0, Math.round(f.z / S) * S);
    snap.current.y = groundY(snap.current.x, snap.current.z);
    if (light.target.position.distanceToSquared(snap.current) > 0.01) {
      light.target.position.copy(snap.current);
      light.position.copy(snap.current).addScaledVector(dir, 400);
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
/**
 * The Estate Link as Wuse II draws it. Its flat open ground stands in for the land south of the data only
 * while no expansion tile is loaded there; with the south tile (wuse2-s1, real OSM ground) loaded, the tile
 * is the ground and the link stands on its own walls (LinkRoad's retaining walls).
 */
const WuseLinkRoad: React.FC<{ shadows: boolean }> = ({ shadows }) => {
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const tiled = tileStore.list().some((t) => t.inside(LINK_GATE[0], LINK_GATE[1]));
  return <LinkRoad world="wuse" groundClipZ={tiled ? Infinity : BOUNDS.max[1] + 0.3} shadows={shadows} terrainAt={(x, z) => (z < BOUNDS.max[1] ? groundY(x, z) : null)} />;
};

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
  // the Estate Link's Wuse II side, to the gate (fictional, joined to Dokolo Close). Wuse II Stage B: the estate itself
  // (its side of the link and its street) is not drawn at its placement, which lies over real Wuse II streets; the map
  // shows it as an inset (FullMap.tsx)
  roads.push({ name: LINK_NAME, highway: 'residential', widthM: 7, points: LINK_CENTRELINE.slice(0, 2) });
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
  // expansion tiles near where the player arrives stream in the background
  const [tilesReady, setTilesReady] = useState(false);
  const onTilesInitial = useCallback(() => setTilesReady(true), []);
  useEffect(() => {
    let alive = true;
    const t1 = setTimeout(() => { if (alive) setMountStage(1); }, 180);
    const t2 = setTimeout(() => { if (alive) setMountStage(2); }, 550);
    const t3 = setTimeout(() => { if (alive) setMountStage(3); }, 1100);
    return () => { alive = false; clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);
  // Base physics (ground, bounds, building prisms) and Estate Link collision.
  // Registered in useLayoutEffect so collision & Estate Link ground are live before frame 1 paints.
  useLayoutEffect(() => {
    registerWuse2Base();
    // the Estate Link (fictional road to Abuja Estate) leaves the data area at Dokolo Close
    registerLinkWuse((x, z) => x < BOUNDS.min[0] || x > BOUNDS.max[0] || z < BOUNDS.min[1] || z > BOUNDS.max[1], groundY, onDrivableLayer);
    setDrivableArea(withLinkRoad(onDrivableLayer), 'wuse-2');
    publishMap();
    setBase(true);
    return () => { physicsWorld.clearIfOwner('wuse-2'); clearDrivableArea('wuse-2'); vehicleOccupancy.reset(); districtMap.set(null); };
  }, []);
  // Defer Ajesa furniture/tree collider planning out of Frame 1 (200 m away from Gate T)
  useEffect(() => {
    if (!base || mountStage < 2) return;
    const args = { buildings: D.buildings, roads: D.roads, terrain: T, roadLayers: ROAD_LAYERS };
    const veg = ajesaVegetationPlan(args);
    registerAjesaColliders(veg.furniture.p, veg.veg);
  }, [base, mountStage]);
  // Base physics + Estate Link collision are ready immediately; expansion GeoTiles stream in the background.
  useEffect(() => { if (base) onReady?.(); }, [base, onReady]);
  useEffect(() => { if (base && tilesReady) onInitialViewReady?.(true); }, [base, tilesReady, onInitialViewReady]);
  // where traffic may pull out to pass a parked car: the asphalt
  useEffect(() => traffic.setCarriageway('wuse-2', onCarriageway), []);
  // District plan (worker): walls, gates, hedges, posts, trunks, parked cars; forecourts become drivable.
  const onPlan = useCallback((env: DistrictEnv) => {
    registerDistrictColliders(env);
    const paved = [...env.frontages.map((f) => f.paved), ...env.compounds.filter((c) => c.apron).map((c) => c.apron!)];
    setDrivableArea(withLinkRoad((x, z) => onDrivableLayer(x, z) || paved.some((f) => distToRing([x, z], f) < 0)), 'wuse-2');
    markShadowsDirty();
  }, []);
  return (
    // leaving frees its GPU resources; the car model's materials are shared (cached GLB), so kept
    <DisposeOnLeave name="wuse2-world" keep={KEEP}>
      <Sky />
      <hemisphereLight args={['#e8f1fa', '#b59a72', 0.52]} />
      <Sun shadows={shadows} size={shadowMapSize} focusRef={focusRef} />
      <Terrain />
      <GeoRoads groundY={groundY} show />
      <WuseLinkRoad shadows={shadows} />
      {playActive && <LinkWatcher world="wuse" />}
      {mountStage >= 1 && (
        <StyledBuildings buildings={STYLED_BUILDINGS} obstacles={OBSTACLES} ids={STYLED_IDS} terrain={T} roads={D.roads} detailIds={DETAIL_IDS} groundY={groundY} roadDistance={roadDistance} onRoadSurface={onRoadSurface} roadLayers={ROAD_LAYERS} show evidence={false} nearDetail={quality !== 'low'} renderLabel={() => null} />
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
      {base && <LinkGate world="wuse" active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} />}
      {/* Isolate async GLTF/tile subtrees in local Suspense boundaries so nothing can ever suspend the base world */}
      {base && mountStage >= 2 && <React.Suspense fallback={null}><Wuse2Landmarks /></React.Suspense>}
      {/* after the base physics (it clears the physics world when it registers) */}
      {base && <React.Suspense fallback={null}><FleetVehicles area="wuse-2" groundY={wuse2Ground} proxiesOnly={!playActive} /></React.Suspense>}
      {base && playActive && <React.Suspense fallback={null}><ConvoyVehicle area="wuse-2" groundY={wuse2Ground} /></React.Suspense>}
      {/* traffic signals and bus stops mapped in OSM */}
      {base && mountStage >= 3 && <React.Suspense fallback={null}><StreetFeatures url="/geo/features/wuse-2.json" groundY={wuse2Ground} onCarriageway={onCarriageway} colliderPrefix="w2sf_" /></React.Suspense>}
      {/* expansion tiles next to the window, streamed in and out as the player moves */}
      {base && mountStage >= 3 && <React.Suspense fallback={null}><GeoTiles onInitial={onTilesInitial} /></React.Suspense>}
      {/* the fictional starter neighbourhood south of the district (H03) */}
      {base && mountStage >= 3 && <React.Suspense fallback={null}><NewDawnCommunity active={playActive} lowQuality={quality === 'low'} focusRef={focusRef} /></React.Suspense>}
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
export const Wuse2Hud: React.FC<{ playerX: number; playerZ: number; driving: boolean }> = ({ playerX, playerZ, driving }) => {
  const net = useAbujaNetwork();
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const near = nearestEdge(net?.graph ?? ROAD_GRAPH, playerX, playerZ, 25);
  const inWuse = playerX >= BOUNDS.min[0] && playerX <= BOUNDS.max[0] && playerZ >= BOUNDS.min[1] && playerZ <= BOUNDS.max[1];
  const road = onLink(playerX, playerZ) && (playerZ > BOUNDS.max[1] || !near) ? LINK_NAME : near?.edge.name ?? (near ? 'unnamed road' : null);
  const compass = near ? ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((Math.atan2(near.dir[0], -near.dir[1]) * 180) / Math.PI + 360) % 360) / 45) % 8] : '';
  const districtName = useDistrictNameAt(playerX, playerZ);
  // New Dawn Community (H03) is fictional: its own name stands there, never a real district's
  const community = communityPlaceName(playerX, playerZ);
  const district = community ?? districtName ?? DISTRICT.displayName;
  // the edge of the loaded area (Wuse II and its loaded tiles): what lies beyond (unmapped today)
  const loaded = (x: number, z: number) => (x >= BOUNDS.min[0] && x <= BOUNDS.max[0] && z >= BOUNDS.min[1] && z <= BOUNDS.max[1]) || tileStore.list().some((t) => t.inside(x, z));
  const nearEdge = [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([dx, dz]) => !loaded(playerX + dx, playerZ + dz));
  const stream = streamDecision('abuja-geo', playerX, playerZ, 12); // the spawn is 15 m from the south edge
  const edge = !nearEdge ? null : inWuse && stream.kind === 'edge' && stream.beyond !== 'unmapped' ? `Entering ${stream.beyond.displayName}` : "You've reached the edge of the area open to explore. More of Abuja is coming soon.";
  return (
    <div className="glass-panel" data-testid="wuse2-hud" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', padding: '4px 10px', fontSize: '0.72rem', color: '#e5e7eb', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
      {edge && <div data-testid="map-edge" style={{ color: '#fcd34d' }}>{edge}</div>}
      <b data-testid="hud-district">{district}</b>{road && !community ? ` · ${road}` : ''}{driving ? ` · ${Math.round(Math.abs(drivingState.speed) * 3.6)} km/h${compass ? ` · road runs ${compass}` : ''}` : ''}
    </div>
  );
};

/** Player spawn of Wuse II (registry). */
export const WUSE2_SPAWN = { x: DISTRICT.spawns[0].x, y: DISTRICT.spawns[0].y, z: DISTRICT.spawns[0].z };
export const WUSE2_BOUNDS = BOUNDS;
