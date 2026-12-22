import { PLAYABLE, crossSectionGround, leftRoadEdge, SECTION } from './layout.ts';
import { ESTATE_GATE_S, ESTATE_LINK_U, HALF_WIDTH, PROFILE } from '../link/abujaLink.ts';
import { ESTATE_ADDITIONS } from '../buildings/estateAdditions.ts';

/**
 * Abuja Estate's internal road network (Phase 1, Stage B; layout approved 16 Dec 2026,
 * docs/abuja/estate-roads-stage-a.md §4). Pure data and geometry in the street frame (s along the
 * main street, u across it, +u = right of travel toward the shops): no three.js, no React.
 *
 * Nothing existing moves. The roads run through existing gaps and outside the original strip:
 *   R1   roundabout at the far end of the main street (replaces the end wall at s 296.6)
 *   Back Lane      behind the homes' side (u −38), from R1 down to J1 on the Estate Link
 *   Service Road   behind the shops' side (u 56), from R1 down to a turning circle at s 70 (the street
 *                  frame is strongly compressed at large u around s 30 … 55, where the main street bends)
 *   Clinic Road    in the 14 m gap before the Estate Clinic (s 148), main street → J3
 *   J3   four-way: Clinic Road × Service Road × east stub
 *   N and E stubs  planned connections to future estates, each ending in a turning circle and a
 *                  closed boundary (no road runs into empty ground)
 *
 * Every surface is a signed distance field in (s, u): asphalt, footway, roundabout island, land.
 * Rendering (EstateRoadSurfaces), ground height (physics.ts), driving (estateDriving.ts), the road
 * network (abujaNetwork.ts) and the tests read the same functions, so they always agree.
 * Road names are working names (the owner has not chosen names yet, Stage A Q6).
 */

export type SU = [number, number]; // [s, u]

// ---------------------------------------------------------------------------------------------
// Extents and ownership
// ---------------------------------------------------------------------------------------------
/** The main street (RoadCorridor) ends here; the roundabout approach starts. Was the end wall (s 296.6). */
export const MAIN_STREET_END = 296;
/** Centre line of the estate roads that continue the main street / link (= the link's centreline). */
export const AXIS_U = ESTATE_LINK_U;
/** The estate grounds inside the perimeter wall (street frame). */
export const GROUNDS = { sMin: -103.25, sMax: 337.25, uMin: -46.25, uMax: 64.25 };
/** The rectangle the original main street renders and owns (RoadCorridor strips), outside J2. */
export const CORRIDOR = { s0: -40, s1: MAIN_STREET_END, u0: -31, u1: 31 };
/** Clinic Road's mouth: taken out of the main street's right side (kerb, pavement, apron). */
export const J2_CUT = { s0: 138, s1: 158, u0: SECTION.road[1], u1: 31 };
/** Estate Link corridor (outer faces of its boundary walls) in the estate's street frame. */
export const LINK_OUTER = { u0: AXIS_U - HALF_WIDTH, u1: AXIS_U + HALF_WIDTH };
/** The link's road edge on its left (the Back Lane joins here). */
export const LINK_ROAD_EDGE_L = AXIS_U - PROFILE.road;
/** J1: the Back Lane's junction on the Estate Link, taken out of the link's left side. */
export const J1_CUT = { s0: -103, s1: -89, u0: LINK_OUTER.u0, u1: LINK_ROAD_EDGE_L };
/** J1 as along-distances on the link's estate-side piece (which starts at the gate, s = ESTATE_GATE_S). */
export const J1_ALONG = { a0: J1_CUT.s0 - ESTATE_GATE_S, a1: J1_CUT.s1 - ESTATE_GATE_S };
/** Which side of the link's estate piece J1 opens (the link's lateral sign: −1 = the estate's left, u < AXIS_U). */
export const LINK_J1_SIDE = -1;
/** The two stubs' walled corridors, outside the perimeter. (19 Dec 2026: the east stub ends 23 m earlier, clear of Sani Abacha Way.) */
export const N_STUB_CORRIDOR = { s0: GROUNDS.sMax - 0.25, s1: 363.75, u0: -12.45, u1: 10.05 };
export const E_STUB_CORRIDOR = { s0: 136.5, s1: 159.5, u0: GROUNDS.uMax - 0.25, u1: 86.75 };

const inBox = (s: number, u: number, b: { s0: number; s1: number; u0: number; u1: number }) => s >= b.s0 && s <= b.s1 && u >= b.u0 && u <= b.u1;

