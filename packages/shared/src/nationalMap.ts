/**
 * National map data (built from OpenStreetMap by tools/geo/build-nigeria-map.mjs and
 * tools/geo/build-street-map.ts; served from apps/client/public/geo and fetched by the map on
 * demand) and the queries on it: point-in-polygon, "where is this point" (state, area council,
 * district), label anchors. Coordinates are [lon, lat] (WGS84); geographic game worlds convert
 * through NL-WUSE2-TM (geo.ts worldToGeo), so the map and the game agree.
 */
export type LonLat = [number, number];
export interface MapPolygon { outer: LonLat[][]; inner: LonLat[][]; bbox: [number, number, number, number] }
export interface StateFeature extends MapPolygon { id: string; name: string; iso: string | null; osmId: number }
export interface PlaceNode { id: string; name: string; kind: string; lat: number; lon: number; population?: number | null; capital?: string | null; state?: string | null }
export interface NationalData { attribution: string; country: MapPolygon & { name: string; osmId: number }; states: StateFeature[]; cities: PlaceNode[] }
export interface StatesDetail { attribution: string; states: StateFeature[]; towns: PlaceNode[] }
export interface CouncilFeature extends MapPolygon { id: string; name: string; osmId: number }
export interface DistrictFeature extends MapPolygon { id: string; name: string; osmId: number; adminLevel: number; zone: string | null }
export interface FctPlace { id: string; name: string; kind: string; lat: number; lon: number; district: string | null; council: string | null }
export interface FctData { attribution: string; councils: CouncilFeature[]; districts: DistrictFeature[]; places: FctPlace[] }
/** A road of a street file. WGS84 points (pts) or game coordinates (xz), or both: Wuse II (Stage C.3) ships xz only and the
 * map derives pts from them (worldToGeo), which keeps the file within its size budget. */
export interface StreetRoad { osmId?: number; name: string | null; highway: string; width: number; oneway?: boolean; lanes?: number | null; pts?: LonLat[]; /** Game coordinates (NL-WUSE2-TM world metres), for routing. */ xz?: [number, number][] }
/** A street road's WGS84 points: its own, or derived from its game coordinates (computed once per road). */
const ptsCache = new WeakMap<StreetRoad, LonLat[]>();
export function streetRoadPts(r: StreetRoad, toGeo: (x: number, z: number) => { lat: number; lon: number }): LonLat[] {
  if (r.pts) return r.pts;
  let p = ptsCache.get(r);
  if (!p) { p = (r.xz ?? []).map(([x, z]) => { const g = toGeo(x, z); return [g.lon, g.lat] as LonLat; }); ptsCache.set(r, p); }
  return p;
}
export interface StreetPoi { id: string; name: string; category: string; osm: string; lat: number; lon: number; x: number; z: number }
/** Street-level map of a playable area (roads as driven in the game, OSM points of interest). */
/** `sections` (Wuse II Stage C.1): every built 600 m section [west, south, east, north], the window first; `playable` is the window. */
export interface StreetData { attribution: string; districtId: string; bbox: [number, number, number, number]; playable: [number, number, number, number]; sections?: [number, number, number, number][]; roads: StreetRoad[]; pois: StreetPoi[]; /** File (in geo/streets/) of the mapped-only roads around the district: in OSM, not built or drivable. */ mapped?: string; /** OpenStreetMap footpaths of the built sections (footway, path, steps, pedestrian; WLD-24): walking only. `joined`: meets the streets at shared OSM nodes (routed on); the rest are drawn only. */ footpaths?: (StreetRoad & { joined: boolean })[] }
/** Roads mapped in OpenStreetMap around a district that the game has not built (drawn as "mapped only", never driven). */
export interface MappedRoads { attribution: string; districtId: string; note: string; roads: { osmId: number; name: string | null; highway: string; pts: LonLat[] }[] }

export const FCT_ISO = 'NG-FC';

function inRing(r: LonLat[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export const inBBox = (b: [number, number, number, number], lon: number, lat: number) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
export function inPolygon(f: MapPolygon, lon: number, lat: number): boolean {
  return inBBox(f.bbox, lon, lat) && f.outer.some((r) => inRing(r, lon, lat)) && !f.inner.some((r) => inRing(r, lon, lat));
}

export interface GeoLocation { state: StateFeature | null; council: CouncilFeature | null; district: DistrictFeature | null }
/** Which state, FCT area council and district contain a point (any layer may be missing). */
export function locate(lon: number, lat: number, data: { states?: StateFeature[]; fct?: FctData | null }): GeoLocation {
  const state = data.states?.find((s) => inPolygon(s, lon, lat)) ?? null;
  const inFct = !state || state.iso === FCT_ISO;
  return {
    state,
    council: inFct ? data.fct?.councils.find((c) => inPolygon(c, lon, lat)) ?? null : null,
    district: inFct ? data.fct?.districts.find((d) => inPolygon(d, lon, lat)) ?? null : null,
  };
}

/** Area-weighted centroid of the largest outer ring (label anchor). */
export function labelPoint(f: MapPolygon): LonLat {
  let best: LonLat[] = f.outer[0] ?? [], bestA = -1;
  for (const r of f.outer) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = r; } }
  let A = 0, cx = 0, cy = 0;
  for (let i = 0, j = best.length - 1; i < best.length; j = i++) {
    const f2 = best[j][0] * best[i][1] - best[i][0] * best[j][1];
    A += f2; cx += (best[j][0] + best[i][0]) * f2; cy += (best[j][1] + best[i][1]) * f2;
  }
  if (Math.abs(A) < 1e-12) return best[0] ?? [0, 0];
  return [cx / (3 * A), cy / (3 * A)];
}

/** Web Mercator y (degrees-equivalent, so x and y share one scale). */
export const mercY = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
export const invMercY = (y: number) => (Math.atan(Math.exp((y * Math.PI) / 180)) * 360) / Math.PI - 90;
