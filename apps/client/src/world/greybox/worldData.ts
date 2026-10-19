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
  /** Timestamp of the OpenStreetMap database snapshot the extract came from (Overpass `osm3s.timestamp_osm_base`). */
  osmDataTimestamp?: string;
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
  /** True for a whole closed way (a roundabout or a loop): the last point returns to the first. */
  closed?: boolean;
  oneway?: boolean;
  bridge?: boolean;
  tunnel?: boolean;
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

/** A junction taken from OSM nodes shared by two or more roads. */
export interface WorldJunction {
  id: string;
  /** OSM node ids merged into this junction (a dual carriageway meets a side street at two nodes). */
  nodes?: string[];
  x: number;
  y: number;
  /** Names of the roads that meet here; unnamed ones look like "(unnamed service)". */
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

// ---------------------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------------------

/** Anything further from the origin than this is a unit mistake, not a city district (local metres). */
export const MAX_COORD = 100_000;
/** Rendering caps for absurd dimensions; a capped feature is reported in the load notes. */
export const MAX_ROAD_WIDTH = 100;
export const MAX_BUILDING_HEIGHT = 1000;

const CONFIDENCES: readonly string[] = ['verified', 'estimated', 'fictional'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isCoord = (v: unknown): v is number => isNum(v) && Math.abs(v) <= MAX_COORD;
const isStr = (v: unknown): v is string => typeof v === 'string';
const isPoint = (p: unknown): p is [number, number] => Array.isArray(p) && p.length === 2 && isCoord(p[0]) && isCoord(p[1]);
const label = (v: unknown) => {
  const s = String(v);
  return s.length > 40 ? `${s.slice(0, 40)}...` : s;
};

/**
 * Returns a list of problems; an empty list means the data can be rendered.
 * Strict on purpose: anything that would throw or draw NaN inside the Canvas is reported here, in words,
 * instead of leaving a blank screen. Missing `landmarks` and `junctions` are fine (treated as empty).
 */
export function validateWorldData(w: unknown): string[] {
  const errors: string[] = [];
  let extra = 0;
  const add = (msg: string) => {
    if (errors.length < 12) errors.push(msg);
    else extra++;
  };
  if (!isObj(w)) return ['not an object'];
  const d = w;
  if (d.schema !== 'naija-life-world/v0') add(`unknown schema "${label(d.schema)}"`);
  if (!isStr(d.name)) add('name is missing or not text');
  if (!isObj(d.crs) || !isStr(d.crs.name)) add('crs.name is missing or not text');

  const sourceIds = new Set<string>();
  if (!Array.isArray(d.sources) || d.sources.length === 0) add('no sources listed');
  else {
    d.sources.forEach((s: unknown, i) => {
      if (!isObj(s) || !isStr(s.id) || !isStr(s.name) || !isStr(s.licence) || !isStr(s.retrieved)) {
        add(`source[${i}]: id, name, licence and retrieved must all be text`);
        return;
      }
      for (const k of ['attribution', 'sha256'] as const) if (s[k] !== undefined && !isStr(s[k])) add(`source[${i}]: ${k} is not text`);
      sourceIds.add(s.id);
    });
  }

  if (d.window !== undefined) {
    const win = d.window;
    if (!isObj(win) || !isNum(win.halfSizeMetres) || !(win.halfSizeMetres > 0) || win.halfSizeMetres > MAX_COORD) {
      add('window.halfSizeMetres must be a finite number above 0');
    }
  }

  const conf = (v: unknown) => isStr(v) && CONFIDENCES.includes(v);

  if (!Array.isArray(d.roads)) add('roads must be an array');
  else {
    d.roads.forEach((r: unknown, i) => {
      if (!isObj(r)) return add(`road[${i}]: not an object`);
      const tag = `road[${i}] ${label(r.id)}`;
      if (!isStr(r.id)) add(`road[${i}]: id is missing or not text`);
      if (r.name !== undefined && !isStr(r.name)) add(`${tag}: name is not text`);
      if (!Array.isArray(r.points) || r.points.length < 2 || !r.points.every(isPoint)) add(`${tag}: bad centerline (need 2+ finite [east, north] points within ${MAX_COORD} m)`);
      if (!isNum(r.width) || !(r.width > 0)) add(`${tag}: bad width (${label(r.width)})`);
      if (!conf(r.confidence) || !conf(r.widthConfidence)) add(`${tag}: confidence and widthConfidence must be verified, estimated or fictional`);
      if (!isStr(r.sourceId) || !sourceIds.has(r.sourceId)) add(`${tag}: unknown source "${label(r.sourceId)}"`);
      for (const k of ['closed', 'oneway', 'bridge', 'tunnel'] as const) if (r[k] !== undefined && typeof r[k] !== 'boolean') add(`${tag}: ${k} is not true/false`);
    });
  }

  if (!Array.isArray(d.buildings)) add('buildings must be an array');
  else {
    d.buildings.forEach((b: unknown, i) => {
      if (!isObj(b)) return add(`building[${i}]: not an object`);
      const tag = `building[${i}] ${label(b.id)}`;
      if (!isStr(b.id)) add(`building[${i}]: id is missing or not text`);
      if (b.name !== undefined && !isStr(b.name)) add(`${tag}: name is not text`);
      if (!Array.isArray(b.footprint) || b.footprint.length < 3 || !b.footprint.every(isPoint)) add(`${tag}: bad footprint (need 3+ finite [east, north] points within ${MAX_COORD} m)`);
      if (!isNum(b.height) || !(b.height > 0)) add(`${tag}: bad height (${label(b.height)})`);
      if (!conf(b.confidence) || !conf(b.heightConfidence)) add(`${tag}: confidence and heightConfidence must be verified, estimated or fictional`);
      if (!isStr(b.sourceId) || !sourceIds.has(b.sourceId)) add(`${tag}: unknown source "${label(b.sourceId)}"`);
    });
  }

  if (d.landmarks !== undefined) {
    if (!Array.isArray(d.landmarks)) add('landmarks must be an array when present');
    else {
      d.landmarks.forEach((l: unknown, i) => {
        if (!isObj(l)) return add(`landmark[${i}]: not an object`);
        const tag = `landmark[${i}] ${label(l.id)}`;
        if (!isStr(l.id) || !isStr(l.name)) add(`${tag}: id and name must be text`);
        if (!isCoord(l.x) || !isCoord(l.y)) add(`${tag}: x and y must be finite numbers within ${MAX_COORD} m`);
      });
    }
  }

  if (d.junctions !== undefined) {
    if (!Array.isArray(d.junctions)) add('junctions must be an array when present');
    else {
      d.junctions.forEach((j: unknown, i) => {
        if (!isObj(j)) return add(`junction[${i}]: not an object`);
        const tag = `junction[${i}] ${label(j.id)}`;
        if (!isStr(j.id)) add(`junction[${i}]: id is missing or not text`);
        if (!isCoord(j.x) || !isCoord(j.y)) add(`${tag}: x and y must be finite numbers within ${MAX_COORD} m`);
        if (!Array.isArray(j.roads) || !j.roads.every(isStr)) add(`${tag}: roads must be an array of road names`);
        if (j.nodes !== undefined && (!Array.isArray(j.nodes) || !j.nodes.every(isStr))) add(`${tag}: nodes must be an array of text`);
      });
    }
  }

  if (extra > 0) errors.push(`...and ${extra} more problem${extra === 1 ? '' : 's'}`);
  return errors;
}

// ---------------------------------------------------------------------------------------------------------
// Cleaning (the viewer must cope with any schema-valid file, whatever the converter did or did not clean up)
// ---------------------------------------------------------------------------------------------------------

/** Points closer than this (metres) are the same point. */
export const POINT_EPS = 1e-3;
/** A footprint smaller than this is a line, not a building (the converter drops anything under 4 m2 itself). */
const MIN_RING_AREA = 1e-4;

type Pt = [number, number];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Drops consecutive points closer than `eps` to the last kept point. */
export function dedupePoints(points: readonly Pt[], eps = POINT_EPS): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (!q || dist(p, q) > eps) out.push(p);
  }
  return out;
}