/** Inside the estate (perimeter wall and the two stub corridors). */
export function inEstateGrounds(s: number, u: number): boolean {
  return (s >= GROUNDS.sMin && s <= GROUNDS.sMax && u >= GROUNDS.uMin && u <= GROUNDS.uMax) || inBox(s, u, N_STUB_CORRIDOR) || inBox(s, u, E_STUB_CORRIDOR);
}
/** Where the estate-road surfaces (not the main street, not the link) are drawn and give the ground height. */
export function estateRoadsOwn(s: number, u: number): boolean {
  if (!inEstateGrounds(s, u)) return false;
  if (inBox(s, u, CORRIDOR) && !inBox(s, u, J2_CUT)) return false;
  if (s < -36 && u >= LINK_OUTER.u0 && u <= LINK_OUTER.u1 && !inBox(s, u, J1_CUT)) return false;
  if (s < -36.6 && u > LINK_OUTER.u1) return false; // beside the link, outside the south-east wall
  return true;
}
/**
 * The walkable areas the estate roads add to the original playable rectangle (PLAYABLE, unchanged), as
 * street-frame rectangles. They join it only where roads join: across the main street's end (s 296),
 * at Clinic Road's mouth, and through J1 into the Estate Link's own area. Between u ±23 … ±31 beside
 * the original street (behind its buildings and compounds) nothing new becomes reachable.
 */
/** End (s) of the last uploaded home on the homes' side; the verge beyond it is open to the compound wall. */
const LAST_HOME = ESTATE_ADDITIONS.filter((d) => d.side === 'left').sort((a, b) => b.s1 - a.s1)[0];
const LAST_HOME_END = LAST_HOME.s1;
const LAST_HOME_BACK = Math.min(LAST_HOME.frontU, LAST_HOME.backU);
/** Back of the commercial blocks on the right (StreetContent: depth 14 from the shopfront line). */
const COMMERCIAL_BACK_U = SECTION.commercialFrontU + 14;
/** Back of the building on the right that the Clinic Road mouth ends beside (the Estate Clinic). */
const CLINIC_BACK_U = (() => {
  const d = ESTATE_ADDITIONS.find((x) => x.side === 'right' && x.s0 < J2_CUT.s1 && x.s1 > J2_CUT.s1);
  return d ? Math.max(d.frontU, d.backU) - 0.4 : SECTION.commercialFrontU; // the collider is inset 0.4 m
})();
/** Where the last building on the right ends (its collider is inset 0.4 m, estateAdditions.estateCollision). */
const LAST_RIGHT_END = Math.max(...ESTATE_ADDITIONS.filter((d) => d.side === 'right').map((d) => d.s1)) - 0.4;
export function walkableAreas(): { s0: number; s1: number; u0: number; u1: number }[] {
  const G = GROUNDS;
  return [
    { s0: G.sMin, s1: G.sMax, u0: G.uMin, u1: CORRIDOR.u0 }, // Back Lane side
    { s0: LAST_HOME_END, s1: MAIN_STREET_END, u0: CORRIDOR.u0, u1: PLAYABLE.uMin + 0.5 }, // the open verge past the last home, to its compound wall
    { s0: LAST_RIGHT_END, s1: MAIN_STREET_END, u0: PLAYABLE.uMax - 0.5, u1: CORRIDOR.u1 }, // and past the last building on the right
    { s0: -36.85, s1: G.sMax, u0: CORRIDOR.u1, u1: G.uMax }, // Service Road side
    { s0: MAIN_STREET_END - 1, s1: G.sMax, u0: G.uMin, u1: G.uMax }, // the roundabout end
    { s0: G.sMin, s1: CORRIDOR.s0, u0: G.uMin, u1: LINK_OUTER.u0 + 0.5 }, // south of the compounds, into the link at J1
    { s0: J2_CUT.s0, s1: J2_CUT.s1, u0: SECTION.sidewalkRight[0], u1: CORRIDOR.u1 + 0.5 }, // Clinic Road's mouth
    { s0: N_STUB_CORRIDOR.s0 - 0.5, s1: N_STUB_CORRIDOR.s1, u0: N_STUB_CORRIDOR.u0, u1: N_STUB_CORRIDOR.u1 },
    { s0: E_STUB_CORRIDOR.s0, s1: E_STUB_CORRIDOR.s1, u0: E_STUB_CORRIDOR.u0 - 0.5, u1: E_STUB_CORRIDOR.u1 },
  ];
}
/** Inside the estate roads' own grounds, away from the junction mouths on the main street and the link (routing). */
export function inEstateRoadsInterior(s: number, u: number): boolean {
  return estateRoadsOwn(s, u) && !inBox(s, u, J2_CUT) && !inBox(s, u, J1_CUT);
}
/** Grid lines the surface mesh must contain so every ownership edge is exact. */
export const OWNERSHIP_S = [GROUNDS.sMin, J1_CUT.s0, J1_CUT.s1, CORRIDOR.s0, -36.6, -36, J2_CUT.s0, J2_CUT.s1, E_STUB_CORRIDOR.s0, E_STUB_CORRIDOR.s1, CORRIDOR.s1, GROUNDS.sMax, N_STUB_CORRIDOR.s0, N_STUB_CORRIDOR.s1];
export const OWNERSHIP_U = [GROUNDS.uMin, CORRIDOR.u0, LINK_OUTER.u0, N_STUB_CORRIDOR.u0, LINK_ROAD_EDGE_L, J2_CUT.u0, N_STUB_CORRIDOR.u1, LINK_OUTER.u1, CORRIDOR.u1, E_STUB_CORRIDOR.u0, GROUNDS.uMax, E_STUB_CORRIDOR.u1];

