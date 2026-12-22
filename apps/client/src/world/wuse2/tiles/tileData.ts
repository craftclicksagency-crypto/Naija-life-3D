/**
 * Expansion tiles next to the Wuse II data window (tools/geo/tiles.mjs, built by the same pipeline into
 * public/geo/tiles/<id>/): the index, and everything the game derives from a tile's files, the same way
 * wuse2Data.ts does for the window itself (pure apart from fetch; tests/geo/tiles.test.ts).
 *
 * A tile is a 600 m square on the same grid, so its terrain meets Wuse II's at the shared edge (same
 * DEM, same vertical reference). Its road surfaces reach 5 m into Wuse II on that side, where Wuse II's
 * own surfaces stop, so the two meet without a gap or an overlap; a building on the seam is in Wuse II's
 * data only (tools/geo/build-benchmark.mjs).
 */
import { planDistrict, type KitBuilding, type XZ } from '../geo/buildingKit.ts';
import { makeGroundY, makeRoadDistance, makeRoadSurfaceTest, type TerrainGrid } from '../geo/siteFns.ts';
import { makeLayerTest } from '../geo/streetFurniture.ts';
import type { Wuse2Road } from '../wuse2Data.ts';
import { ringsWithin } from '../geo/ringIndex.ts';
import type { RoadLayer } from '../geo/roadLayers.ts';
import { liftedGround } from '../../link/estatePad.ts';
import { LANE_TILE, withLane, type LanePatch } from '../../link/newDawnLane.ts';
import { MOUTH_FILE, MOUTH_TILE } from '../../link/estateMouth.ts';
import { TOWN_ALLOWED, TOWN_DATA, TOWN_TILE, townPad, type TownData } from '../../town/townPlan.ts';
import { buildFctTile } from './fctTiles.ts';
import { MODEL_SITE_IDS, sitePadFor } from '../modelSites.ts';

export interface TileIndexEntry {
  id: string; name: string; districtId: string; offset: [number, number];
  bounds: { min: XZ; max: XZ };
  base: string;
  /** (plan: none on a road-only section, Wuse II Stage C.1: its furniture, trees and compounds are deferred) */
  files: { grey: string; roads: string; plan?: string; imagery: string };
  /**
   * What lies past each side (tools/geo/build-tile-index.mjs): 'window' (the tile's surfaces reach 5 m into the Wuse II
   * window), 'tile' (another built section: the surfaces meet on the shared edge) or 'edge' (the end of the built area).
   * Older indexes have none: the side toward the window is then found from the offset.
   */
  sides?: Record<'w' | 'e' | 'n' | 's', 'window' | 'tile' | 'edge'>;
  /** A road-only section (Wuse II Stage C.1): OSM roads, terrain and imagery; its buildings are not drawn yet. */
  roadsOnly?: boolean;
  /** Stage C.2 connector square: only the roads joining Wuse II to its arterials (the rest stay mapped-only). */
  connector?: boolean;
  /** Abuja build plan stage A1: a FCT section made in the game from the FCT road and terrain data (fctTiles.ts). */
  fct?: boolean;
}
/** The sides of a tile (from the index, or for an older index from its offset next to the window). */
export function tileSides(e: TileIndexEntry): Record<'w' | 'e' | 'n' | 's', 'window' | 'tile' | 'edge'> {
  if (e.sides) return e.sides;
  const [ox, oz] = e.offset;
  return { w: ox === 1 && oz === 0 ? 'window' : 'edge', e: ox === -1 && oz === 0 ? 'window' : 'edge', n: oz === 1 && ox === 0 ? 'window' : 'edge', s: oz === -1 && ox === 0 ? 'window' : 'edge' };
}
export interface TileGrey {
  terrain: TerrainGrid & { imageryUV?: number[] };
  roads: Wuse2Road[];
  buildings: (KitBuilding & { footprintStatus: string })[];
  datasets: { id: string; name: string; licence: string; attribution: string }[];
  /** The owner's town standing on this section (townPlan.ts; the owner's own game only). */
  town?: TownData;
}
export interface TileRoads { roads: { osmId: number; widthM: number; kerbed: boolean }[]; layers: Record<string, RoadLayer> }

