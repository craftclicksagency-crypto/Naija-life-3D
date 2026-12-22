/**
 * The connected local road network of the playable Abuja areas, in one frame (the Abuja frame =
 * NL-WUSE2-TM world metres): the Wuse II streets (OpenStreetMap, as the game is built on them),
 * Abuja Estate's entrance road (abujaLink.ts), Abuja Estate's main street and the estate's own fictional roads (Phase 1
 * Stage B, estateRoads.ts: the roundabout, Back Lane, Service Road, Clinic Road, two stubs). Routes, the minimap, the map, taxis and
 * auto drive all use it, in either area (the Wuse II world chunk is not needed: the streets come from
 * the street-map file). Pure (tests/geo/abuja-network.test.ts).
 */
import { buildRoadGraph, type GraphEdge, type RoadGraph, type RoadIn } from '../wuse2/geo/roadGraph.ts';
import { OFF, routeBetween, stationOf, type Route, type RouteMode } from '../wuse2/geo/routing.ts';
/** How far from a built road a place may be and still get a route (the rest is walked across the ground). */
const FAR_SNAP_M = 400;
import { clipRoads, type Box } from '../wuse2/geo/clipRoads.ts';
import { laneOffsets, lanePath } from '../../gameplay/autoDrive.ts';
import { atOnce, type Job } from '../../engine/timeSlice.ts';
import { PLAYABLE, streetPoint, worldToStreet } from '../streetlife/layout.ts';
import { D0, ENTRANCE_OSM_WAY, ESTATE_LINK_U, G, LINK_NAME, T, abujaToEstate, estateToAbuja, onLink, pastGate, type XZ } from './abujaLink.ts';
import { J1, R1_NODES, estateNetworkRoads, inEstateRoadsInterior, type SU } from '../streetlife/estateRoads.ts';
import { estateDistance, inEstate } from './estatePad.ts';
import { TOWN_ALLOWED, TOWN_JOINS_OSM_WAY, TOWN_JUNCTION, TOWN_STREETS } from '../town/townPlan.ts';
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
  if (inEstate(X, Z)) return 'abuja-estate'; // inside its walls (estatePad.ts)
  return null;
}

/** A point in an area's own world coordinates → Abuja frame, and back. */
export const toAbuja = (area: AreaId, x: number, z: number): XZ => (area === 'abuja-estate' ? estateToAbuja(x, z) : [x, z]);
export const fromAbuja = (area: AreaId, X: number, Z: number): XZ => (area === 'abuja-estate' ? abujaToEstate(X, Z) : [X, Z]);