// ---------------------------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------------------------
type Piece = { kind: 'seg'; a: SU; b: SU } | { kind: 'arc'; c: SU; r: number; a0: number; da: number };
/** Axis-aligned bounds in (s, u): [sMin, sMax, uMin, uMax]. */
type Bounds = [number, number, number, number];
const pieceBounds = (p: Piece): Bounds =>
  p.kind === 'seg'
    ? [Math.min(p.a[0], p.b[0]), Math.max(p.a[0], p.b[0]), Math.min(p.a[1], p.b[1]), Math.max(p.a[1], p.b[1])]
    : [p.c[0] - p.r, p.c[0] + p.r, p.c[1] - p.r, p.c[1] + p.r];
/** Distance from a point to bounds (0 inside): a lower bound of the distance to anything inside them. */
const boundsDistance = (b: Bounds, s: number, u: number) => Math.hypot(Math.max(b[0] - s, s - b[1], 0), Math.max(b[2] - u, u - b[3], 0));

/** Polyline with filleted corners (radius per interior vertex; 0 keeps the vertex, e.g. a junction). */
function filletPath(points: SU[], radii: number[]): Piece[] {
  const out: Piece[] = [];
  let from = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], r = radii[i - 1] ?? 0;
    const d1 = norm(sub(p, points[i - 1])), d2 = norm(sub(points[i + 1], p));
    const cross = d1[0] * d2[1] - d1[1] * d2[0];
    const theta = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    if (r <= 0 || theta < 1e-3) { out.push({ kind: 'seg', a: from, b: p }); from = p; continue; }
    const t = r * Math.tan(theta / 2);
    const t1: SU = [p[0] - d1[0] * t, p[1] - d1[1] * t], t2: SU = [p[0] + d2[0] * t, p[1] + d2[1] * t];
    const n: SU = cross > 0 ? [-d1[1], d1[0]] : [d1[1], -d1[0]];
    const c: SU = [t1[0] + n[0] * r, t1[1] + n[1] * r];
    out.push({ kind: 'seg', a: from, b: t1 });
    out.push({ kind: 'arc', c, r, a0: Math.atan2(t1[1] - c[1], t1[0] - c[0]), da: cross > 0 ? theta : -theta });
    from = t2;
  }
  out.push({ kind: 'seg', a: from, b: points[points.length - 1] });
  return out;
}
const sub = (a: SU, b: SU): SU => [a[0] - b[0], a[1] - b[1]];
const norm = (v: SU): SU => { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; };
const TAU = Math.PI * 2;

function pieceDistance(p: Piece, s: number, u: number): number {
  if (p.kind === 'seg') {
    const [as, au] = p.a, ds = p.b[0] - as, du = p.b[1] - au, L2 = ds * ds + du * du;
    const t = L2 ? Math.max(0, Math.min(1, ((s - as) * ds + (u - au) * du) / L2)) : 0;
    return Math.hypot(s - (as + ds * t), u - (au + du * t));
  }
  const vs = s - p.c[0], vu = u - p.c[1], phi = Math.atan2(vu, vs);
  const rel = p.da > 0 ? (((phi - p.a0) % TAU) + TAU) % TAU : (((p.a0 - phi) % TAU) + TAU) % TAU;
  if (rel <= Math.abs(p.da)) return Math.abs(Math.hypot(vs, vu) - p.r);
  const e0: SU = [p.c[0] + p.r * Math.cos(p.a0), p.c[1] + p.r * Math.sin(p.a0)];
  const e1: SU = [p.c[0] + p.r * Math.cos(p.a0 + p.da), p.c[1] + p.r * Math.sin(p.a0 + p.da)];
  return Math.min(Math.hypot(s - e0[0], u - e0[1]), Math.hypot(s - e1[0], u - e1[1]));
}

