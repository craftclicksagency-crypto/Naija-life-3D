/**
 * Wuse II benchmark data and site functions shared by the playable world (Wuse2World) and its
 * physics, places and vehicles. Same data and functions the GEO dev viewer uses; nothing here
 * changes footprints, heights or roads.
 */
import data from './geo/wuse2-benchmark.json';
import roadData from './geo/wuse2-roads.json';
import { planDistrict, type KitBuilding, type XZ } from './geo/buildingKit';
import { makeGroundY, makeRoadDistance, makeRoadSurfaceTest, type TerrainGrid } from './geo/siteFns';
import { makeLayerTest } from './geo/streetFurniture';
import { ringsWithin } from './geo/ringIndex';
import { buildRoadGraph } from './geo/roadGraph';
import { clipRoads } from './geo/clipRoads';

export interface Wuse2Road { osmId: number; name: string | null; highway: string; lanes: number | null; oneway: boolean; points: XZ[] }
export const D = data as unknown as {
  terrain: TerrainGrid & { imageryUV: number[] };
  roads: Wuse2Road[];
  junctions: { osmNode: number; with: string; world: XZ }[];
  buildings: (KitBuilding & { footprintStatus: string })[];
};
const R = roadData as unknown as { roads: { osmId: number; widthM: number; kerbed: boolean }[]; layers: Record<string, { pos: number[]; idx: number[]; height: number }> };
export const ROAD_META = R.roads;
export const ROAD_LAYERS = R.layers;
export const T = D.terrain;
export const groundY = makeGroundY(T);
export const roadDistance = makeRoadDistance(D.roads);
export const onRoadSurface = makeRoadSurfaceTest(ROAD_LAYERS);
export const onLayer = makeLayerTest(ROAD_LAYERS);
export const BOUNDS = { min: [T.origin[0], T.origin[1]] as XZ, max: [T.origin[0] + T.step * (T.size - 1), T.origin[1] + T.step * (T.heights.length / T.size - 1)] as XZ };

/** The approved GEO-3B styling: district variation for every building with a height; the boutique design. */
export const BOUTIQUE_ID = 248402647;
const DISTRICT_PLAN = planDistrict(D.buildings);
export const STYLED_BUILDINGS = D.buildings.map((b) => (b.height == null ? b : { ...b, vary: true, look: DISTRICT_PLAN.get(b.osmId), ...(b.osmId === BOUTIQUE_ID ? { design: 'boutique' as const } : {}) }));
export const ALL_IDS = D.buildings.map((b) => b.osmId);
export const DETAIL_IDS = D.buildings.filter((b) => b.height != null).map((b) => b.osmId);
export const OBSTACLES = D.buildings.map((b) => b.footprint);
/** Is a building nearer than a margin (geo/ringIndex.ts)? */
export const nearBuilding = ringsWithin(OBSTACLES);

/** Layers walked or driven on, from the highest (stone kerb) to the road. */
const SURFACE_ORDER = ['stoneKerb', 'sidewalk', 'edgeKerb', 'drain', 'gutter', 'markings', 'asphalt'];
/**
 * Walking surface height: the GEO-3A layer surface where there is one (terrain + layer height, as
 * GeoRoads draws it), else the terrain mesh (drawn 0.1 m below the bilinear surface).
 */
export function wuse2Ground(x: number, z: number): number {
  const g = groundY(x, z);
  for (const name of SURFACE_ORDER) if (onLayer(name, x, z)) return g + (ROAD_LAYERS[name]?.height ?? 0);
  return g - 0.1;
}
const DRIVE_LAYERS = ['asphalt', 'markings', 'edgeKerb', 'gutter', 'drain', 'stoneKerb', 'sidewalk'];
/** Road layers (and sidewalks, for driveway crossings) a car may use; paved forecourts are added by the scene. */
export const onDrivableLayer = (x: number, z: number) => DRIVE_LAYERS.some((l) => onLayer(l, x, z));

/**
 * Road graph of the OSM centrelines (VERIFIED topology and names), clipped to the road surface: the ways
 * run on past the data window, but routes and the road-name HUD only use what can be walked and driven
 * (and Dokolo Close to its end, where the Estate Link joins).
 */
const SURFACE = { min: [BOUNDS.min[0] + 5, BOUNDS.min[1] + 5] as XZ, max: [BOUNDS.max[0] - 5, BOUNDS.max[1] - 5] as XZ };
export const ROAD_GRAPH = buildRoadGraph(clipRoads(D.roads, [SURFACE]), (id) => R.roads.find((r) => r.osmId === id)?.widthM ?? 7);