export interface AbujaNetwork {
  graph: RoadGraph;
  /**
   * The walking network: `graph` and the OpenStreetMap footpaths joined to it (footway, path, steps, pedestrian;
   * WLD-24). Built on the first walking route. Only walking routes use it: driving, taxis, Auto Drive and traffic use
   * `graph`, which has no footpaths.
   */
  walkGraph(): RoadGraph;
  /**
   * `heading` (driving): the car's yaw at the start; the route then leaves the way it faces, never with a U-turn.
   * `areas`: the area each end is in, where known (the start defaults to the network's area hint, the loaded
   * area). Abuja Estate's walls stand close to real streets, so the nearest road can lie beyond one: an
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
 * routes use only the parts inside (and the estate's roads), so nobody is sent off the mapped area.
 */
export const buildAbujaNetwork = (wuseRoads: NetworkRoad[], playable: Box[], areaHint?: () => AreaId | null): AbujaNetwork => atOnce(abujaNetworkJob(wuseRoads, playable, areaHint));

/** OpenStreetMap ways for walking only (WLD-24): in the walking graph, never in the drivable one. */
export const FOOT_HIGHWAY = /^(footway|path|steps|pedestrian)$/;

/** `clipRoads` a few roads at a time (it takes each road by itself), with a pause after each lot. */
function* clipJob(roads: RoadIn[], boxes: Box[], extra: (x: number, z: number) => boolean): Job<RoadIn[]> {
  const out: RoadIn[] = [];
  for (let i = 0; i < roads.length; i += 2) { out.push(...clipRoads(roads.slice(i, i + 2), boxes, extra)); yield; }
  return out;
}
/** The same as a job that may pause, for building it while the game runs. */
export function* abujaNetworkJob(wuseRoads: NetworkRoad[], playable: Box[], areaHint?: () => AreaId | null): Job<AbujaNetwork> {
  // footpaths (WLD-24) are kept out of the drivable graph; they join the walking graph only
  const footIn: RoadIn[] = wuseRoads.filter((r) => r.xz?.length && FOOT_HIGHWAY.test(r.highway)).map((r) => ({ osmId: r.osmId ?? 0, name: r.name, highway: r.highway, lanes: 1, oneway: false, points: r.xz! }));
  const osm: RoadIn[] = wuseRoads.filter((r) => r.xz?.length && !FOOT_HIGHWAY.test(r.highway)).map((r) => ({ osmId: r.osmId ?? 0, name: r.name, highway: r.highway, lanes: r.lanes ?? null, oneway: !!r.oneway, points: r.xz! }));
  // Abuja Estate stands on open ground in Wuse II (abujaLink.ts): no real street runs through it, only unnamed service
  // tracks, which end at its wall. Its entrance meets the real street at a shared node on that street's centreline.
  const roads = yield* clipJob(osm, surfacesOf(playable), () => false);
  // (a few metres of track left between two of its walls lead nowhere, and are dropped)
  const strip = (r: RoadIn) => r.points.length >= 2 && [r.points[0], r.points[r.points.length - 1]].every(([x, z]) => estateDistance(x, z) < 1.5) && r.points.reduce((s, p, i) => (i ? s + dist(p, r.points[i - 1]) : 0), 0) < 30;
  const open = (yield* clipJob(roads, [], (x, z) => !inEstate(x, z))).filter((r) => !strip(r)).map((r) => {
    if (r.osmId === LANE_JOINS_OSM_WAY) return { ...r, points: withVertex(r.points, LANE_JUNCTION) };
    if (r.osmId === ENTRANCE_OSM_WAY) return { ...r, points: withVertex(r.points, D0) };
    if (TOWN_ALLOWED && r.osmId === TOWN_JOINS_OSM_WAY) return { ...r, points: withVertex(r.points, TOWN_JUNCTION) };
    return r;
  });
  // H02: the fictional access lane to New Dawn Community's plot joins Herbert Macaulay Way's southbound carriageway at a
  // shared node (newDawnLane.ts), where that road is built
  if (open.some((r) => r.osmId === LANE_JOINS_OSM_WAY && r.points.some((p) => dist(p, LANE_JUNCTION) < 0.01))) open.push({ osmId: LANE_ID, name: LANE_NAME, highway: 'service', lanes: 2, oneway: false, points: LANE_LINE });
  // the town's own streets, from a shared node on the real service road (townPlan.ts; the owner's own game only)
  const town = TOWN_ALLOWED && open.some((r) => r.osmId === TOWN_JOINS_OSM_WAY && r.points.some((p) => dist(p, TOWN_JUNCTION) < 0.01)) ? TOWN_STREETS : [];
  for (const r of town) open.push({ osmId: r.id, name: r.name, highway: 'service', lanes: 2, oneway: false, points: r.line });
  // the entrance road starts on the real street, and J1 is a vertex of it: the estate's Back Lane joins there
  open.push({ osmId: LINK_ROAD_ID, name: LINK_NAME, highway: 'residential', lanes: 2, oneway: false, points: [D0, T, J1_ABUJA, G] });
  open.push({ osmId: ESTATE_STREET_ID, name: ESTATE_STREET_NAME, highway: 'residential', lanes: 2, oneway: false, points: estateStreetLine() });
  const widths = new Map(wuseRoads.map((r) => [r.osmId ?? 0, r.width]));
  widths.set(LANE_ID, LANE_WIDTH);
  for (const r of town) widths.set(r.id, r.width);
  // the estate's own roads share exact vertices with the street (J2, the ring's south node), the link (J1) and each other
  for (const r of estateNetworkRoads()) {
    open.push({ osmId: r.networkId, name: r.name, highway: 'residential', lanes: r.lanes, oneway: r.oneway, points: estateRoadLine(r.points as XZ[]) });
    widths.set(r.networkId, r.width);
  }
  yield;
  const graph = buildRoadGraph(open, (id) => (id === LINK_ROAD_ID || id === ESTATE_STREET_ID ? 7 : widths.get(id) ?? 7));
  yield;
  // Walls separate the estate's own roads from the main street and the link (routing does not know walls): a
  // point on their grounds starts or ends on the nearest of them (and any other within a few metres, e.g. at a
  // junction), never on a street beyond a wall: not even another estate road whose end lies across one.
  const estateIds = new Set(estateNetworkRoads().map((r) => r.networkId));
  const estateEdges = graph.edges.filter((e) => estateIds.has(e.osmId));
  // the estate's own roads, its main street and the link past its gate: no Wuse II point starts on them
  const estateSide = (e: GraphEdge) => estateIds.has(e.osmId) || e.osmId === ESTATE_STREET_ID || (e.osmId === LINK_ROAD_ID && e.points.every(([X, Z]) => pastGate(X, Z)));
  // Real streets and tracks run close by the estate's walls, so an end known to be in one area
  // never snaps to the other's roads anywhere: an estate end only to the estate's roads, its main street and the link; a
  // Wuse II end never to those (except the link's Wuse II side).
  const estateOrLink = (e: GraphEdge) => estateIds.has(e.osmId) || e.osmId === ESTATE_STREET_ID || e.osmId === LINK_ROAD_ID;
  const snapBehindWalls = (X: number, Z: number, area: AreaId | null | undefined): ((e: GraphEdge) => boolean) | undefined => {
    const [x, z] = abujaToEstate(X, Z), st = worldToStreet(x, z);
    if (!inEstateRoadsInterior(st.s, st.u)) return area === 'abuja-estate' ? estateOrLink : area === 'wuse-2' ? (e) => !estateSide(e) : undefined;
    if (area === 'wuse-2') return (e) => !estateSide(e);
    const nearest = Math.min(...estateEdges.map((e) => stationOf(e.points, X, Z).d));
    return (e) => estateIds.has(e.osmId) && stationOf(e.points, X, Z).d <= nearest + 5;
  };
  // the walking graph: the same roads and the footpaths inside the playable surface and outside the estate's walls, which
  // join the streets at their shared OpenStreetMap nodes (built once, on the first walking route)
  let walk: RoadGraph | null = null;
  const walkGraph = () => {
    if (walk) return walk;
    const foot = clipRoads(clipRoads(footIn, surfacesOf(playable)), [], (x, z) => !inEstate(x, z));
    if (!foot.length) return (walk = graph);
    return (walk = buildRoadGraph([...open, ...foot], (id) => (id === LINK_ROAD_ID || id === ESTATE_STREET_ID ? 7 : widths.get(id) ?? 7)));
  };
  return {
    graph,
    walkGraph,
    route: (ax, az, bx, bz, mode, heading, areas) => {
      const snap = { a: snapBehindWalls(ax, az, areas?.a !== undefined ? areas.a : areaHint?.()), b: snapBehindWalls(bx, bz, areas?.b) };
      // a place on a street not built yet (road-only sections keep the main roads): the route runs to the nearest built road
      // and the last stretch is on foot across the ground (owner, 22 Dec 2026: every place one can go to has a route)
      const on = (g: RoadGraph, s: typeof snap) => routeBetween(g, ax, az, bx, bz, mode, 70, heading, s) ?? routeBetween(g, ax, az, bx, bz, mode, FAR_SNAP_M, heading, s);
      if (mode !== 'walk') return on(graph, snap);
      const wg = walkGraph(), viaFoot = on(wg, snap);
      if (wg === graph) return viaFoot;
      // (only a walk that starts or ends on a footpath can have a cheaper way from the streets)
      const footEnd = (i?: number) => i !== undefined && FOOT_HIGHWAY.test(wg.edges[i].highway);
      if (viaFoot && !footEnd(viaFoot.edgeAt[0]) && !footEnd(viaFoot.edgeAt[viaFoot.edgeAt.length - 1])) return viaFoot;
      // a footpath near the place may join the streets only far round: the walk then starts and ends on a street instead (and
      // crosses the ground), whichever costs less by the router's own rule (a metre off the network counts OFF metres)
      const streetEnds = (f?: (e: GraphEdge) => boolean) => (e: GraphEdge) => !FOOT_HIGHWAY.test(e.highway) && (!f || f(e));
      const viaStreets = on(wg, { a: streetEnds(snap.a), b: streetEnds(snap.b) });
      const cost = (r: Route) => r.length + OFF * (r.startOffset + r.endOffset);
      return !viaFoot || (viaStreets && cost(viaStreets) < cost(viaFoot)) ? viaStreets : viaFoot;
    },
    lanePath: (r) => lanePath(r.points, laneOffsets(graph, r.edgeAt)),
  };
}