/** Sampled centreline (corners as arcs every ~2 m; junction vertices kept exactly). */
function sampleCentreline(pieces: Piece[]): SU[] {
  const pts: SU[] = [];
  const push = (q: SU) => { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-6) pts.push(q); };
  for (const p of pieces) {
    if (p.kind === 'seg') { push(p.a); push(p.b); continue; }
    const n = Math.max(2, Math.ceil((Math.abs(p.da) * p.r) / 2));
    for (let i = 0; i <= n; i++) { const a = p.a0 + (p.da * i) / n; push([p.c[0] + p.r * Math.cos(a), p.c[1] + p.r * Math.sin(a)]); }
  }
  return pts;
}

/** The roundabout: centre on the main street's axis, 28 m across its kerbs, one 7 m circulating lane. */
export const R1 = { s: 311, u: AXIS_U, ring: 10.5, half: 3.5, island: 7, footway: 2 };
/** Where the four arms meet the ring's centre line (the network's junction nodes). */
export const R1_NODES = {
  south: [R1.s - R1.ring, R1.u] as SU, // main street
  right: [R1.s, R1.u + R1.ring] as SU, // Service Road (shops' side)
  north: [R1.s + R1.ring, R1.u] as SU, // north stub
  left: [R1.s, R1.u - R1.ring] as SU, // Back Lane (homes' side)
};
/** J1 on the link (link centreline), J2 on the main street (a vertex of its network line: s = −36 + 4k), J3. */
export const J1: SU = [-96, AXIS_U];
export const J2: SU = [148, AXIS_U];
export const J3: SU = [148, 56];

export interface EstateRoad {
  id: string;
  /** Stable network id (negative: not an OSM way). −1 link and −2 main street are in abujaNetwork.ts. */
  networkId: number;
  name: string;
  /** Half the carriageway, and the footway on each side (metres). */
  half: number;
  footway: number;
  pieces: Piece[];
  /** Bounds of each piece, and of the whole centreline (distance culling). */
  pieceBounds: Bounds[];
  bounds: Bounds;
  centreline: SU[];
  /** Turning circle at the end (road radius). */
  bulb?: { s: number; u: number; r: number };
  oneway?: boolean;
  /** Speed limit for signs (Stage C), km/h. */
  limit: number;
}
function road(id: string, networkId: number, name: string, half: number, footway: number, points: SU[], radii: number[], extra: Partial<EstateRoad> = {}): EstateRoad {
  const pieces = filletPath(points, radii);
  const pb = pieces.map(pieceBounds);
  const bounds: Bounds = [Math.min(...pb.map((b) => b[0])), Math.max(...pb.map((b) => b[1])), Math.min(...pb.map((b) => b[2])), Math.max(...pb.map((b) => b[3]))];
  return { id, networkId, name, half, footway, pieces, pieceBounds: pb, bounds, centreline: sampleCentreline(pieces), limit: 30, ...extra };
}
const CORNER = 10;
/** The Service Road's south end (s). South of about s 60 the frame is compressed up to 2.6 × at u 53 (layout.ts bend). */
const SERVICE_END = 72;
export const ESTATE_ROADS: EstateRoad[] = [
  road('back-lane', -4, 'Back Lane', 3, 1.5, [R1_NODES.left, [R1.s, -38], [J1[0], -38], J1], [CORNER, CORNER], { limit: 20 }),
  road('service-road', -6, 'Service Road', 3.5, 2, [R1_NODES.right, [R1.s, J3[1]], J3, [SERVICE_END, J3[1]]], [CORNER, 0], { bulb: { s: SERVICE_END - 2, u: 53, r: 8 } }),
  road('clinic-road', -5, 'Clinic Road', 3.5, 2, [J2, J3], []),
  road('east-stub', -7, 'East Gate Road', 3.5, 2, [J3, [J3[0], 75]], [], { bulb: { s: J3[0], u: 75, r: 8 } }),
  road('north-stub', -8, 'North Gate Road', 3.5, 2, [R1_NODES.north, [350, AXIS_U]], [], { bulb: { s: 350, u: AXIS_U, r: 8 } }),
];
export const RING_NETWORK_ID = -3;
export const RING_NAME = 'Estate Roundabout';
export const estateRoadById = (id: string) => ESTATE_ROADS.find((r) => r.id === id) ?? null;

/**
 * The ring's centre line as a closed one-way loop, starting and ending at the south node. Traffic keeps
 * right (Nigeria), so it circulates anticlockwise on the map; the street frame (s, u) is mirrored
 * relative to the map, so in (s, u) the angle from +s toward +u decreases: south → right → north → left.
 */