/** Layers walked on, highest first (as wuse2Data's SURFACE_ORDER), and the ones a car may use. */
const SURFACE_ORDER = ['stoneKerb', 'sidewalk', 'edgeKerb', 'drain', 'gutter', 'markings', 'asphalt'];
const DRIVE_LAYERS = ['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'];

/**
 * What the game needs from a loaded tile. `neighbourGroundY`: the terrain next to it (Wuse II's), used in
 * the seam strip outside the tile's own grid, where its road surfaces continue Wuse II's.
 */
export function deriveTile(entry: TileIndexEntry, grey: TileGrey, roadData: TileRoads, neighbourGroundY?: (x: number, z: number) => number) {
  const T = grey.terrain;
  // Abuja Estate's plot and its entrance are levelled (estatePad.ts; every other point keeps its own terrain)
  const terrainY = makeGroundY(T);
  const ownGroundY = grey.town ? (x: number, z: number) => townPad(x, z, terrainY(x, z)) : (x: number, z: number) => liftedGround(x, z, terrainY(x, z));
  // a flat building model's levelled ground (modelSites.ts: Wuse Market), round the ground above
  const sitePad = sitePadFor(entry.id), baseGroundY = sitePad ? (x: number, z: number) => sitePad(x, z, ownGroundY(x, z)) : ownGroundY;
  const layers = roadData.layers;
  const onLayer = makeLayerTest(layers);
  const onAnyLayer = (x: number, z: number) => SURFACE_ORDER.some((l) => onLayer(l, x, z));
  const b = entry.bounds;
  const inside = (x: number, z: number) => x >= b.min[0] && x <= b.max[0] && z >= b.min[1] && z <= b.max[1];
  /** The 5 m strip on the Wuse II side where the tile's surfaces continue Wuse II's. */
  const sd = tileSides(entry), w5 = (k: 'w' | 'e' | 'n' | 's') => (sd[k] === 'window' ? 5 : 0);
  const seam = { min: [b.min[0] - w5('w'), b.min[1] - w5('n')] as XZ, max: [b.max[0] + w5('e'), b.max[1] + w5('s')] as XZ };
  const inSeam = (x: number, z: number) => !inside(x, z) && x >= seam.min[0] && x <= seam.max[0] && z >= seam.min[1] && z <= seam.max[1];
  // Only that strip takes Wuse II's terrain. Surface points are rounded, so some lie a few mm outside the other sides too:
  // there the tile's own edge height holds (Wuse II's grid, clamped, can be tens of metres off and draws a wall of road).
  const groundY = (x: number, z: number) => (neighbourGroundY && inSeam(x, z) ? neighbourGroundY(x, z) : baseGroundY(x, z));
  /** Walking surface: the layer surface where there is one, else the terrain (as wuse2Ground). */
  const ground = (x: number, z: number) => {
    const g = groundY(x, z);
    for (const name of SURFACE_ORDER) if (onLayer(name, x, z)) return g + (layers[name]?.height ?? 0);
    return g - 0.1;
  };
  /** This tile decides the ground here: inside it, or on its surfaces in the seam strip. */
  const claims = (x: number, z: number) => inside(x, z) || (inSeam(x, z) && onAnyLayer(x, z));
  /** Paved forecourts and compound aprons, from the district plan once it arrives (drivable, as in Wuse II). */
  const paved: XZ[][] = [], onPaved = ringsWithin(paved);
  const drivable = (x: number, z: number) => ((inside(x, z) || inSeam(x, z)) && DRIVE_LAYERS.some((l) => onLayer(l, x, z))) || onPaved(x, z, 0);
  const plan = planDistrict(grey.buildings);
  const styled = grey.buildings.map((bd) => (bd.height == null ? bd : { ...bd, vary: true, look: plan.get(bd.osmId) }));
  return {
    entry, grey, roadData, town: grey.town, T, groundY, layers, onLayer, ground, inside, claims, drivable, paved,
    roadDistance: makeRoadDistance(grey.roads),
    onRoadSurface: makeRoadSurfaceTest(layers),
    styled,
    // without the buildings a model stands on (modelSites.ts); their colliders (obstacles) stay
    ids: grey.buildings.map((bd) => bd.osmId).filter((id) => !MODEL_SITE_IDS.has(id)),
    detailIds: grey.buildings.filter((bd) => bd.height != null && !MODEL_SITE_IDS.has(bd.osmId)).map((bd) => bd.osmId),
    obstacles: grey.buildings.map((bd) => bd.footprint),
  };
}
export type LoadedTile = ReturnType<typeof deriveTile>;

