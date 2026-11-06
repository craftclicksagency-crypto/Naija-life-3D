/**
 * The connected local road network of the playable Abuja areas, in one frame (the Abuja frame =
 * NL-WUSE2-TM world metres): the Wuse II streets (OpenStreetMap, as the game is built on them),
 * the fictional Estate Link, and Abuja Estate's main street. Routes, the minimap, the map, taxis and
 * auto drive all use it, in either area (the Wuse II world chunk is not needed: the streets come from
 * the street-map file). Pure (tests/geo/abuja-network.test.ts).
 */
import { buildRoadGraph, type RoadGraph, type RoadIn } from '../wuse2/geo/roadGraph.ts';
import { routeBetween, type Route, type RouteMode } from '../wuse2/geo/routing.ts';
import { clipRoads, type Box } from '../wuse2/geo/clipRoads.ts';
import { laneOffsets, lanePath } from '../../gameplay/autoDrive.ts';
import { PLAYABLE, streetPoint, worldToStreet } from '../streetlife/layout.ts';
import { D0, ESTATE_LINK_U, G, LINK_NAME, T, abujaToEstate, estateToAbuja, onLink, pastGate, type XZ } from './abujaLink.ts';

export type AreaId = 'wuse-2' | 'abuja-estate';
export interface NetworkRoad { osmId?: number; name: string | null; highway: string; width: number; oneway?: boolean; lanes?: number | null; xz?: XZ[] }

export const LINK_ROAD_ID = -1, ESTATE_STREET_ID = -2;
export const ESTATE_STREET_NAME = 'Abuja Estate main street';

/** The estate main street's centreline (Abuja frame), from the link's end (G) along the street. */
export function estateStreetLine(step = 4): XZ[] {
  const pts: XZ[] = [G];
  for (let s = -36 + step; s <= PLAYABLE.sMax; s += step) { const p = streetPoint(s, ESTATE_LINK_U); pts.push(estateToAbuja(p.x, p.z)); }
  return pts;
}

/** Which playable area a point (Abuja frame) belongs to, or null outside both. */
export function areaOf(X: number, Z: number, wuseBounds: { min: XZ; max: XZ }): AreaId | null {
  const l = onLink(X, Z);
  if (l) return pastGate(X, Z) ? 'abuja-estate' : 'wuse-2';
  if (X >= wuseBounds.min[0] && X <= wuseBounds.max[0] && Z >= wuseBounds.min[1] && Z <= wuseBounds.max[1]) return 'wuse-2';
  const [x, z] = abujaToEstate(X, Z);
  const st = worldToStreet(x, z);
  if (st.s >= PLAYABLE.sMin - 1 && st.s <= PLAYABLE.sMax && st.u >= PLAYABLE.uMin && st.u <= PLAYABLE.uMax) return 'abuja-estate';
  return null;
}

/** A point in an area's own world coordinates → Abuja frame, and back. */
export const toAbuja = (area: AreaId, x: number, z: number): XZ => (area === 'abuja-estate' ? estateToAbuja(x, z) : [x, z]);
export const fromAbuja = (area: AreaId, X: number, Z: number): XZ => (area === 'abuja-estate' ? abujaToEstate(X, Z) : [X, Z]);

export interface AbujaNetwork {
  graph: RoadGraph;
  /** `heading` (driving): the car's yaw at the start; the route then leaves the way it faces, never with a U-turn. */
  route(ax: number, az: number, bx: number, bz: number, mode: RouteMode, heading?: number): Route | null;
  /** Right-hand lane path of a drive route (auto drive). */
  lanePath(r: Route): XZ[];
}

/** The road surface ends this far inside a district's data window (tools/geo/build-roads.mjs). */
export const SURFACE_MARGIN = 5;
/** A district's data window shrunk to its road surface. */
export const surfaceOf = (b: Box): Box => ({ min: [b.min[0] + SURFACE_MARGIN, b.min[1] + SURFACE_MARGIN], max: [b.max[0] - SURFACE_MARGIN, b.max[1] - SURFACE_MARGIN] });
/**
 * Several neighbouring windows (Wuse II and expansion tiles): each shrunk only on the sides no other window
 * touches, so the surface (and the network) runs on across a seam where the tiles' roads meet.
 */
export function surfacesOf(boxes: Box[]): Box[] {
  const eq = (a: number, b: number) => Math.abs(a - b) < 0.01;
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 1;
  return boxes.map((b) => {
    const touches = (side: 'w' | 'e' | 'n' | 's') => boxes.some((o) => o !== b && (side === 'w' ? eq(o.max[0], b.min[0]) && overlap(o.min[1], o.max[1], b.min[1], b.max[1])
      : side === 'e' ? eq(o.min[0], b.max[0]) && overlap(o.min[1], o.max[1], b.min[1], b.max[1])
      : side === 'n' ? eq(o.max[1], b.min[1]) && overlap(o.min[0], o.max[0], b.min[0], b.max[0])
      : eq(o.min[1], b.max[1]) && overlap(o.min[0], o.max[0], b.min[0], b.max[0])));
    const m = (side: 'w' | 'e' | 'n' | 's') => (touches(side) ? 0 : SURFACE_MARGIN);
    return { min: [b.min[0] + m('w'), b.min[1] + m('n')], max: [b.max[0] - m('e'), b.max[1] - m('s')] } as Box;
  });
}

/**
 * `playable`: the areas with a road surface (Wuse II's data window). The OSM ways run on far beyond them;
 * routes use only the parts inside (and the Estate Link), so nobody is sent off the mapped area.
 */
export function buildAbujaNetwork(wuseRoads: NetworkRoad[], playable: Box[]): AbujaNetwork {
  const osm: RoadIn[] = wuseRoads.filter((r) => r.xz?.length).map((r) => ({ osmId: r.osmId ?? 0, name: r.name, highway: r.highway, lanes: r.lanes ?? null, oneway: !!r.oneway, points: r.xz! }));
  // Dokolo Close runs on past the surface to its OSM end (D0), where the Estate Link joins it
  const roads = clipRoads(osm, surfacesOf(playable), (x, z) => Math.hypot(x - D0[0], z - D0[1]) < 16);
  // the link starts at the exact OSM end point of Dokolo Close (a shared node = a junction)
  roads.push({ osmId: LINK_ROAD_ID, name: LINK_NAME, highway: 'residential', lanes: 2, oneway: false, points: [D0, T, G] });
  roads.push({ osmId: ESTATE_STREET_ID, name: ESTATE_STREET_NAME, highway: 'residential', lanes: 2, oneway: false, points: estateStreetLine() });
  const widths = new Map(wuseRoads.map((r) => [r.osmId ?? 0, r.width]));
  const graph = buildRoadGraph(roads, (id) => (id === LINK_ROAD_ID || id === ESTATE_STREET_ID ? 7 : widths.get(id) ?? 7));
  return {
    graph,
    route: (ax, az, bx, bz, mode, heading) => routeBetween(graph, ax, az, bx, bz, mode, 70, heading),
    lanePath: (r) => lanePath(r.points, laneOffsets(graph, r.edgeAt)),
  };
}