export function ringCentreline(step = 2): SU[] {
  const n = Math.ceil((TAU * R1.ring) / step / 4) * 4; // a multiple of 4: the arm nodes are exact samples
  const pts: SU[] = [];
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    // exact nodes at the quarters
    if (k === 0) pts.push(R1_NODES.south);
    else if (k === n / 4) pts.push(R1_NODES.right);
    else if (k === n / 2) pts.push(R1_NODES.north);
    else if (k === (3 * n) / 4) pts.push(R1_NODES.left);
    else { const a = Math.PI - (TAU * k) / n; pts.push([R1.s + R1.ring * Math.cos(a), R1.u + R1.ring * Math.sin(a)]); }
  }
  return pts;
}

// ---------------------------------------------------------------------------------------------
// Surfaces (signed distance: negative inside)
// ---------------------------------------------------------------------------------------------
export const FILLET = 4;
export const HEIGHT = { asphalt: 0, footway: 0.18, island: 0.3, land: 0.12 };
export type Surface = 'asphalt' | 'island' | 'footway' | 'land';

function box(s: number, u: number, s0: number, s1: number, u0: number, u1: number): number {
  const ds = Math.max(s0 - s, s - s1), du = Math.max(u0 - u, u - u1);
  return Math.hypot(Math.max(ds, 0), Math.max(du, 0)) + Math.min(Math.max(ds, du), 0);
}
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
/** Distance to a road's centreline; pieces whose bounds are already farther than the best are skipped (exact). */
const roadDistance = (r: EstateRoad, s: number, u: number) => {
  let d = Infinity;
  for (let i = 0; i < r.pieces.length; i++) if (boundsDistance(r.pieceBounds[i], s, u) < d) d = Math.min(d, pieceDistance(r.pieces[i], s, u));
  return d;
};
/**
 * A road whose bounds are this far beyond its edge cannot change a field value below FAR − k (the
 * smooth minimum leaves values more than k apart untouched), so it is skipped. Only the sign and
 * values within a few metres of an edge are ever used, so the fields stay exact where it matters.
 */
const FAR = 10;
const skipRoad = (r: EstateRoad, s: number, u: number, edge: number, d: number, k: number) => {
  const lb = boundsDistance(r.bounds, s, u) - edge;
  return lb >= FAR || lb >= d + k;
};
const ringDistance = (s: number, u: number) => Math.hypot(s - R1.s, u - R1.u);
const MAIN_EDGE_END = leftRoadEdge(MAIN_STREET_END);
const J2_EDGE = leftRoadEdge(J2[0]);

/** Asphalt (the island cut out). The main street and the link take part only so the new roads flare into them. */
export function asphaltSdf(s: number, u: number): number {
  let d = box(s, u, MAIN_STREET_END - 6, MAIN_STREET_END + 6, MAIN_EDGE_END, SECTION.road[1]); // main street's last metres
  d = smin(d, box(s, u, J2[0] - 28, J2[0] + 28, J2_EDGE, SECTION.road[1]), FILLET); // main street at J2
  d = smin(d, box(s, u, J1[0] - 25, J1[0] + 25, LINK_ROAD_EDGE_L, AXIS_U + PROFILE.road), FILLET); // link carriageway at J1
  d = smin(d, Math.abs(ringDistance(s, u) - R1.ring) - R1.half, FILLET);
  for (const r of ESTATE_ROADS) {
    if (!skipRoad(r, s, u, r.half, d, FILLET)) d = smin(d, roadDistance(r, s, u) - r.half, FILLET);
    if (r.bulb) d = smin(d, Math.hypot(s - r.bulb.s, u - r.bulb.u) - r.bulb.r, FILLET);
  }
  return Math.max(d, -(ringDistance(s, u) - R1.island));
}
export function islandSdf(s: number, u: number): number {
  return ringDistance(s, u) - R1.island;
}
/** Footway band (includes the carriageway it runs beside; the asphalt wins where both are true). */
export function footwaySdf(s: number, u: number): number {
  const k = 3;
  let d = box(s, u, MAIN_STREET_END - 6, MAIN_STREET_END + 6, SECTION.sidewalkLeftOuter, MAIN_EDGE_END); // left pavement
  d = Math.min(d, box(s, u, MAIN_STREET_END - 6, MAIN_STREET_END + 6, SECTION.road[1], SECTION.sidewalkRight[1])); // right pavement
  d = smin(d, box(s, u, J2[0] - 28, J2[0] + 28, SECTION.road[1], SECTION.sidewalkRight[1]), k); // right pavement at J2
  d = smin(d, box(s, u, J1[0] - 25, J1[0] + 25, AXIS_U - PROFILE.road - PROFILE.kerb - PROFILE.sidewalk, LINK_ROAD_EDGE_L), k); // link's left pavement at J1
  d = smin(d, Math.abs(ringDistance(s, u) - R1.ring) - R1.half - R1.footway, k);
  for (const r of ESTATE_ROADS) {
    if (!skipRoad(r, s, u, r.half + r.footway, d, k)) d = smin(d, roadDistance(r, s, u) - r.half - r.footway, k);
    if (r.bulb) d = smin(d, Math.hypot(s - r.bulb.s, u - r.bulb.u) - r.bulb.r - r.footway, k);
  }
  return d;
}

