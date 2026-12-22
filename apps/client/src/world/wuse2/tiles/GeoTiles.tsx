import React, { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { physicsWorld } from '../../../engine/physics/collision';
import { localPlayerMotion } from '../../../engine/playerMotion';
import { setExtraDrivable } from '../../../gameplay/vehicleDriving';
import { traffic } from '../../../gameplay/traffic';
import { dynamicPlacementList } from '../../vehicles/vehiclePlacements';
import { districtMap, type MapRoad } from '../../mapData';
import { DisposeOnLeave } from '../../DisposeOnLeave';
import { StyledBuildings } from '../GeoBuildings';
import { GeoDistrict } from '../GeoDistrict';
import { TileDrawing } from './TileDrawing';
import { StreetFeatures } from '../StreetFeatures';
import { Roadside } from '../roadside/Roadside';
import { roadsideOf, type RoadsideSet } from '../roadside/roadsideData';
import { registerDistrictColliders, registerTileBuildings } from '../wuse2Physics';
import { wuse2Ground } from '../wuse2Data';
import { markShadowsDirty } from '../geo/shadowDirty';
import type { DistrictEnv } from '../geo/district';
import type { XZ } from '../geo/buildingKit';
import { distanceToTile, tileIndex, tileSides, type LoadedTile, type TileIndexEntry } from './tileData';
import { keptNear, loadTile } from './tileCache';
import { fctEntriesNear, fctIndex } from './fctTiles';
import { mapData } from '../../mapDataLoader';
import { inSlices } from '../../../engine/timeSlice';
import { geoToWorld } from '@naija-life/shared';

/** Carriageway width (m) drawn for a mapped-only road, by class (OSM has no widths here; as on the full map). */
const MAPPED_W: Record<string, number> = { motorway: 10, trunk: 10, primary: 9, secondary: 8, tertiary: 7, residential: 5, unclassified: 5, service: 3.5 };
import { arrival, tileAt, tileDrivable, tileStore } from './tileStore';
import { onWuseLink } from '../../link/abujaLink';
import { LANE_LINE, LANE_NAME, LANE_WIDTH } from '../../link/newDawnLane';
import { communityGround, onCommunityStreet } from '../../community/communityPlan';
import { KitBuildings } from '../kit/KitBuildings';
import { TOWN_ALLOWED, TOWN_STREETS, onTownRoad, townGround } from '../../town/townPlan';

/**
 * Streams the expansion tiles next to Wuse II (world/wuse2/tiles/tileData.ts) in and out as the player
 * moves: a tile loads when the player comes within LOAD_M of it and unloads beyond UNLOAD_M (the gap
 * stops it loading and unloading at one spot). While loaded, a tile is part of the world: drawn with the
 * same components as Wuse II, its buildings and district objects are colliders, its ground and roads are
 * the physics ground and drivable area there, its streets join the road network (routes, auto drive,
 * the taxi) and the map. The player and any car keep their positions (one frame, NL-WUSE2-TM). Unloading
 * removes all of that and frees the GPU resources.
 */
const LOAD_M = 150;
const UNLOAD_M = 320;
/** FCT road-only sections (stage A1) are light (no buildings): more of them, so the land reaches further. */
const FCT_LOAD_M = 450;
const FCT_UNLOAD_M = 700;
const LAYERS = { furniture: true, vegetation: true, compounds: true, commercial: true, vehicles: false };
const prefixOf = (id: string) => `tile_${id}_`;
/** The posts and trunks of a section's roadside, as obstacles, a few per frame; gone with the section. */
function useRoadsideColliders(id: string, prefix: string) {
  useEffect(() => {
    let live = true;
    const own = `${prefix}rs_`;
    void roadsideOf(id).then((s) => (live ? inSlices(roadsideColliders(s, own), () => !live) : null));
    return () => { live = false; physicsWorld.removeById(own); };
  }, [id, prefix]);
}
function* roadsideColliders(s: RoadsideSet, own: string) {
  let n = 0;
  for (const l of s.lights) { physicsWorld.addCircle(`${own}${n++}`, l.x, l.z, 0.16, l.y - 1, l.y + 9, 'Street light'); yield; }
  for (const t of s.trees) { physicsWorld.addCircle(`${own}${n++}`, t.x, t.z, 0.08 + t.height * 0.022, t.y - 1, t.y + t.height, 'Tree'); yield; }
}
const CoreRoadside: React.FC = () => { useRoadsideColliders('wuse-2', 'w2'); return null; };

/**
 * Walkable square of a tile for the physics bounds: 2 m in from the edge of the built area, reaching into Wuse II at its
 * seam, and (Wuse II Stage C.1) half a metre over a shared edge with another built section, so the squares join.
 */
function boundsPolygon(e: TileIndexEntry): [number, number][] {
  const b = e.bounds, sd = tileSides(e), m = (k: 'w' | 'e' | 'n' | 's') => (sd[k] === 'window' ? -3 : sd[k] === 'tile' ? -0.5 : 2);
  const x0 = b.min[0] + m('w'), x1 = b.max[0] - m('e'), z0 = b.min[1] + m('n'), z1 = b.max[1] - m('s');
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

const TileView: React.FC<{ t: LoadedTile }> = ({ t }) => {
  const e = t.entry;
  const onPlan = useCallback((env: DistrictEnv) => {
    registerDistrictColliders(env, `${prefixOf(e.id)}d_`, t.groundY);
    t.paved.push(...env.frontages.map((f) => f.paved), ...env.compounds.filter((c) => c.apron).map((c) => c.apron!));
    markShadowsDirty();
  }, [e.id, t]);
  useRoadsideColliders(e.id, prefixOf(e.id));
  const centre: XZ = [(e.bounds.min[0] + e.bounds.max[0]) / 2, (e.bounds.min[1] + e.bounds.max[1]) / 2];
  const onCarriageway = useCallback((x: number, z: number) => t.onLayer('asphalt', x, z) || t.onLayer('markings', x, z), [t]);
  useEffect(() => traffic.setCarriageway(`tile:${e.id}`, onCarriageway), [e.id, onCarriageway]);
  // where a signal pole may stand: never outside this tile, whose layers cannot see the neighbour's road there
  const poleBlocked = useCallback((x: number, z: number) => !t.inside(x, z) || onCarriageway(x, z), [t, onCarriageway]);
  return (
    <DisposeOnLeave name={`tile-${e.id}`}>
      <group name={`geo-tile-${e.id}`}>
        <TileDrawing t={t} />
        {t.styled.length > 0 && <StyledBuildings buildings={t.styled} obstacles={t.obstacles} ids={t.ids} terrain={t.T} roads={t.grey.roads} detailIds={t.detailIds} groundY={t.groundY} roadDistance={t.roadDistance} onRoadSurface={t.onRoadSurface} roadLayers={t.layers} show evidence={false} nearDetail renderLabel={() => null} />}
        {t.styled.length > 0 && <KitBuildings buildings={t.styled} groundY={t.groundY} roadDistance={t.roadDistance} onRoadSurface={t.onRoadSurface} colliderPrefix={`${prefixOf(e.id)}kit_`} />}
        {/* a road-only section (Wuse II Stage C.1) has no district plan yet; its OSM street features (signals, crossings) are drawn */}
        {e.files.plan && <GeoDistrict show evidence={false} layers={LAYERS} terrain={t.T} boutique={centre} onPlan={onPlan} buildVehicles={false} planUrl={e.base + e.files.plan} />}
        {!e.fct && <StreetFeatures url={`/geo/features/${e.id}.json`} area={e.id} groundY={t.ground} onCarriageway={poleBlocked} colliderPrefix={`${prefixOf(e.id)}sf_`} />}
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
      // the first metres of Abuja Estate's entrance road, up to where its own side takes over
      if (onWuseLink(x, z)) return baseGround(x, z);
      const t = tileAt(x, z);
      if (!t) return baseGround(x, z);
      // New Dawn Community's earth, streets and floors (H03); the town at Adzope Crescent
      const own = t.town ? townGround(t.town, x, z, t.groundY(x, z)) : communityGround(x, z, t.groundY(x, z));
      return own === null ? t.ground(x, z) : Math.max(own, t.ground(x, z));
    };
    const wrappedFloor = (x: number, z: number) => {
      if (onWuseLink(x, z)) return baseFloor ? baseFloor(x, z) : 0.4;
      const t = tileAt(x, z);
      return t ? ((t.town && townGround(t.town, x, z, t.groundY(x, z))) ?? t.groundY(x, z)) + 0.45 : baseFloor ? baseFloor(x, z) : 0.4;
    };
    physicsWorld.groundSampler = wrappedGround;
    physicsWorld.cameraFloor = wrappedFloor;
    setExtraDrivable((x, z) => tileDrivable(x, z) || (onCommunityStreet(x, z) && !!tileAt(x, z)) || tileStore.list().some((t) => t.town && onTownRoad(t.town, x, z)));
    return () => {
      if (physicsWorld.owner === 'wuse-2' && physicsWorld.groundSampler === wrappedGround) {
        physicsWorld.groundSampler = baseGround;
      }
      if (physicsWorld.owner === 'wuse-2' && physicsWorld.cameraFloor === wrappedFloor) {
        physicsWorld.cameraFloor = baseFloor;
      }
      setExtraDrivable(null);
      for (const id of [...tileStore.list().map((t) => t.entry.id), ...loading.current]) physicsWorld.removeById(prefixOf(id));
      physicsWorld.boundsExtensions = physicsWorld.boundsExtensions.filter((p) => ![...exts.current.values()].includes(p));
      exts.current.clear();
      tileStore.clear();
    };
  }, []);

  // the map shows every built section's roads and area (Wuse II Stage C.1: the street-map file holds them all, the same
  // roads the route network is built from), and the roads of any loaded tile not in it
  useEffect(() => {
    let base: { bounds: { min: XZ; max: XZ }; roads: MapRoad[] } | null = null;
    let all: { bounds: TileIndexEntry['bounds'][]; roads: MapRoad[] } | null = null;
    // Stage C.3: the roads mapped in OSM around the built sections but not built (the minimap draws them as "mapped only")
    let mapped: MapRoad[] | undefined;
    // the map Wuse II publishes is the base; the one set here (lastSet) adds the sections' roads and bounds to it
    let lastSet: object | null = null, own = false;
    const update = () => {
      if (own) return;
      const m = districtMap.get();
      if (!m) { base = null; return; }
      if (m !== lastSet || !base) base = { bounds: m.bounds, roads: m.roads };
      const tiles = tileStore.list();
      const boxes = [...tiles.map((t) => t.entry.bounds), ...(all?.bounds ?? [])];
      const min: XZ = [Math.min(base.bounds.min[0], ...boxes.map((b) => b.min[0])), Math.min(base.bounds.min[1], ...boxes.map((b) => b.min[1]))];
      const max: XZ = [Math.max(base.bounds.max[0], ...boxes.map((b) => b.max[0])), Math.max(base.bounds.max[1], ...boxes.map((b) => b.max[1]))];
      const names = new Set(base.roads.map((r) => `${r.name}|${r.points[0]}`));
      const extra: MapRoad[] = [];
      for (const r of all?.roads ?? []) { const k = `${r.name}|${r.points[0]}`; if (!names.has(k)) { names.add(k); extra.push(r); } }
      for (const t of tiles) for (const r of t.grey.roads) {
        const k = `${r.name}|${r.points[0]}`;
        if (names.has(k)) continue;
        names.add(k);
        extra.push({ name: r.name, highway: r.highway, widthM: t.roadData.roads.find((x) => x.osmId === r.osmId)?.widthM ?? 7, points: r.points });
      }
      own = true;
      // the built sections, each once (the minimap draws roads as drivable only inside them, as the full map does)
      const seen = new Set<string>(), sections: { min: XZ; max: XZ }[] = [];
      for (const b of [base.bounds, ...boxes]) { const k = `${b.min[0].toFixed(1)},${b.min[1].toFixed(1)},${b.max[0].toFixed(1)},${b.max[1].toFixed(1)}`; if (!seen.has(k)) { seen.add(k); sections.push({ min: [b.min[0], b.min[1]], max: [b.max[0], b.max[1]] }); } }
      try { lastSet = { ...m, bounds: { min, max }, sections, mapped, roads: [...base.roads, ...extra] }; districtMap.set(lastSet as typeof m); } finally { own = false; }
    };
    let live = true;
    void Promise.all([mapData.streets('wuse-2.json'), tileIndex()]).then(([s, index]) => {
      if (!live) return;
      all = { bounds: index.map((e) => e.bounds), roads: [...s.roads.filter((r) => r.xz?.length).map((r) => ({ name: r.name, highway: r.highway, widthM: r.width, points: r.xz! })), { name: `${LANE_NAME} (fictional)`, highway: 'service', widthM: LANE_WIDTH, points: LANE_LINE }, ...(TOWN_ALLOWED ? TOWN_STREETS.map((r) => ({ name: r.name, highway: 'service', widthM: r.width, points: r.line })) : [])] };
      update();
      // the mapped-only roads (lon/lat in the file) in world coordinates
      if (s.mapped) void mapData.mappedRoads(s.mapped).then((mr) => {
        if (!live) return;
        mapped = mr.roads.filter((r) => r.pts.length > 1).map((r) => ({ name: r.name, highway: r.highway, widthM: MAPPED_W[r.highway.replace('_link', '')] ?? 5, points: r.pts.map(([lon, lat]) => { const w = geoToWorld({ lat, lon }); return [w.x, w.z] as XZ; }) }));
        update();
      }).catch(() => {});
    }).catch(() => {});
    const offTiles = tileStore.subscribe(update), offMap = districtMap.subscribe(update);
    return () => { live = false; offTiles(); offMap(); };
  }, []);

  // streaming: near tiles in, far tiles out (the arrival point first, so a saved position has its ground)
  useEffect(() => {
    let live = true, first = true;
    let held: { x: number; z: number } | null = null, heldUntil = 0;
    // one tile at a time, the nearest first: several at once stopped the game for seconds on a phone
    let turn: Promise<void> = Promise.resolve();
    /** The section joins the world: walked and driven on, drawn, on the map. */
    const join = (t: LoadedTile) => {
      const poly = boundsPolygon(t.entry);
      exts.current.set(t.entry.id, poly);
      physicsWorld.boundsExtensions = [...physicsWorld.boundsExtensions, poly];
      tileStore.add(t);
      // cars parked on the tile (placed before its ground was known) stand on its ground
      for (const p of dynamicPlacementList()) if (p.world && t.inside(p.world.x, p.world.z)) p.world.y = t.groundY(p.world.x, p.world.z);
      markShadowsDirty();
    };
    // Out of Abuja Estate by road: the streets it had on show are here from the first frame (a car that found no road past the
    // entrance backed into the estate again). Their buildings' walls follow, a few per frame.
    const at = arrival.get();
    for (const t of at ? keptNear(at.x, at.z, LOAD_M) : []) if (!tileStore.has(t.entry.id)) {
      const id = t.entry.id;
      join(t);
      turn = turn.then(() => inSlices(registerTileBuildings(prefixOf(id), t.grey.buildings, t.groundY, t.roadDistance), () => !live || !tileStore.has(id))).then(() => undefined);
    }
    const load = (e: TileIndexEntry) => { loading.current.add(e.id); return (turn = turn.then(() => loadNow(e))); };
    const loadNow = async (e: TileIndexEntry) => {
      if (!live) { loading.current.delete(e.id); return; }
      try {
        const gone = () => !live, t = await loadTile(e, gone);
        if (!t) return;
        await inSlices(registerTileBuildings(prefixOf(e.id), t.grey.buildings, t.groundY, t.roadDistance), gone);
        if (!live) return;
        join(t);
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
      const [built, fct] = await Promise.all([tileIndex(), fctIndex()]);
      if (!live) return;
      // the arrival point as it was when this streaming began: read after the awaits, a world unmounted meanwhile could
      // take the next trip's point (App clears it once the player is placed)
      const a = first ? at : null;
      if (a) { held = { x: a.x, z: a.z }; heldUntil = Date.now() + 20_000; }
      const me = { x: localPlayerMotion.position.x, z: localPlayerMotion.position.z };
      // until the player is placed at the arrival point (a map pin, a journey's end), stream round that point, not round
      // where they stood before: the sections there would be dropped again before they were stood on
      if (held && (Math.hypot(me.x - held.x, me.z - held.z) < 60 || Date.now() > heldUntil)) held = null;
      const p = a ?? held ?? me;
      // Abuja build plan stage A1: the FCT's road-only sections round the player, wherever no section is built
      const index = fct ? [...built, ...fctEntriesNear(fct, built, p.x, p.z, FCT_LOAD_M)] : built;
      const wanted = index.filter((e) => distanceToTile(e, p.x, p.z) < (e.fct ? FCT_LOAD_M : LOAD_M) && !tileStore.has(e.id) && !loading.current.has(e.id))
        .sort((a, b) => distanceToTile(a, p.x, p.z) - distanceToTile(b, p.x, p.z));
      if (first) {
        first = false;
        // the player is placed once the sections next to them are in; the further FCT land streams in after
        const near = wanted.filter((e) => distanceToTile(e, p.x, p.z) < LOAD_M);
        const loads = wanted.map(load);
        await Promise.all(loads.filter((_, i) => near.includes(wanted[i])));
        if (live) onInitial?.();
        return;
      }
      for (const e of wanted) void load(e);
      for (const t of tileStore.list()) if (distanceToTile(t.entry, p.x, p.z) > (t.entry.fct ? FCT_UNLOAD_M : UNLOAD_M)) unload(t.entry.id);
    };
    void tick();
    const timer = setInterval(() => void tick(), 500);
    return () => { live = false; clearInterval(timer); };
  }, [onInitial]);

  return (
    <>
      <CoreRoadside />
      <Roadside ids={['wuse-2', ...tileStore.list().filter((t) => !t.entry.fct).map((t) => t.entry.id)]} />
      {tileStore.list().map((t) => <TileView key={t.entry.id} t={t} />)}
    </>
  );
};

if (import.meta.env?.DEV) (window as unknown as { __tiles: unknown }).__tiles = { store: tileStore, index: tileIndex, tileAt };