/** Distance (m) from a point to a tile's square (0 inside). */
export function distanceToTile(e: TileIndexEntry, x: number, z: number) {
  const dx = Math.max(e.bounds.min[0] - x, 0, x - e.bounds.max[0]), dz = Math.max(e.bounds.min[1] - z, 0, z - e.bounds.max[1]);
  return Math.hypot(dx, dz);
}

/** Load a tile's data (the district plan is loaded by its worker). */
export async function fetchTile(e: TileIndexEntry, neighbourGroundY?: (x: number, z: number) => number): Promise<LoadedTile> {
  const { grey, roads } = await fetchTileFiles(e);
  return deriveTile(e, grey, roads, neighbourGroundY);
}
/** The tile's files, read and checked (the game does this in tile.worker.ts: they are megabytes of text). */
export async function fetchTileFiles(e: TileIndexEntry): Promise<{ grey: TileGrey; roads: TileRoads }> {
  if (e.fct) return buildFctTile(e);
  const [grey, roads] = await Promise.all([
    fetch(e.base + e.files.grey).then((r) => { if (!r.ok) throw new Error(`${e.id}: ${r.status}`); return r.json() as Promise<TileGrey>; }),
    fetch(e.base + e.files.roads).then((r) => { if (!r.ok) throw new Error(`${e.id}: ${r.status}`); return r.json() as Promise<TileRoads>; }),
  ]);
  // H02: the fictional access lane to New Dawn Community, kept apart from the OpenStreetMap tile it lies in
  // and the mouth of Abuja Estate's entrance road on the street it joins (estateMouth.ts)
  const own = e.id === LANE_TILE ? { file: '/geo/fictional/new-dawn-lane.json', tool: 'build-access-lane' } : e.id === MOUTH_TILE ? { file: MOUTH_FILE, tool: 'build-estate-mouth' } : null;
  if (own) {
    const patch = await fetch(own.file).then((r) => { if (!r.ok) throw new Error(`${own.file}: ${r.status}`); return r.json() as Promise<LanePatch>; });
    const layers = withLane(roads.layers as Parameters<typeof withLane>[0], patch);
    if (layers) roads.layers = layers; else console.error(`${own.file} was built for another version of its section: run node tools/geo/${own.tool}.mjs`);
  }
  // (no file, no town: the model is not in the repository)
  if (TOWN_ALLOWED && e.id === TOWN_TILE) grey.town = await fetch(TOWN_DATA).then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? (r.json() as Promise<TownData>) : undefined)).catch(() => undefined);
  return { grey, roads };
}

let index: Promise<TileIndexEntry[]> | null = null;
/** The built tiles (none if the index is missing). */
export const tileIndex = () => (index ??= fetch('/geo/tiles/index.json').then((r) => (r.ok ? r.json() : { tiles: [] })).then((j: { tiles: TileIndexEntry[] }) => j.tiles).catch(() => []));