/** Name of the estate road (carriageway or its footway) at a point, or null (HUD location line). */
export function estateRoadNameAt(s: number, u: number): string | null {
  if (!estateRoadsOwn(s, u)) return null;
  const ring = ringDistance(s, u);
  if (ring <= R1.island) return 'Roundabout island';
  if (Math.abs(ring - R1.ring) <= R1.half + R1.footway) return RING_NAME;
  let best: { d: number; name: string } | null = null;
  for (const r of ESTATE_ROADS) {
    let d = roadDistance(r, s, u) - r.half - r.footway;
    if (r.bulb) d = Math.min(d, Math.hypot(s - r.bulb.s, u - r.bulb.u) - r.bulb.r - r.footway);
    if (d <= 0.5 && (!best || d < best.d)) best = { d, name: r.name };
  }
  return best?.name ?? null;
}

/** The surface at a street-frame point (meaningful where estateRoadsOwn is true). */
export function surfaceAt(s: number, u: number): Surface {
  if (asphaltSdf(s, u) < 0) return 'asphalt';
  if (islandSdf(s, u) < 0) return 'island';
  if (footwaySdf(s, u) < 0) return 'footway';
  return 'land';
}
export const surfaceHeight = (k: Surface) => HEIGHT[k];
/** Ground height of the estate-road surfaces; null where the main street or the link own the ground. */
export function estateRoadGround(s: number, u: number): number | null {
  // cheap reject: far from every new surface and not in the estate's open land
  if (!estateRoadsOwn(s, u)) return null;
  return HEIGHT[surfaceAt(s, u)];
}
/**
 * Ground of whatever owns the land next to the estate roads: the Estate Link (behind the main street,
 * inside its walls) or the main street's cross-section. Used for the kerb faces along the seams.
 */
export function neighbourGround(s: number, u: number): number {
  if (s < CORRIDOR.s0 && u >= LINK_OUTER.u0 && u <= LINK_OUTER.u1) {
    const a = Math.abs(u - AXIS_U), p = PROFILE;
    return a <= p.road ? p.heights.road : a <= p.road + p.kerb + p.sidewalk ? p.heights.sidewalk : p.heights.verge;
  }
  return crossSectionGround(s, u);
}
/** Lines where the estate roads' ground meets the main street's or the link's (kerb faces are raised along them). */
export const OWNER_SEAMS: [SU, SU][] = [
  [[MAIN_STREET_END, CORRIDOR.u0], [MAIN_STREET_END, CORRIDOR.u1]],
  [[CORRIDOR.s0, CORRIDOR.u0], [MAIN_STREET_END, CORRIDOR.u0]],
  [[CORRIDOR.s0, CORRIDOR.u1], [MAIN_STREET_END, CORRIDOR.u1]],
  [[CORRIDOR.s0, CORRIDOR.u0], [CORRIDOR.s0, LINK_OUTER.u0]],
  [[J2_CUT.s0, J2_CUT.u0], [J2_CUT.s0, J2_CUT.u1]],
  [[J2_CUT.s1, J2_CUT.u0], [J2_CUT.s1, J2_CUT.u1]],
  [[J2_CUT.s0, J2_CUT.u0], [J2_CUT.s1, J2_CUT.u0]],
  [[GROUNDS.sMin, LINK_OUTER.u0], [CORRIDOR.s0, LINK_OUTER.u0]],
  [[J1_CUT.s0, LINK_OUTER.u0], [J1_CUT.s0, LINK_ROAD_EDGE_L]],
  [[J1_CUT.s1, LINK_OUTER.u0], [J1_CUT.s1, LINK_ROAD_EDGE_L]],
  [[J1_CUT.s0, LINK_ROAD_EDGE_L], [J1_CUT.s1, LINK_ROAD_EDGE_L]],
];
/** Drivable asphalt of the new roads (island excluded), `margin` metres in from the edge. */
export function onEstateRoadAsphalt(s: number, u: number, margin = 0.2): boolean {
  if (!inEstateGrounds(s, u)) return false;
  if (s < MAIN_STREET_END - 8 && Math.abs(s - J2[0]) > 30 && Math.abs(s - J1[0]) > 30 && u > -30 && u < 30) return false; // main street / link: their own tests
  return asphaltSdf(s, u) < -margin;
}

