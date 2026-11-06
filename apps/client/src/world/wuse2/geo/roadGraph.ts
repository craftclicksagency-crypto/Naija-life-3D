/**
 * Road graph from the OSM road centrelines (Wuse II benchmark; reusable for any district with the
 * same data shape). Pure functions, no three.js (tests/geo/road-graph.test.ts).
 *
 * Nodes are OSM vertices shared by two or more ways (junctions) and way ends; edges are the
 * centreline pieces between nodes, carrying the way's name, class, one-way flag and lane count
 * (VERIFIED from OSM where tagged; widths ESTIMATED, wuse2-roads.json). Used for road-aware
 * vehicle spawns (right-hand traffic, as in Nigeria), road and heading lookup (driving guidance)
 * and shortest routes (future NPC traffic and navigation). It is not a traffic simulation.
 */
export type XZ = [number, number];
export interface RoadIn { osmId: number; name: string | null; highway: string; lanes?: number | null; oneway?: boolean | string | null; points: XZ[] }
export interface GraphNode { id: number; x: number; z: number; edges: number[]; junction: boolean }
export interface GraphEdge { id: number; osmId: number; name: string | null; highway: string; oneway: boolean; lanes: number; widthM: number; from: number; to: number; points: XZ[]; length: number }
export interface RoadGraph { nodes: GraphNode[]; edges: GraphEdge[] }

const key = (p: XZ) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const lenOf = (p: XZ[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

export function buildRoadGraph(roads: RoadIn[], widthOf: (osmId: number) => number = () => 7): RoadGraph {
  const count = new Map<string, number>();
  for (const r of roads) for (const [i, p] of r.points.entries()) count.set(key(p), (count.get(key(p)) ?? 0) + (i === 0 || i === r.points.length - 1 ? 2 : 1));
  const nodes: GraphNode[] = [];
  const nodeAt = new Map<string, number>();
  const node = (p: XZ, junction: boolean) => {
    const k = key(p);
    let id = nodeAt.get(k);
    if (id == null) { id = nodes.length; nodes.push({ id, x: p[0], z: p[1], edges: [], junction }); nodeAt.set(k, id); }
    else if (junction) nodes[id].junction = true;
    return id;
  };
  const edges: GraphEdge[] = [];
  for (const r of roads) {
    const oneway = r.oneway === true || r.oneway === 'yes' || r.oneway === '1';
    const lanes = Math.max(1, Number(r.lanes) || (oneway ? 1 : 2));
    let start = 0;
    for (let i = 1; i < r.points.length; i++) {
      const isNode = i === r.points.length - 1 || (count.get(key(r.points[i])) ?? 0) >= 2;
      if (!isNode) continue;
      const pts = r.points.slice(start, i + 1);
      const from = node(pts[0], (count.get(key(pts[0])) ?? 0) >= 3), to = node(pts[pts.length - 1], (count.get(key(pts[pts.length - 1])) ?? 0) >= 3);
      const e: GraphEdge = { id: edges.length, osmId: r.osmId, name: r.name, highway: r.highway, oneway, lanes, widthM: widthOf(r.osmId), from, to, points: pts, length: lenOf(pts) };
      edges.push(e);
      nodes[from].edges.push(e.id);
      if (to !== from) nodes[to].edges.push(e.id);
      start = i;
    }
  }
  return { nodes, edges };
}

/** Point, unit direction and station along an edge at distance s from its start. */
export function edgePoint(e: GraphEdge, s: number): { p: XZ; dir: XZ } {
  let t = Math.max(0, Math.min(e.length, s));
  for (let i = 1; i < e.points.length; i++) {
    const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (t <= L || i === e.points.length - 1) { const f = L ? Math.min(1, t / L) : 0; return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir: L ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0] }; }
    t -= L;
  }
  return { p: e.points[0], dir: [1, 0] };
}

