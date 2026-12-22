/**
 * Point-to-point routes on a road graph (pure; tests/geo/routing.test.ts). A route starts and ends
 * at the projections of two points onto their nearest roads, follows the graph between them (one-way
 * edges only forward when driving), and is returned as one polyline with its length.
 *
 * Walking routes use the same street network (pedestrians follow the streets and their sidewalks)
 * but may use one-way streets in both directions. Lane offsets for driving are applied by the
 * auto-drive controller, not here.
 */
import { shortestTree, type GraphEdge, type RoadGraph, type XZ } from './roadGraph.ts';

export type RouteMode = 'drive' | 'walk';
export interface Route {
  mode: RouteMode;
  points: XZ[];
  length: number;
  /** Graph edge of each point's segment (point i → i + 1), for lane offsets and street names. */
  edgeAt: number[];
  /** Street names along the route, in order (consecutive duplicates removed). */
  streets: (string | null)[];
  /** Distance from the requested start / end to the road where the route begins / ends. */
  startOffset: number;
  endOffset: number;
}

interface Proj { edge: GraphEdge; s: number; d: number; p: XZ }
/** Off-network distance (start/end to the road) costs more than road distance: routes reach the nearest point on the street. */
export const OFF = 3;
/** Extra cost (m) of ending a drive in a dead-end lane too narrow to turn in, rather than one that leads on. */
const DEAD_END_COST = 150;
/**
 * "Close": a drive ends on a road at most this much further from the destination than the nearest road. Beyond it
 * a road that leads on is not an alternative to the lane at the door (Wuse II Stage B: once the Estate Link joined
 * Ahmadu Bello Way, a secondary road 65 m from a door 3 m off its own lane began to win on DEAD_END_COST alone).
 */
const END_CLOSE = 40;
/**
 * A destination on a road (within this of it, e.g. a route's own end, which Auto Drive plans to): the drive ends on that
 * road, never on another one up to END_CLOSE away (22 Dec 2026: facing away from Iya Bisi's Kitchen, Auto Drive ended on
 * Back Lane, 37 m off behind the estate's wall, rather than turning round to the main street).
 */
const ON_ROAD = 1;

function project(e: GraphEdge, x: number, z: number): Proj {
  let best: Proj = { edge: e, s: 0, d: Infinity, p: e.points[0] };
  let acc = 0;
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1], b = e.points[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const u = Math.max(0, Math.min(L, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
    const p: XZ = [a[0] + (dx / L) * u, a[1] + (dz / L) * u];
    const d = Math.hypot(x - p[0], z - p[1]);
    if (d < best.d) best = { edge: e, s: acc + u, d, p };
    acc += L;
  }
  return best;
}

/** The candidate edges nearest a point (a few, so a one-way street does not trap a route). */
function nearestEdges(g: RoadGraph, x: number, z: number, maxDist: number, k = 3, only?: (e: GraphEdge) => boolean): Proj[] {
  return (only ? g.edges.filter(only) : g.edges).map((e) => project(e, x, z)).filter((p) => p.d <= maxDist).sort((a, b) => a.d - b.d).slice(0, k);
}

/** Points of an edge between stations s0 and s1 (in travel order; s1 < s0 runs backwards). */
function slice(e: GraphEdge, s0: number, s1: number): XZ[] {
  const fwd = s1 >= s0, lo = Math.min(s0, s1), hi = Math.max(s0, s1);
  const out: XZ[] = [];
  let acc = 0;
  const at = (i: number, t: number): XZ => { const a = e.points[i - 1], b = e.points[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const a0 = acc, a1 = acc + L;
    if (a1 >= lo && a0 <= hi && L > 0) {
      const t0 = Math.max(0, (lo - a0) / L), t1 = Math.min(1, (hi - a0) / L);
      if (!out.length) out.push(at(i, t0));
      out.push(at(i, t1));
    }
    acc = a1;
  }
  if (!out.length) out.push(e.points[0]);
  return fwd ? out : out.reverse();
}
/** Whole edge from node `from` (travel order). */
const edgeFrom = (e: GraphEdge, node: number): XZ[] => (e.from === node ? e.points.slice() : e.points.slice().reverse());

function lengthOf(pts: XZ[]) { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; }
/** Drop repeated points, keeping the edge tags aligned (a point keeps the tag of the segment it starts). */
function dedupe(pts: XZ[], tags: number[]) {
  const p: XZ[] = [], t: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (p.length && Math.hypot(pts[i][0] - p[p.length - 1][0], pts[i][1] - p[p.length - 1][1]) <= 0.05) { t[t.length - 1] = tags[i]; continue; }
    p.push(pts[i]); t.push(tags[i]);
  }
  return { p, t };
}

/** Direction of travel along an edge at station s for a vehicle heading `yaw`: +1 toward `to`, −1 toward `from`, 0 more than 60° off. */
function travelSign(e: GraphEdge, s: number, yaw: number): -1 | 0 | 1 {
  let acc = 0;
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + L >= s || i === e.points.length - 1) {
      const c = ((b[0] - a[0]) * Math.sin(yaw) + (b[1] - a[1]) * Math.cos(yaw)) / (L || 1);
      return c >= 0.5 ? 1 : c <= -0.5 ? -1 : 0; // 0: the street crosses the heading (not the one it is on)
    }
    acc += L;
  }
  return 0;
}

