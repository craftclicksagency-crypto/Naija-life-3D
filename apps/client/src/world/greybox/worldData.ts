/**
 * World data for the geographic grey-box (schema v0).
 *
 * Coordinates are local metres: x = east, y = north, origin at `crs.origin` (a lat/lon the
 * pipeline records). Every feature says where it came from and how much to trust it, so an
 * estimate or an invention can never be mistaken for surveyed data:
 *   verified  - taken directly from a cited source
 *   estimated - derived or defaulted (for example a road width or building height with no tag)
 *   fictional - added for gameplay, not from the real world
 */
export type Confidence = 'verified' | 'estimated' | 'fictional';

export interface WorldSource {
  id: string;
  name: string;
  url?: string;
  licence: string;
  /** ISO date the data was retrieved. */
  retrieved: string;
  attribution?: string;
  /** Checksum and server of the raw download, for reproducibility. */
  sha256?: string;
  endpoint?: string;
}

export interface WorldRoad {
  id: string;
  name?: string;
  /** OSM-style highway class, for example "primary", "residential". */
  highway: string;
  /** Carriageway width in metres. */
  width: number;
  widthConfidence: Confidence;
  /** How the width was obtained, for example "width tag" or "default for highway=primary". */
  widthBasis?: string;
  confidence: Confidence;
  sourceId: string;
  osmId?: string;
  /** Centerline, [east, north] metres. */
  points: [number, number][];
}

export interface WorldBuilding {
  id: string;
  name?: string;
  height: number;
  heightConfidence: Confidence;
  heightBasis?: string;
  confidence: Confidence;
  sourceId: string;
  osmId?: string;
  /** Footprint ring, [east, north] metres (not repeated at the end). */
  footprint: [number, number][];
}

export interface WorldLandmark {
  id: string;
  name: string;
  kind?: string;
  x: number;
  y: number;
  confidence: Confidence;
  sourceId: string;
}

/** A junction taken from an OSM node shared by two or more roads. */
export interface WorldJunction {
  id: string;
  x: number;
  y: number;
  /** Names of the roads that meet here. */
  roads: string[];
  confidence: Confidence;
  sourceId: string;
}

export interface WorldData {
  schema: 'naija-life-world/v0';
  name: string;
  /** True for test fixtures: shown with a loud warning and never treated as Wuse II. */
  synthetic?: boolean;
  crs: { name: string; origin?: { lat: number; lon: number }; note?: string };
  sources: WorldSource[];
  roads: WorldRoad[];
  buildings: WorldBuilding[];
  landmarks: WorldLandmark[];
  junctions?: WorldJunction[];
  /** The square clip window around the origin (half the side length, metres). */
  window?: { halfSizeMetres: number };
}

const isPoint = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** Returns a list of problems; an empty list means the data can be rendered. */
export function validateWorldData(w: unknown): string[] {
  const errors: string[] = [];
  const d = w as Partial<WorldData> | null;
  if (!d || typeof d !== 'object') return ['not an object'];
  if (d.schema !== 'naija-life-world/v0') errors.push(`unknown schema "${String(d.schema)}"`);
  if (!Array.isArray(d.sources) || d.sources.length === 0) errors.push('no sources listed');
  const sourceIds = new Set((d.sources ?? []).map((s) => s.id));
  (d.roads ?? []).forEach((r, i) => {
    if (!Array.isArray(r.points) || r.points.length < 2 || !r.points.every(isPoint)) errors.push(`road[${i}] ${r.id}: bad centerline`);
    if (!(r.width > 0)) errors.push(`road[${i}] ${r.id}: bad width`);
    if (!sourceIds.has(r.sourceId)) errors.push(`road[${i}] ${r.id}: unknown source "${r.sourceId}"`);
  });
  (d.buildings ?? []).forEach((b, i) => {
    if (!Array.isArray(b.footprint) || b.footprint.length < 3 || !b.footprint.every(isPoint)) errors.push(`building[${i}] ${b.id}: bad footprint`);
    if (!(b.height > 0)) errors.push(`building[${i}] ${b.id}: bad height`);
    if (!sourceIds.has(b.sourceId)) errors.push(`building[${i}] ${b.id}: unknown source "${b.sourceId}"`);
  });
  return errors;
}

export function worldBounds(w: WorldData): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  w.roads.forEach((r) => r.points.forEach(([x, y]) => add(x, y)));
  w.buildings.forEach((b) => b.footprint.forEach(([x, y]) => add(x, y)));
  w.landmarks.forEach((l) => add(l.x, l.y));
  if (!Number.isFinite(minX)) return { minX: -50, maxX: 50, minY: -50, maxY: 50 };
  return { minX, maxX, minY, maxY };
}