export interface CleanRoad {
  /** Distinct consecutive points. For a closed road the closing point is not repeated: the last point joins the first. */
  points: Pt[];
  closed: boolean;
}

/**
 * A usable centerline, or null when fewer than two distinct points remain (nothing to draw).
 * A road is closed when it is flagged `closed`, or when it ends where it began; either way the loop is implied.
 */
export function cleanRoadPoints(points: readonly Pt[], closedFlag: boolean): CleanRoad | null {
  const pts = dedupePoints(points);
  let closed = closedFlag;
  if (pts.length >= 3 && dist(pts[0], pts[pts.length - 1]) <= POINT_EPS) {
    pts.pop();
    closed = true;
  }
  if (pts.length < 2) return null;
  if (closed && pts.length < 3) closed = false; // out and back along one segment is not a loop
  return { points: pts, closed };
}

const ringArea = (pts: readonly Pt[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};

/** A footprint ring without repeated points or a repeated closing point, or null when it has no area. */
export function cleanRing(points: readonly Pt[]): Pt[] | null {
  const pts = dedupePoints(points);
  while (pts.length > 1 && dist(pts[0], pts[pts.length - 1]) <= POINT_EPS) pts.pop();
  if (pts.length < 3 || Math.abs(ringArea(pts)) < MIN_RING_AREA) return null;
  return pts;
}

export interface PreparedWorld {
  world: WorldData;
  /** Plain-language list of what had to be cleaned or skipped; empty when the file was already tidy. */
  notes: string[];
}

/** Cleans validated data for rendering: deduplicates points, drops features with nothing to draw, caps absurd sizes. */
export function prepareWorld(raw: WorldData): PreparedWorld {
  let duplicatePoints = 0, roadsSkipped = 0, buildingsSkipped = 0, widthsCapped = 0, heightsCapped = 0, loopsImplied = 0;
  const roads: WorldRoad[] = [];
  for (const r of raw.roads) {
    const c = cleanRoadPoints(r.points, r.closed === true);
    if (!c) {
      roadsSkipped++;
      continue;
    }
    duplicatePoints += r.points.length - dedupePoints(r.points).length;
    if (c.closed && r.closed !== true) loopsImplied++;
    let width = r.width;
    if (width > MAX_ROAD_WIDTH) {
      width = MAX_ROAD_WIDTH;
      widthsCapped++;
    }
    roads.push({ ...r, width, points: c.points, closed: c.closed });
  }
  const buildings: WorldBuilding[] = [];
  for (const b of raw.buildings) {
    const ring = cleanRing(b.footprint);
    if (!ring) {
      buildingsSkipped++;
      continue;
    }
    duplicatePoints += b.footprint.length - dedupePoints(b.footprint).length;
    let height = b.height;
    if (height > MAX_BUILDING_HEIGHT) {
      height = MAX_BUILDING_HEIGHT;
      heightsCapped++;
    }
    buildings.push({ ...b, height, footprint: ring });
  }
  const notes: string[] = [];
  if (duplicatePoints) notes.push(`removed ${duplicatePoints} repeated point${duplicatePoints === 1 ? '' : 's'}`);
  if (roadsSkipped) notes.push(`skipped ${roadsSkipped} road${roadsSkipped === 1 ? '' : 's'} with fewer than 2 distinct points`);
  if (buildingsSkipped) notes.push(`skipped ${buildingsSkipped} building${buildingsSkipped === 1 ? '' : 's'} with no usable footprint`);
  if (loopsImplied) notes.push(`treated ${loopsImplied} road${loopsImplied === 1 ? '' : 's'} that return${loopsImplied === 1 ? 's' : ''} to the start point as ${loopsImplied === 1 ? 'a closed loop' : 'closed loops'}`);
  if (widthsCapped) notes.push(`capped ${widthsCapped} road width${widthsCapped === 1 ? '' : 's'} to ${MAX_ROAD_WIDTH} m`);
  if (heightsCapped) notes.push(`capped ${heightsCapped} building height${heightsCapped === 1 ? '' : 's'} to ${MAX_BUILDING_HEIGHT} m`);
  return { world: { ...raw, roads, buildings, landmarks: raw.landmarks ?? [], junctions: raw.junctions ?? [] }, notes };
}

// ---------------------------------------------------------------------------------------------------------
// Bounds
// ---------------------------------------------------------------------------------------------------------

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Bounds of the features themselves (roads, buildings, landmarks). */
export function worldBounds(w: WorldData): Bounds {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  w.roads.forEach((r) => r.points.forEach(([x, y]) => add(x, y)));
  w.buildings.forEach((b) => b.footprint.forEach(([x, y]) => add(x, y)));
  (w.landmarks ?? []).forEach((l) => add(l.x, l.y));
  if (!Number.isFinite(minX)) return { minX: -50, maxX: 50, minY: -50, maxY: 50 };
  return { minX, maxX, minY, maxY };
}

/** What the top-down camera must show: the features plus the whole clip window when the file records one. */
export function frameBounds(w: WorldData): Bounds {
  const b = worldBounds(w);
  const h = w.window?.halfSizeMetres;
  if (typeof h === 'number' && Number.isFinite(h) && h > 0) {
    return { minX: Math.min(b.minX, -h), maxX: Math.max(b.maxX, h), minY: Math.min(b.minY, -h), maxY: Math.max(b.maxY, h) };
  }
  return b;
}