/**
 * Route from (ax, az) to (bx, bz), both within `maxSnap` metres of a road. Returns null when either
 * end is too far from the network or the two are not connected (in that mode).
 *
 * `heading` (driving only): the vehicle's yaw at the start. The route then leaves the way it faces and
 * never turns back along its first street (no U-turn): a car facing away from its destination turns
 * round legally, at a junction or round a block.
 */
/**
 * `snap` (optional): which edges the start (`a`) and the end (`b`) may snap to, e.g. only the roads on the far side of a
 * wall from a nearer street (Abuja Estate's own roads). Without it, the nearest edges of any road.
 */
export function routeBetween(g: RoadGraph, ax: number, az: number, bx: number, bz: number, mode: RouteMode = 'drive', maxSnap = 60, heading?: number, snap?: { a?: (e: GraphEdge) => boolean; b?: (e: GraphEdge) => boolean }): Route | null {
  const A0 = nearestEdges(g, ax, az, maxSnap, 3, snap?.a), B0 = nearestEdges(g, bx, bz, maxSnap, mode === 'drive' ? 6 : 3, snap?.b);
  const B = mode === 'drive' && B0.length ? B0.filter((b) => b.d <= B0[0].d + (B0[0].d < ON_ROAD ? ON_ROAD : END_CLOSE)) : B0;
  // a vehicle starts on the road it is on (the nearest, or one as near at a junction), not one further off
  const A = heading !== undefined && mode === 'drive' ? A0.filter((a) => a.d <= A0[0].d + 3) : A0;
  if (!A.length || !B.length) return null;
  // walking may use one-way streets both ways; driving prefers through streets to narrow service lanes
  const graph: RoadGraph = mode === 'walk'
    ? { nodes: g.nodes, edges: g.edges.map((e) => (e.oneway ? { ...e, oneway: false } : e)) }
    : { nodes: g.nodes, edges: g.edges.map((e) => (e.highway === 'service' || e.widthM < 5 ? { ...e, length: e.length * 3 } : e)) };
  const oneway = (e: GraphEdge) => mode === 'drive' && e.oneway;
  const facing = mode === 'drive' && heading !== undefined;
  // a drive does not end in a narrow dead-end lane when a lane that leads on is close: a car (or a taxi)
  // driven in there could not turn round to leave
  const deadEnd = (e: GraphEdge) => g.nodes[e.from].edges.length === 1 || g.nodes[e.to].edges.length === 1;
  // (narrower than a multi-point turn needs: turnManeuver.ts turns round on 7 m)
  const endCost = (e: GraphEdge) => (mode === 'drive' && e.widthM < 7 && deadEnd(e) ? DEAD_END_COST : 0);
  let best: { pts: XZ[]; tags: number[]; len: number; edges: GraphEdge[]; a: Proj; b: Proj } | null = null;
  // one shortest-path tree per exit node (and graph variant), shared by every candidate end
  const trees = new Map<string, ReturnType<typeof shortestTree>>();
  const treeFrom = (gr: RoadGraph, key: string, node: number) => { const k = `${key}:${node}`; let tr = trees.get(k); if (!tr) { tr = shortestTree(gr, node); trees.set(k, tr); } return tr; };
  for (const a of A) {
    // with a heading: only the way the vehicle faces along its street (and not against a one-way street)
    const dir = facing ? travelSign(a.edge, a.s, heading!) : 0;
    if (facing && (dir === 0 || (dir < 0 && oneway(a.edge)))) continue;
    // no U-turn back along the first street at its end node
    const g2 = facing ? { nodes: graph.nodes, edges: graph.edges.map((e) => (e.id === a.edge.id ? { ...e, length: Infinity } : e)) } : graph;
    for (const b of B) {
      // same edge, travelling along it
      if (a.edge.id === b.edge.id && (!oneway(a.edge) || b.s >= a.s) && (!facing || (b.s - a.s) * dir >= 0)) {
        const pts = slice(a.edge, a.s, b.s), len = Math.abs(b.s - a.s) + OFF * (a.d + b.d) + endCost(b.edge);
        if (!best || len < best.len) best = { pts, tags: pts.map(() => a.edge.id), len, edges: [a.edge], a, b };
      }
      // leave a's edge at one of its nodes, arrive on b's edge from one of its nodes
      const exits = facing
        ? [dir > 0 ? { node: a.edge.to, s: a.edge.length } : { node: a.edge.from, s: 0 }]
        : [{ node: a.edge.to, s: a.edge.length }, ...(oneway(a.edge) ? [] : [{ node: a.edge.from, s: 0 }])];
      const entries = [{ node: b.edge.from, s: 0 }, ...(oneway(b.edge) ? [] : [{ node: b.edge.to, s: b.edge.length }])];
      for (const ex of exits) {
        for (const en of entries) {
          // arriving back on the first street at the node just left would be a U-turn there
          if (facing && b.edge.id === a.edge.id && ex.node === en.node) continue;
          // starting on a node: the street the vehicle is on decides the way (no turn from a standstill)
          if (facing && Math.abs(ex.s - a.s) < 1) continue;
          const mid = ex.node === en.node ? { nodes: [ex.node], edges: [] as number[], length: 0 } : treeFrom(g2, facing ? `h${a.edge.id}` : 'g', ex.node).routeTo(en.node);
          if (!mid) continue;
          const len = Math.abs(ex.s - a.s) + mid.length + Math.abs(b.s - en.s) + OFF * (a.d + b.d) + endCost(b.edge);
          if (best && len >= best.len) continue;
          const pts: XZ[] = [], tags: number[] = [];
          const add = (ps: XZ[], id: number) => { for (const q of ps) { pts.push(q); tags.push(id); } };
          add(slice(a.edge, a.s, ex.s), a.edge.id);
          let at = ex.node;
          for (const eid of mid.edges) { const e = g.edges[eid]; add(edgeFrom(e, at), eid); at = e.from === at ? e.to : e.from; }
          add(slice(b.edge, en.s, b.s), b.edge.id);
          best = { pts, tags, len, edges: [a.edge, ...mid.edges.map((i) => g.edges[i]), b.edge], a, b };
        }
      }
    }
  }
  if (!best) return null;
  const { p: points, t: edgeAt } = dedupe(best.pts, best.tags);
  const streets: (string | null)[] = [];
  for (const e of best.edges) if (streets[streets.length - 1] !== e.name) streets.push(e.name);
  return { mode, points, edgeAt, length: lengthOf(points), streets, startOffset: best.a.d, endOffset: best.b.d };
}

/** Point and direction at distance s along a polyline. */
export function along(points: XZ[], s: number): { p: XZ; dir: XZ; i: number } {
  let t = Math.max(0, s);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (t <= L || i === points.length - 1) { const f = L ? Math.min(1, t / L) : 0; return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir: L ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0], i }; }
    t -= L;
  }
  return { p: points[points.length - 1], dir: [1, 0], i: points.length - 1 };
}

/** Station (distance along) of the polyline point closest to (x, z), searched from `from` onwards. */
export function stationOf(points: XZ[], x: number, z: number): { s: number; d: number } {
  let acc = 0, best = { s: 0, d: Infinity };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const u = Math.max(0, Math.min(L, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
    const d = Math.hypot(x - a[0] - (dx / L) * u, z - a[1] - (dz / L) * u);
    if (d < best.d) best = { s: acc + u, d };
    acc += L;
  }
  return best;
}