// ---------------------------------------------------------------------------------------------
// Walls, boundaries, lights, trees (rendered and collided by StreetContent)
// ---------------------------------------------------------------------------------------------
export interface WallBox { s0: number; s1: number; u0: number; u1: number; h: number; label: string; style: 'perimeter' | 'compound' | 'gate' }
const W = 0.25, H = 2.4;
const wallS = (s0: number, s1: number, u: number, label = 'Estate wall', style: WallBox['style'] = 'perimeter'): WallBox => ({ s0, s1, u0: u, u1: u + W, h: H, label, style });
const wallU = (u0: number, u1: number, s: number, label = 'Estate wall', style: WallBox['style'] = 'perimeter'): WallBox => ({ s0: s, s1: s + W, u0, u1, h: H, label, style });
const N = N_STUB_CORRIDOR, E = E_STUB_CORRIDOR, G = GROUNDS;
/** Pieces (s ranges) of the compound wall behind the shops' side. */
function rightCompoundWall(): [number, number][] {
  const cuts = [[J2_CUT.s0, J2_CUT.s1] as [number, number], ...ESTATE_ADDITIONS.filter((d) => d.side === 'right' && Math.max(d.frontU, d.backU) > CORRIDOR.u1).map((d) => [d.s0 + 0.4, d.s1 - 0.4] as [number, number])].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let from = -36.85;
  for (const [c0, c1] of cuts) { if (c0 > from) out.push([from, c0]); from = Math.max(from, c1); }
  out.push([from, MAIN_STREET_END]);
  return out;
}
export const ESTATE_WALLS: WallBox[] = [
  // perimeter
  wallS(G.sMin, G.sMax, G.uMin), // homes' side (left)
  wallU(G.uMin, N.u0 + W, G.sMax - W), wallU(N.u1 - W, G.uMax, G.sMax - W), // far end, open to the north stub
  wallS(-36.85, E.s0 + W, G.uMax - W), wallS(E.s1 - W, G.sMax, G.uMax - W), // shops' side (right), open to the east stub
  wallU(LINK_OUTER.u1 - W, G.uMax, -36.85), // beside the link's start, right side
  wallU(G.uMin, LINK_OUTER.u0 + W, G.sMin), // south of J1, left side
  // compound backs: the homes' gardens and the original compounds stay closed from the Back Lane
  wallS(-40.75, MAIN_STREET_END, CORRIDOR.u0 - W, 'Compound wall', 'compound'),
  // the shops' side: behind the arcade (u 31), open at Clinic Road's mouth; the two deep buildings (General
  // Hospital, Capital Offices) reach past it and close their own stretch
  ...rightCompoundWall().map(([s0, s1]) => wallS(s0, s1, CORRIDOR.u1, 'Compound wall', 'compound')),
  // closes the strip behind the last home (between its back and the compound wall) from the open verge beyond it
  wallU(CORRIDOR.u0 - W, LAST_HOME_BACK + 0.3, LAST_HOME_END - W, 'Compound wall', 'compound'),
  // and the alley behind the commercial block beside Clinic Road (StreetContent: s 132, depth 14) from the road's mouth
  wallU(COMMERCIAL_BACK_U - 0.3, CORRIDOR.u1 + W, J2_CUT.s0 - W, 'Compound wall', 'compound'),
  // and the alley behind the Estate Clinic, whose first metres stand beside the road's mouth
  wallU(CLINIC_BACK_U - 0.3, CORRIDOR.u1 + W, J2_CUT.s1, 'Compound wall', 'compound'),
  wallU(CORRIDOR.u0 - W, LINK_OUTER.u0 + W, -40.75, 'Compound wall', 'compound'),
  // stub corridors: side walls and the closed end (a gate in a wall: the planned connection)
  wallS(N.s0, N.s1, N.u0), wallS(N.s0, N.s1, N.u1 - W), wallU(N.u0, N.u1, N.s1 - W, 'Closed road (future estate)', 'gate'),
  wallU(E.u0, E.u1, E.s0), wallU(E.u0, E.u1, E.s1 - W), wallS(E.s0, E.s1, E.u1 - W, 'Closed road (future estate)', 'gate'),
];
/** Gate openings drawn as steel gates in the closing walls (centred on each stub's axis). */
export const STUB_GATES = [
  { s: N.s1 - W / 2, u: AXIS_U, alongU: true, width: 8 },
  { s: J3[0], u: E.u1 - W / 2, alongU: false, width: 8 },
];

