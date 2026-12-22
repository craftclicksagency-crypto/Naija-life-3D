/**
 * Naija Life 3D world and district registry (data only; no rendering code).
 *
 * Two worlds:
 *  - abuja-estate: the fictional starter environment (own local street frame). Playable, default.
 *  - abuja-geo: the geographically grounded recreation of Abuja / the FCT. Every district shares one
 *    coordinate frame (NL-WUSE2-TM, packages/shared/src/geo.ts), so districts can later connect
 *    seamlessly once connecting road and map data exist. Scale error of this grid stays below
 *    ~30 ppm within 50 km of its origin (the whole FCT core).
 *
 * Districts are records, not code: adding one means adding data (bounds, map data, road graph,
 * landmarks, spawns) and a client loader key; core gameplay is not rewritten. Planned districts
 * below carry NO bounds, data or spawns: nothing about them is claimed until data is collected.
 *
 * Evidence levels (as everywhere in the project): VERIFIED, ESTIMATED, TYPICAL, ARTISTIC; and
 * NOT_COLLECTED where no source data has been gathered yet.
 */
import { NL_WUSE2_TM, worldToGeo, type LatLon, type TransverseMercatorGrid } from './geo.ts';

export type Evidence = 'VERIFIED' | 'ESTIMATED' | 'TYPICAL' | 'ARTISTIC' | 'NOT_COLLECTED';
export type WorldId = 'abuja-estate' | 'abuja-geo';
export type WorldType = 'fictional' | 'geographic';
export type DevelopmentStatus = 'playable' | 'in-development' | 'planned';

export interface CoordinateFrame {
  id: string;
  kind: 'local-fictional' | 'transverse-mercator';
  /** Projection for geographic frames (world x = east, y = up, z = south, metres). */
  grid: TransverseMercatorGrid | null;
  note: string;
}

export interface WorldDef {
  id: WorldId;
  displayName: string;
  type: WorldType;
  frame: CoordinateFrame;
}

export interface SpawnPoint {
  id: string;
  label: string;
  /** World position (frame of the district's world) and heading (three.js yaw). */
  x: number;
  y: number;
  z: number;
  yaw: number;
  source: string;
  evidence: Evidence;
}

export interface MapDataRef {
  id: string;
  /** Repository path (client-relative module or data file). */
  path: string;
  description: string;
  evidence: Evidence;
}

export interface DistrictDef {
  id: string;
  displayName: string;
  world: WorldId;
  status: DevelopmentStatus;
  /** Extent of the data the game has (world metres in the world's frame), or null if none. */
  bounds: { min: [number, number]; max: [number, number]; evidence: Evidence; note: string } | null;
  /** How much of the real district the data covers. */
  coverage: { kind: 'none' | 'sample' | 'full' | 'fictional'; note: string };
  mapData: MapDataRef[];
  /** Road graph module (client), or null. */
  roadGraph: string | null;
  /** Places and landmarks registry id (see placesRegistry.ts), or null. */
  landmarks: string | null;
  spawns: SpawnPoint[];
  /** Client world loader key (apps/client/src/world/worldLoaders.ts), or null if not loadable. */
  entry: string | null;
  /** OpenStreetMap boundary relation of the real district (national map, public/geo/ng-fct.json), or null if OSM has none. Map display only: it claims no game data. */
  osmBoundary: number | null;
  /** Districts joined to this one by road (one road network; moving between them is a road journey). */
  connectedTo: string[];
  notes: string;
}

export const ESTATE_FRAME: CoordinateFrame = {
  id: 'abuja-estate-street',
  kind: 'local-fictional',
  grid: null,
  note: 'Fictional street frame of apps/client/src/world/streetlife/layout.ts (s along the street, u across); not geographic.',
};
export const ABUJA_FRAME: CoordinateFrame = {
  id: NL_WUSE2_TM.name,
  kind: 'transverse-mercator',
  grid: NL_WUSE2_TM,
  note: 'One frame for every geographic district (packages/shared/src/geo.ts). x east, y up, z south.',
};

