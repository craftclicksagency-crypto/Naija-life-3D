import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { physicsWorld } from '../../../engine/physics/collision';
import { localPlayerMotion } from '../../../engine/playerMotion';
import { setExtraDrivable } from '../../../gameplay/vehicleDriving';
import { traffic } from '../../../gameplay/traffic';
import { dynamicPlacementList } from '../../vehicles/vehiclePlacements';
import { districtMap, type MapRoad } from '../../mapData';
import { DisposeOnLeave } from '../../DisposeOnLeave';
import { GeoRoads } from '../GeoRoads';
import { StyledBuildings } from '../GeoBuildings';
import { GeoDistrict } from '../GeoDistrict';
import { TerrainMesh } from '../TerrainMesh';
import { StreetFeatures } from '../StreetFeatures';
import { registerDistrictColliders, registerTileBuildings } from '../wuse2Physics';
import { groundY as wuse2GroundY, wuse2Ground } from '../wuse2Data';
import { markShadowsDirty } from '../geo/shadowDirty';
import type { DistrictEnv } from '../geo/district';
import type { XZ } from '../geo/buildingKit';
import { distanceToTile, fetchTile, tileIndex, type LoadedTile, type TileIndexEntry } from './tileData';
import { arrival, tileAt, tileDrivable, tileStore } from './tileStore';
import { onLink } from '../../link/abujaLink';

/**
 * Streams the expansion tiles next to Wuse II (world/wuse2/tiles/tileData.ts) in and out as the player
 * moves: a tile loads when the player comes within LOAD_M of it and unloads beyond UNLOAD_M (the gap
 * stops it loading and unloading at one spot). While loaded, a tile is part of the world: drawn with the
 * same components as Wuse II, its buildings and district objects are colliders, its ground and roads are
 * the physics ground and drivable area there, its streets join the road network (routes, auto drive,
 * the taxi) and the map. The player and any car keep their positions (one frame, NL-WUSE2-TM). Unloading
 * removes all of that and frees the GPU resources.
 */
const BLENDER_EXPORT = import.meta.env.DEV && new URLSearchParams(window.location.search).has('blenderExport');
const LOAD_M = BLENDER_EXPORT ? Infinity : 150;
const UNLOAD_M = BLENDER_EXPORT ? Infinity : 320;
const LAYERS = { furniture: true, vegetation: true, compounds: true, commercial: true, vehicles: false };
const prefixOf = (id: string) => `tile_${id}_`;