export interface LightSite { s: number; u: number; yaw: number }
export interface TreeSite2 { s: number; u: number; height: number; model: 'palm' | 'urban' | 'conifer' | 'pine' }
function lights(): LightSite[] {
  const out: LightSite[] = [];
  // arm direction (ds, du) in the street frame → extra yaw atan2(ds, du) (see props.ts buildSolarLight)
  for (let s = -80; s <= 290; s += 30) out.push({ s, u: -33.9, yaw: Math.atan2(0, -1) }); // Back Lane, arm over the lane (−u)
  for (let s = 90; s <= 290; s += 30) if (Math.abs(s - J3[0]) > 10) out.push({ s, u: 51, yaw: Math.atan2(0, 1) }); // Service Road, arm toward +u (none at J3)
  for (const deg of [45, 135, 225, 315]) {
    const a = (deg * Math.PI) / 180, r = R1.ring + R1.half + R1.footway * 0.6;
    out.push({ s: R1.s + r * Math.cos(a), u: R1.u + r * Math.sin(a), yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }); // arm toward the centre
  }
  out.push({ s: 343, u: AXIS_U - 6.2, yaw: Math.atan2(0, 1) }); // north stub
  out.push({ s: J3[0] - 5.7, u: 66, yaw: Math.atan2(1, 0) }); // east stub
  out.push({ s: SERVICE_END - 12.5, u: 53, yaw: Math.atan2(1, 0) }); // Service Road turning circle
  return out;
}
export const ESTATE_ROAD_LIGHTS = lights();
function trees(): TreeSite2[] {
  const out: TreeSite2[] = [];
  const models: TreeSite2['model'][] = ['urban', 'conifer', 'urban', 'pine'];
  let i = 0;
  for (let s = -92; s <= 286; s += 18) out.push({ s, u: -44.3, height: 8 + ((i * 37) % 10) / 4, model: models[i++ % 4] }); // Back Lane's outer verge
  for (let s = 77; s <= 309; s += 18) if (Math.abs(s - J3[0]) > 10) out.push({ s, u: 62.8, height: 7.5 + ((i * 53) % 10) / 4, model: models[i++ % 4] }); // Service Road's outer verge
  out.push({ s: R1.s, u: R1.u, height: 7.5, model: 'palm' }, { s: R1.s + 2.4, u: R1.u - 2.2, height: 5.2, model: 'palm' }, { s: R1.s - 2.6, u: R1.u + 1.8, height: 4.4, model: 'palm' }); // island
  return out;
}
export const ESTATE_ROAD_TREES = trees();

// ---------------------------------------------------------------------------------------------
// Markings
// ---------------------------------------------------------------------------------------------
export interface Mark { s: number; u: number; yaw: number; length: number; width: number }
/** Centre dashes on the two-way roads (kept clear of junctions and turning circles), and give-way lines at the ring. */
export function estateRoadMarkings(): Mark[] {
  const out: Mark[] = [];
  const clear: SU[] = [R1_NODES.south, R1_NODES.right, R1_NODES.north, R1_NODES.left, J1, J2, J3, ...ESTATE_ROADS.filter((r) => r.bulb).map((r) => [r.bulb!.s, r.bulb!.u] as SU)];
  const far = (q: SU, d: number) => clear.every((c) => Math.hypot(c[0] - q[0], c[1] - q[1]) > d) && Math.hypot(q[0] - R1.s, q[1] - R1.u) > R1.ring + R1.half + 6;
  for (const r of ESTATE_ROADS) {
    const pts = r.centreline;
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const ds = (b[0] - a[0]) / L, du = (b[1] - a[1]) / L;
      for (let t = carry; t < L; t += 9) {
        const q: SU = [a[0] + ds * (t + 1.5), a[1] + du * (t + 1.5)];
        if (t + 3 <= L && far(q, 12)) out.push({ s: q[0], u: q[1], yaw: Math.atan2(-du, ds), length: 3, width: 0.13 });
        carry = t + 9 - L;
      }
    }
  }
  // give-way lines (short transverse dashes) across each arm where it meets the ring
  const arms: SU[] = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // directions from the centre: south, right, north, left
  for (const [ds, du] of arms) {
    const r = R1.ring + R1.half + 0.35;
    const cs = R1.s + ds * r, cu = R1.u + du * r;
    for (let w = -3.2; w <= 3.21; w += 0.8) out.push({ s: cs + -du * w, u: cu + ds * w, yaw: Math.atan2(-du, ds), length: 0.3, width: 0.5 });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Network (street frame; abujaNetwork.ts converts to the Abuja frame)
// ---------------------------------------------------------------------------------------------
export interface EstateNetworkRoad { networkId: number; name: string; oneway: boolean; lanes: number; width: number; points: SU[] }
export function estateNetworkRoads(): EstateNetworkRoad[] {
  return [
    { networkId: RING_NETWORK_ID, name: RING_NAME, oneway: true, lanes: 1, width: R1.half * 2, points: ringCentreline() },
    ...ESTATE_ROADS.map((r) => ({ networkId: r.networkId, name: r.name, oneway: !!r.oneway, lanes: 2, width: r.half * 2, points: r.centreline })),
  ];
}