export const WORLDS: Readonly<Record<WorldId, WorldDef>> = {
  'abuja-estate': { id: 'abuja-estate', displayName: 'Abuja Estate', type: 'fictional', frame: ESTATE_FRAME },
  'abuja-geo': { id: 'abuja-geo', displayName: 'Abuja (geographic)', type: 'geographic', frame: ABUJA_FRAME },
};

const planned = (id: string, displayName: string, osmBoundary: number | null = null, notes = ''): DistrictDef => ({
  id, displayName, world: 'abuja-geo', status: 'planned', bounds: null, osmBoundary,
  coverage: { kind: 'none', note: 'No map data collected yet.' },
  mapData: [], roadGraph: null, landmarks: null, spawns: [], entry: null, connectedTo: [],
  notes: notes || 'Future expansion target. Nothing is modelled; no bounds or places are claimed.',
});

export const DISTRICTS: readonly DistrictDef[] = [
  {
    id: 'abuja-estate',
    displayName: 'Abuja Estate',
    world: 'abuja-estate',
    status: 'playable',
    bounds: null, // the street frame is not geographic; playable bounds live in layout.ts (PLAYABLE)
    coverage: { kind: 'fictional', note: 'An original estate (shops, restaurant, home) built on open ground beside Sani Abacha Way in Wuse II. Its buildings are not mapped places.' },
    mapData: [{ id: 'estate-layout', path: 'apps/client/src/world/streetlife/layout.ts', description: 'Street layout, cross-section, spawn and playable bounds', evidence: 'ARTISTIC' }],
    roadGraph: null,
    landmarks: null,
    spawns: [], // spawnPoint() in world/streetlife/layout.ts (SPAWN)
    entry: 'abuja-estate',
    osmBoundary: null, // an original place inside Wuse II: OpenStreetMap has no such estate
    connectedTo: ['wuse-2'], // by its entrance road, a T-junction on a real street (apps/client/src/world/link/abujaLink.ts)
    notes: 'Part of Wuse II on the ground and on the map; kept as its own scene, so that old saves stay valid. Its spawn and colliders come from its own scene modules.',
  },
  {
    id: 'wuse-2',
    displayName: 'Wuse II',
    world: 'abuja-geo',
    status: 'playable',
    bounds: { min: [-1948.99, -1605.14], max: [-1348.99, -1005.14], evidence: 'VERIFIED', note: 'Extent of the 600 × 600 m benchmark data around Aminu Kano Crescent / Alexandria Crescent (OSM, Open Buildings, Copernicus DEM); the real district is larger.' },
    coverage: { kind: 'sample', note: '193 OSM footprints, 88 OSM roads, terrain; only the benchmark area is modelled.' },
    mapData: [
      { id: 'wuse2-benchmark', path: 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json', description: 'Footprints, heights, roads, junctions, terrain (NL-WUSE2-TM)', evidence: 'VERIFIED' },
      { id: 'wuse2-roads', path: 'apps/client/src/world/wuse2/geo/wuse2-roads.json', description: 'GEO-3A road surfaces (widths and kerb profile ESTIMATED)', evidence: 'ESTIMATED' },
    ],
    roadGraph: 'apps/client/src/world/wuse2/geo/roadGraph.ts',
    landmarks: 'wuse-2',
    spawns: [
      { id: 'ajesa-sidewalk', label: 'Ajesa Street (sidewalk)', x: -1802.25, y: -7.96, z: -1020.27, yaw: 0.773, source: 'GEO-3A sidewalk layer (tested on the sidewalk)', evidence: 'ARTISTIC' },
    ],
    entry: 'wuse-2',
    osmBoundary: 12200353,
    connectedTo: ['abuja-estate'],
    notes: 'First playable geographic district (benchmark sample). Buildings, roads and terrain from verified data; facades, street furniture, vegetation, compounds and vehicles ARTISTIC.',
  },
  // Names and boundaries as in OpenStreetMap (FCT districts, admin_level 7)
  planned('wuse', 'Wuse', 12193652),
  planned('garki-i', 'Garki I', 12192918),
  planned('garki-ii', 'Garki II', 12192889),
  planned('maitama', 'Maitama', 12200352),
  planned('asokoro', 'Asokoro', 12200354),
  planned('central-business-district', 'Central Business District', 12193653),
  planned('jabi', 'Jabi', 12207340),
  planned('utako', 'Utako', 12207339),
  planned('wuye', 'Wuye', 12207343),
  planned('mabushi', 'Mabushi', 12207342),
  planned('kado', 'Kado', 12207341),
  planned('katampe', 'Katampe', 12210561),
  planned('jahi', 'Jahi', 12208724),
  planned('gwarinpa', 'Gwarinpa', 12208725),
  planned('guzape', 'Guzape', 12206404),
  planned('durumi', 'Durumi', 12207345),
  planned('gudu', 'Gudu', 12207368),
  planned('kukwaba', 'Kukwaba', 12207344),
  planned('dakibiyu', 'Dakibiyu', 12208781),
  planned('kaura', 'Kaura', 12208782),
  // no OSM district boundary yet
  planned('apo', 'Apo'),
  planned('lokogoma', 'Lokogoma'),
  planned('lugbe', 'Lugbe'),
];

/** Abuja Estate stays the default playable world. */
export const DEFAULT_DISTRICT = 'abuja-estate';

export const districtById = (id: string): DistrictDef | null => DISTRICTS.find((d) => d.id === id) ?? null;
export const playableDistricts = (): DistrictDef[] => DISTRICTS.filter((d) => d.status === 'playable' && d.entry);
export const worldOf = (d: DistrictDef): WorldDef => WORLDS[d.world];

/** Geographic bounds (lat/lon of the south-west and north-east corners) of a geographic district. */
export function districtGeoBounds(d: DistrictDef): { sw: LatLon; ne: LatLon } | null {
  const w = WORLDS[d.world];
  if (!d.bounds || !w.frame.grid) return null;
  // world z is south: max z is the southern edge
  return { sw: worldToGeo(d.bounds.min[0], d.bounds.max[1], w.frame.grid), ne: worldToGeo(d.bounds.max[0], d.bounds.min[1], w.frame.grid) };
}

/** District whose data bounds contain a world point (geographic world only). */
export function districtAt(world: WorldId, x: number, z: number): DistrictDef | null {
  return DISTRICTS.find((d) => d.world === world && d.bounds && x >= d.bounds.min[0] && x <= d.bounds.max[0] && z >= d.bounds.min[1] && z <= d.bounds.max[1]) ?? null;
}

/** Validation used by tests and when adding districts: unique ids, consistent references. */
export function validateRegistry(list: readonly DistrictDef[] = DISTRICTS): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const d of list) {
    if (ids.has(d.id)) errors.push(`duplicate id ${d.id}`);
    ids.add(d.id);
    if (!WORLDS[d.world]) errors.push(`${d.id}: unknown world ${d.world}`);
    if (d.status === 'playable' && !d.entry) errors.push(`${d.id}: playable without an entry loader`);
    if (d.status === 'planned' && (d.bounds || d.spawns.length || d.mapData.length)) errors.push(`${d.id}: planned district claims data`);
    if (WORLDS[d.world]?.type === 'geographic' && d.status === 'playable' && (!d.bounds || !d.spawns.length)) errors.push(`${d.id}: playable geographic district needs bounds and a spawn`);
    for (const s of d.spawns) if (d.bounds && (s.x < d.bounds.min[0] || s.x > d.bounds.max[0] || s.z < d.bounds.min[1] || s.z > d.bounds.max[1])) errors.push(`${d.id}: spawn ${s.id} outside bounds`);
    for (const c of d.connectedTo) if (!list.some((o) => o.id === c)) errors.push(`${d.id}: connected to unknown ${c}`);
  }
  return errors;
}