/** Nearest edge to a point: the edge, station s, distance, and the travel heading (yaw, +z = 0). */
export function nearestEdge(g: RoadGraph, x: number, z: number, maxDist = Infinity) {
  let best: { edge: GraphEdge; s: number; d: number; dir: XZ } | null = null;
  for (const e of g.edges) {
    let acc = 0;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1], b = e.points[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
      const u = Math.max(0, Math.min(L, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
      const d = Math.hypot(x - a[0] - (dx / L) * u, z - a[1] - (dz / L) * u);
      if (d < (best?.d ?? maxDist)) best = { edge: e, s: acc + u, d, dir: [dx / L, dz / L] };
      acc += L;
    }
  }
  return best && { ...best, yaw: Math.atan2(best.dir[0], best.dir[1]) };
}

/**
 * Lane spawn points (right-hand traffic): on two-way roads half a lane to the right of the
 * centreline in the travel direction; on one-way roads on the centreline. `ok` filters candidates
 * (e.g. on the asphalt layer, clear of colliders, inside the district).
 */
export function laneSpawns(g: RoadGraph, opts: { spacing: number; laneWidth?: number; ok?: (x: number, z: number, yaw: number) => boolean; classes?: string[]; endClear?: number }) {
  const lane = opts.laneWidth ?? 3.5, out: { x: number; z: number; yaw: number; edge: number; name: string | null }[] = [];
  for (const e of g.edges) {
    if (opts.classes && !opts.classes.includes(e.highway)) continue;
    const clear = opts.endClear ?? 12;
    for (let s = clear; s <= e.length - clear; s += opts.spacing) {
      const { p, dir } = edgePoint(e, s);
      const right: XZ = [-dir[1], dir[0]]; // x east, z south: (−dz, dx) points to the right of travel
      const off = e.oneway ? 0 : lane / 2;
      const x = p[0] + right[0] * off, z = p[1] + right[1] * off, yaw = Math.atan2(dir[0], dir[1]);
      if (!opts.ok || opts.ok(x, z, yaw)) out.push({ x, z, yaw, edge: e.id, name: e.name });
    }
  }
  return out;
}

/** Shortest routes from one node (Dijkstra on length; one-way edges only forward), stopping early at `to` if given. */
export function shortestTree(g: RoadGraph, from: number, to = -1) {
  const dist = new Map<number, number>([[from, 0]]), prev = new Map<number, [number, number]>();
  const open = new Set<number>([from]);
  while (open.size) {
    let u = -1, du = Infinity;
    for (const n of open) { const d = dist.get(n)!; if (d < du) { du = d; u = n; } }
    open.delete(u);
    if (u === to) break;
    for (const eid of g.nodes[u].edges) {
      const e = g.edges[eid];
      const v = e.from === u ? e.to : e.oneway ? -1 : e.from;
      if (v < 0) continue;
      const nd = du + e.length;
      if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, [u, eid]); open.add(v); }
    }
  }
  /** The route to node `t` (null if unreachable). */
  const routeTo = (t: number): { nodes: number[]; edges: number[]; length: number } | null => {
    if (!dist.has(t) || !Number.isFinite(dist.get(t)!)) return null;
    const nodes = [t], es: number[] = [];
    let c = t;
    while (c !== from) { const [p, e] = prev.get(c)!; nodes.unshift(p); es.unshift(e); c = p; }
    return { nodes, edges: es, length: dist.get(t)! };
  };
  return { routeTo };
}

/** Shortest route between two nodes (Dijkstra on length; one-way edges only forward). */
export function shortestRoute(g: RoadGraph, from: number, to: number): { nodes: number[]; edges: number[]; length: number } | null {
  return shortestTree(g, from, to).routeTo(to);
}

/** Node nearest to a point. */
export function nearestNode(g: RoadGraph, x: number, z: number) {
  let best = g.nodes[0], d = Infinity;
  for (const n of g.nodes) { const q = Math.hypot(n.x - x, n.z - z); if (q < d) { d = q; best = n; } }
  return best;
}