/** Walkable square of a tile for the physics bounds: 2 m in from its edge, reaching into Wuse II at the seam. */
function boundsPolygon(e: TileIndexEntry): [number, number][] {
  const [ox, oz] = e.offset, b = e.bounds;
  const x0 = b.min[0] + (ox === 1 ? -3 : 2), x1 = b.max[0] - (ox === -1 ? -3 : 2), z0 = b.min[1] + (oz === 1 ? -3 : 2), z1 = b.max[1] - (oz === -1 ? -3 : 2);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

const TileView: React.FC<{ t: LoadedTile }> = ({ t }) => {
  const e = t.entry;
  const onPlan = useCallback((env: DistrictEnv) => {
    registerDistrictColliders(env, `${prefixOf(e.id)}d_`, t.groundY);
    t.paved.push(...env.frontages.map((f) => f.paved), ...env.compounds.filter((c) => c.apron).map((c) => c.apron!));
    markShadowsDirty();
  }, [e.id, t]);
  const centre: XZ = [(e.bounds.min[0] + e.bounds.max[0]) / 2, (e.bounds.min[1] + e.bounds.max[1]) / 2];
  const onCarriageway = useCallback((x: number, z: number) => t.onLayer('asphalt', x, z) || t.onLayer('markings', x, z), [t]);
  useEffect(() => traffic.setCarriageway(`tile:${e.id}`, onCarriageway), [e.id, onCarriageway]);
  return (
    <DisposeOnLeave name={`tile-${e.id}`}>
      <group name={`geo-tile-${e.id}`}>
        <TerrainMesh T={t.T} groundY={t.groundY} />
        <GeoRoads groundY={t.groundY} show layers={t.layers} />
        <StyledBuildings buildings={t.styled} obstacles={t.obstacles} ids={t.ids} terrain={t.T} roads={t.grey.roads} detailIds={t.detailIds} groundY={t.groundY} roadDistance={t.roadDistance} onRoadSurface={t.onRoadSurface} roadLayers={t.layers} show evidence={false} nearDetail renderLabel={() => null} />
        <GeoDistrict show evidence={false} layers={LAYERS} terrain={t.T} boutique={centre} onPlan={onPlan} buildVehicles={false} planUrl={e.base + e.files.plan} />
        <StreetFeatures url={`/geo/features/${e.id}.json`} groundY={t.ground} onCarriageway={onCarriageway} colliderPrefix={`${prefixOf(e.id)}sf_`} />
      </group>
    </DisposeOnLeave>
  );
};

export const GeoTiles: React.FC<{ onInitial?: () => void }> = ({ onInitial }) => {
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const loading = useRef(new Set<string>());
  const exts = useRef(new Map<string, [number, number][]>());

  // the physics ground, camera floor and drivable area include the loaded tiles (and are restored after)
  useEffect(() => {
    const baseGround = physicsWorld.groundSampler ?? wuse2Ground;
    const baseFloor = physicsWorld.cameraFloor;
    const wrappedGround = (x: number, z: number) => {
      if (onLink(x, z)) return baseGround(x, z);
      const t = tileAt(x, z);
      return t ? t.ground(x, z) : baseGround(x, z);
    };
    const wrappedFloor = (x: number, z: number) => {
      if (onLink(x, z)) return baseFloor ? baseFloor(x, z) : 0.4;
      const t = tileAt(x, z);
      return t ? t.groundY(x, z) + 0.45 : baseFloor ? baseFloor(x, z) : 0.4;
    };
    physicsWorld.groundSampler = wrappedGround;
    physicsWorld.cameraFloor = wrappedFloor;
    setExtraDrivable(tileDrivable);
    return () => {
      if (physicsWorld.owner === 'wuse-2' && physicsWorld.groundSampler === wrappedGround) {
        physicsWorld.groundSampler = baseGround;
      }
      if (physicsWorld.owner === 'wuse-2' && physicsWorld.cameraFloor === wrappedFloor) {
        physicsWorld.cameraFloor = baseFloor;
      }
      setExtraDrivable(null);
      for (const t of tileStore.list()) physicsWorld.removeById(prefixOf(t.entry.id));
      physicsWorld.boundsExtensions = physicsWorld.boundsExtensions.filter((p) => ![...exts.current.values()].includes(p));
      exts.current.clear();
      tileStore.clear();
    };
  }, []);

  // the map shows the loaded tiles' roads and their mapped area
  useEffect(() => {
    let base: { bounds: { min: XZ; max: XZ }; roads: MapRoad[] } | null = null;
    const update = () => {
      const m = districtMap.get();
      if (!m) return;
      base ??= { bounds: m.bounds, roads: m.roads };
      const tiles = tileStore.list();
      const min: XZ = [Math.min(base.bounds.min[0], ...tiles.map((t) => t.entry.bounds.min[0])), Math.min(base.bounds.min[1], ...tiles.map((t) => t.entry.bounds.min[1]))];
      const max: XZ = [Math.max(base.bounds.max[0], ...tiles.map((t) => t.entry.bounds.max[0])), Math.max(base.bounds.max[1], ...tiles.map((t) => t.entry.bounds.max[1]))];
      const names = new Set(base.roads.map((r) => `${r.name}|${r.points[0]}`));
      const extra: MapRoad[] = [];
      for (const t of tiles) for (const r of t.grey.roads) {
        const k = `${r.name}|${r.points[0]}`;
        if (names.has(k)) continue;
        names.add(k);
        extra.push({ name: r.name, highway: r.highway, widthM: t.roadData.roads.find((x) => x.osmId === r.osmId)?.widthM ?? 7, points: r.points });
      }
      districtMap.set({ ...m, bounds: { min, max }, roads: [...base.roads, ...extra] });
    };
    return tileStore.subscribe(update);
  }, []);

  // streaming: near tiles in, far tiles out (the arrival point first, so a saved position has its ground)
  useEffect(() => {
    let live = true, first = true;
    const load = async (e: TileIndexEntry) => {
      loading.current.add(e.id);
      try {
        const t = await fetchTile(e, wuse2GroundY);
        if (!live) return;
        registerTileBuildings(prefixOf(e.id), t.grey.buildings, t.groundY, t.roadDistance);
        const poly = boundsPolygon(e);
        exts.current.set(e.id, poly);
        physicsWorld.boundsExtensions = [...physicsWorld.boundsExtensions, poly];
        tileStore.add(t);
        // cars parked on the tile (placed before its ground was known) stand on its ground
        for (const p of dynamicPlacementList()) if (p.world && t.inside(p.world.x, p.world.z)) p.world.y = t.groundY(p.world.x, p.world.z);
        markShadowsDirty();
      } catch (err) {
        console.error(`tile ${e.id} failed to load`, err);
      } finally {
        loading.current.delete(e.id);
      }
    };
    const unload = (id: string) => {
      physicsWorld.removeById(prefixOf(id));
      const poly = exts.current.get(id);
      if (poly) physicsWorld.boundsExtensions = physicsWorld.boundsExtensions.filter((p) => p !== poly);
      exts.current.delete(id);
      tileStore.remove(id);
      markShadowsDirty();
    };
    const tick = async () => {
      const index = await tileIndex();
      if (!live) return;
      const a = first ? arrival.get() : null;
      const p = a ?? { x: localPlayerMotion.position.x, z: localPlayerMotion.position.z };
      const wanted = index.filter((e) => distanceToTile(e, p.x, p.z) < LOAD_M && !tileStore.has(e.id) && !loading.current.has(e.id));
      if (first) {
        first = false;
        arrival.set(null);
        await Promise.all(wanted.map(load));
        if (live) onInitial?.();
        return;
      }
      for (const e of wanted) void load(e);
      for (const t of tileStore.list()) if (distanceToTile(t.entry, p.x, p.z) > UNLOAD_M) unload(t.entry.id);
    };
    void tick();
    const timer = setInterval(() => void tick(), 500);
    return () => { live = false; clearInterval(timer); };
  }, [onInitial]);

  return <>{tileStore.list().map((t) => <TileView key={t.entry.id} t={t} />)}</>;
};

if (import.meta.env?.DEV) (window as unknown as { __tiles: unknown }).__tiles = { store: tileStore, index: tileIndex, tileAt };
