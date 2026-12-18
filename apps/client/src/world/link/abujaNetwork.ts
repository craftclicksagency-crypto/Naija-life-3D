/**
 * The connected local road network of the playable Abuja areas, in one frame (the Abuja frame =
 * NL-WUSE2-TM world metres): the Wuse II streets (OpenStreetMap, as the game is built on them),
 * the fictional Estate Link, Abuja Estate's main street and the estate's own fictional roads (Phase 1
 * Stage B, estateRoads.ts: the roundabout, Back Lane, Service Road, Clinic Road, two stubs). Routes, the minimap, the map, taxis and
 * auto drive all use it, in either area (the Wuse II world chunk is not needed: the streets come from
 * the street-map file). Pure (tests/geo/abuja-network.test.ts).
 */
import { buildRoadGraph, type GraphEdge, type RoadGraph, type RoadIn } from '../wuse2/geo/roadGraph.ts';
import { routeBetween, stationOf, type Route, type RouteMode } from '../wuse2/geo/routing.ts';
import { clipRoads, type Box } from '../wuse2/geo/clipRoads.ts';
import { laneOffsets, lanePath } from '../../gameplay/autoDrive.ts';
import { PLAYABLE, streetPoint, worldToStreet } from '../streetlife/layout.ts';
import { D0, ESTATE_LINK_U, G, LINK_NAME, T, abujaToEstate, estateToAbuja, onLink, onWuseLink, pastGate, type XZ } from './abujaLink.ts';
import { J1, R1_NODES, estateNetworkRoads, inEstateGrounds, inEstateRoadsInterior, type SU } from '../streetlife/estateRoads.ts';
import { CROSSINGS, inJunction } from './linkJunction.ts';
import { LANE_ID, LANE_JOINS_OSM_WAY, LANE_JUNCTION, LANE_LINE, LANE_NAME, LANE_WIDTH } from './newDawnLane.ts';

export type AreaId = 'wuse-2' | 'abuja-estate';
export interface NetworkRoad { osmId?: number; name: string | null; highway: string; width: number; oneway?: boolean; lanes?: number | null; xz?: XZ[] }

export const LINK_ROAD_ID = -1, ESTATE_STREET_ID = -2;
export const ESTATE_STREET_NAME = 'Abuja Estate main street';

/** A street-frame point of Abuja Estate (s, u) in the Abuja frame. */
export const estateSUToAbuja = ([s, u]: SU): XZ => { const p = streetPoint(s, u); return estateToAbuja(p.x, p.z); };
/** J1, where the estate's Back Lane joins the Estate Link (a vertex of both: a junction). */
export const J1_ABUJA: XZ = estateSUToAbuja(J1);

/**
 * The estate main street's centreline (Abuja frame), from the link's end (G) along the street to the
 * roundabout's south node, where it joins the ring (estateRoads.ts R1). Clinic Road joins at s 148, a
 * vertex when `step` divides 184 (the default 4 does).
 */
export function estateStreetLine(step = 4): XZ[] {
  const pts: XZ[] = [G];
  for (let s = -36 + step; s <= PLAYABLE.sMax - 2; s += step) pts.push(estateSUToAbuja([s, ESTATE_LINK_U]));
  pts.push(estateSUToAbuja(R1_NODES.south));
  return pts;
}

/**
 * An estate road's line in the Abuja frame with a vertex every few metres: the street frame bends, so a straight line
 * between two far corners (the Back Lane's are 450 m apart) would leave the asphalt, which follows the bend.
 */
function estateRoadLine(points: XZ[], step = 4): XZ[] {
  return points.flatMap((p, i) => {
    const a = points[i - 1];
    if (!a) return [estateSUToAbuja(p)];
    const n = Math.max(1, Math.ceil(dist(a, p) / step));
    return Array.from({ length: n }, (_, k) => estateSUToAbuja(k + 1 === n ? p : [a[0] + ((p[0] - a[0]) * (k + 1)) / n, a[1] + ((p[1] - a[1]) * (k + 1)) / n]));
  });
}

/**
 * Where estate traffic drives to in turn: the start of the main street and half way along the Back Lane. With the
 * roundabout at one end and the link at the other they make a loop, so a car always has a way on and never stops for
 * good in its lane at a road's end. (Further down the main street, the Back Lane is within the 40 m in which routing takes
 * another road for the same place.)
 */
export const estateTrafficStops = (): XZ[] => {
  const back = estateNetworkRoads().find((r) => r.name === 'Back Lane')!.points.map((p) => p as XZ);
  const long = back.slice(1).map((p, i) => [back[i], p] as [XZ, XZ]).sort((p, q) => dist(q[0], q[1]) - dist(p[0], p[1]))[0];
  const mid = (long[0][0] + long[1][0]) / 2;
  return [estateSUToAbuja([mid, long[0][1]]), estateSUToAbuja([PLAYABLE.sMin + 6, ESTATE_LINK_U])];
};

/** Where the link crosses Ahmadu Bello Way's two carriageways (on the link's centreline; 1 cm grid as the graph's nodes). */
export const JUNCTION_NODES: XZ[] = CROSSINGS.map((c) => [Math.round(c.point[0] * 100) / 100, Math.round(c.point[1] * 100) / 100]);
const dist = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** A polyline with a point inserted on the segment it lies on (within 0.5 m), if it is not a vertex already. */
function withVertex(points: XZ[], v: XZ): XZ[] {
  if (points.some((p) => dist(p, v) < 0.01)) return points;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = dist(a, b);
    if (!L) continue;
    const t = ((v[0] - a[0]) * (b[0] - a[0]) + (v[1] - a[1]) * (b[1] - a[1])) / (L * L);
    if (t <= 0 || t >= 1) continue;
    const q: XZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (dist(q, v) < 0.5) return [...points.slice(0, i), v, ...points.slice(i)];
  }
  return points;
}

/** Which playable area a point (Abuja frame) belongs to, or null outside both. */
export function areaOf(X: number, Z: number, wuseBounds: { min: XZ; max: XZ }): AreaId | null {
  const l = onLink(X, Z);
  if (l) return pastGate(X, Z) ? 'abuja-estate' : 'wuse-2';
  if (X >= wuseBounds.min[0] && X <= wuseBounds.max[0] && Z >= wuseBounds.min[1] && Z <= wuseBounds.max[1]) return 'wuse-2';
  const [x, z] = abujaToEstate(X, Z);
  const st = worldToStreet(x, z);
  if (st.s >= PLAYABLE.sMin - 1 && st.s <= PLAYABLE.sMax && st.u >= PLAYABLE.uMin && st.u <= PLAYABLE.uMax) return 'abuja-estate';
  if (inEstateGrounds(st.s, st.u)) return 'abuja-estate'; // the estate roads' grounds, inside the perimeter wall
  return null;
}

/** A point in an area's own world coordinates → Abuja frame, and back. */
export const toAbuja = (area: AreaId, x: number, z: number): XZ => (area === 'abuja-estate' ? estateToAbuja(x, z) : [x, z]);
export const fromAbuja = (area: AreaId, X: number, Z: number): XZ => (area === 'abuja-estate' ? abujaToEstate(X, Z) : [X, Z]);

export interface AbujaNetwork {
  graph: RoadGraph;
  /**
   * `heading` (driving): the car's yaw at the start; the route then leaves the way it faces, never with a U-turn.
   * `areas`: the area each end is in, where known (the start defaults to the network's area hint, the loaded
   * area). Abuja Estate's fictional placement lies over real Wuse II streets, so a point there is ambiguous: an
   * estate end starts on the estate's roads, a Wuse II end never does.
   */
  route(ax: number, az: number, bx: number, bz: number, mode: RouteMode, heading?: number, areas?: { a?: AreaId | null; b?: AreaId | null }): Route | null;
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
export function buildAbujaNetwork(wuseRoads: NetworkRoad[], playable: Box[], areaHint?: () => AreaId | null): AbujaNetwork {
  const osm: RoadIn[] = wuseRoads.filter((r) => r.xz?.length).map((r) => ({ osmId: r.osmId ?? 0, name: r.name, highway: r.highway, lanes: r.lanes ?? null, oneway: !!r.oneway, points: r.xz! }));
  // Dokolo Close runs on past the surface to its OSM end (D0), where the Estate Link joins it
  const roads = clipRoads(osm, surfacesOf(playable), (x, z) => Math.hypot(x - D0[0], z - D0[1]) < 16);
  // no real road runs through the link's walls: an OSM way crossing the drawn corridor is cut at it, so no route,
  // taxi or auto drive is sent into a wall. Dokolo Close keeps its own last metres into the link (the piece from the
  // data edge, and its end at D0). Wuse II Stage B: Ahmadu Bello Way (south tile wuse2-s1) crosses where the walls
  // open for it (linkJunction.ts), and meets the link there at a shared node on each carriageway (a crossroads).
  const throughLink = (x: number, z: number) => { const l = onWuseLink(x, z); return !!l && l.seg !== 0 && Math.hypot(x - D0[0], z - D0[1]) >= 16 && !inJunction(x, z, 1); };
  const open = clipRoads(roads, [], (x, z) => !throughLink(x, z)).map((r) => {
    const c = CROSSINGS.find((k) => k.osmId === r.osmId);
    if (r.osmId === LANE_JOINS_OSM_WAY) return { ...r, points: withVertex(r.points, LANE_JUNCTION) };
    return c ? { ...r, points: withVertex(r.points, JUNCTION_NODES[CROSSINGS.indexOf(c)]) } : r;
  });
  // H02: the fictional access lane to New Dawn Community's plot joins Herbert Macaulay Way's southbound carriageway at a
  // shared node (newDawnLane.ts), where that road is built
  if (open.some((r) => r.osmId === LANE_JOINS_OSM_WAY && r.points.some((p) => dist(p, LANE_JUNCTION) < 0.01))) open.push({ osmId: LANE_ID, name: LANE_NAME, highway: 'service', lanes: 2, oneway: false, points: LANE_LINE });
  // the link starts at the exact OSM end point of Dokolo Close (a shared node = a junction), crosses both carriageways
  // of Ahmadu Bello Way at shared nodes, and J1 is a vertex of the link: the estate's Back Lane joins there
  open.push({ osmId: LINK_ROAD_ID, name: LINK_NAME, highway: 'residential', lanes: 2, oneway: false, points: [D0, ...[...JUNCTION_NODES].sort((p, q) => dist(p, D0) - dist(q, D0)), T, J1_ABUJA, G] });
  open.push({ osmId: ESTATE_STREET_ID, name: ESTATE_STREET_NAME, highway: 'residential', lanes: 2, oneway: false, points: estateStreetLine() });
  const widths = new Map(wuseRoads.map((r) => [r.osmId ?? 0, r.width]));
  widths.set(LANE_ID, LANE_WIDTH);
  // the estate's own roads share exact vertices with the street (J2, the ring's south node), the link (J1) and each other
  for (const r of estateNetworkRoads()) {
    open.push({ osmId: r.networkId, name: r.name, highway: 'residential', lanes: r.lanes, oneway: r.oneway, points: estateRoadLine(r.points as XZ[]) });
    widths.set(r.networkId, r.width);
  }
  const graph = buildRoadGraph(open, (id) => (id === LINK_ROAD_ID || id === ESTATE_STREET_ID ? 7 : widths.get(id) ?? 7));
  // Walls separate the estate's own roads from the main street and the link (routing does not know walls): a
  // point on their grounds starts or ends on the nearest of them (and any other within a few metres, e.g. at a
  // junction), never on a street beyond a wall: not even another estate road whose end lies across one.
  const estateIds = new Set(estateNetworkRoads().map((r) => r.networkId));
  const estateEdges = graph.edges.filter((e) => estateIds.has(e.osmId));
  // the estate's own roads, its main street and the link past its gate: no Wuse II point starts on them
  const estateSide = (e: GraphEdge) => estateIds.has(e.osmId) || e.osmId === ESTATE_STREET_ID || (e.osmId === LINK_ROAD_ID && e.points.every(([X, Z]) => pastGate(X, Z)));
  // Wuse II Stage C.1: the estate's placement lies over real streets that are now part of the main network (Parakou
  // Crescent, Dakala, Nairobi and Misratah Streets, joined through section [-1,1]), so an end known to be in one area
  // never snaps to the other's roads anywhere: an estate end only to the estate's roads, its main street and the link; a
  // Wuse II end never to those (except the link's Wuse II side).
  const estateOrLink = (e: GraphEdge) => estateIds.has(e.osmId) || e.osmId === ESTATE_STREET_ID || e.osmId === LINK_ROAD_ID;
  const snapBehindWalls = (X: number, Z: number, area: AreaId | null | undefined): ((e: GraphEdge) => boolean) | undefined => {
    const [x, z] = abujaToEstate(X, Z), st = worldToStreet(x, z);
    if (!inEstateRoadsInterior(st.s, st.u)) return area === 'abuja-estate' ? estateOrLink : area === 'wuse-2' ? (e) => !estateSide(e) : undefined;
    if (area === 'wuse-2') return (e) => !estateSide(e); // a real Wuse II street under the estate's placement
    const d = new Map(estateEdges.map((e) => [e, stationOf(e.points, X, Z).d] as const));
    const nearest = Math.min(...d.values());
    return (e) => (d.get(e) ?? Infinity) <= nearest + 5;
  };
  return {
    graph,
    route: (ax, az, bx, bz, mode, heading, areas) => routeBetween(graph, ax, az, bx, bz, mode, 70, heading, {
      a: snapBehindWalls(ax, az, areas?.a !== undefined ? areas.a : areaHint?.()),
      b: snapBehindWalls(bx, bz, areas?.b),
    }),
    lanePath: (r) => lanePath(r.points, laneOffsets(graph, r.edgeAt)),
  };
}
