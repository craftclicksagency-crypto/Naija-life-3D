/**
 * Where a traffic car drives next (pure; tests/geo/traffic-routes.test.ts): a right-hand lane to a street near it, on
 * the loaded roads. The network spans every built section (several kilometres) but only the sections around the player are
 * loaded, so the destination is chosen among the streets within reach that are loaded. A route that runs on into a
 * section that is not loaded is used as far as it is loaded: the car looks for more road again before it gets there.
 * It is the middle of a street, not a junction (no route can start on one: the way on from there is not decided yet), and
 * not a street the car could not go on from (closes, one-way roads off the edge of the built ones: onward()).
 */
import type { AbujaNetwork } from '../world/link/abujaNetwork.ts';
import { routeJunctions, type TrafficJunction } from './trafficCore.ts';

type XZ = [number, number];
const FAR = 900; // metres, straight, to the furthest destination
const SHORT = 20; // metres: streets shorter than this are no destination

const LOOKED = 60; // streets looked at in one go (most may not be loaded)

/** The point halfway along a line. */
function middle(points: XZ[]): XZ {
  let half = 0;
  for (let i = 1; i < points.length; i++) half += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L >= half && L > 0) return [a[0] + ((b[0] - a[0]) * half) / L, a[1] + ((b[1] - a[1]) * half) / L];
    half -= L;
  }
  return points[0];
}

export const isThrough = (e: { highway: string; widthM: number }) => e.widthM >= 4.5 && !['service', 'footway', 'path', 'pedestrian', 'track', 'steps', 'cycleway', 'living_street'].includes(e.highway);

const crossings = new WeakMap<object, XZ[]>();
/** Is a point clear of every junction? A car put down in one stands in the others' way without having had its turn. */
export function clearOfJunctions(g: AbujaNetwork['graph'], x: number, z: number, m = 12): boolean {
  let had = crossings.get(g);
  if (!had) crossings.set(g, (had = g.nodes.filter((n) => n.edges.length >= 3).map((n) => [n.x, n.z] as XZ)));
  return had.every((p) => Math.hypot(p[0] - x, p[1] - z) >= m);
}

export interface OnwardOptions {
  /** Routes planned before giving up (each takes some milliseconds). */
  tries: number;
  /** Metres, straight, to the nearest destination. */
  near: number;
  /** Least length (m) of loaded lane worth driving. */
  min: number;
  rand: () => number;
  /** Is this point a road of a loaded section? */
  drivable: (x: number, z: number) => boolean;
}

const known = new WeakMap<object, Set<number>>();
/**
 * The streets a car can drive on from for ever without turning round in the road: not those that lead only into closes, or
 * only out of the network by one-way roads. (Each direction of a street that has no next street is struck out, again and
 * again; a street counts when every direction it may be driven in is left.)
 */
export function onward(g: AbujaNetwork['graph']): Set<number> {
  const had = known.get(g);
  if (had) return had;
  // a direction of a street: its id, and the node it leads to
  const ways = (n: number) => g.nodes[n].edges.map((id) => g.edges[id]).filter((e) => !e.oneway || e.from === n);
  const dead = new Set<string>(), key = (id: number, to: number) => `${id}>${to}`;
  const directions = g.edges.flatMap((e) => (e.oneway ? [{ e, to: e.to }] : [{ e, to: e.to }, { e, to: e.from }]));
  for (let more = true; more; ) {
    more = false;
    for (const { e, to } of directions) {
      if (dead.has(key(e.id, to)) || ways(to).some((o) => o.id !== e.id && !dead.has(key(o.id, o.from === to ? o.to : o.from)))) continue;
      dead.add(key(e.id, to)); more = true;
    }
  }
  const out = new Set(g.edges.filter((e) => !dead.has(key(e.id, e.to)) && (e.oneway || !dead.has(key(e.id, e.from)))).map((e) => e.id));
  known.set(g, out);
  return out;
}

const middles = new WeakMap<object, XZ[]>();
/** The middles of the streets traffic may be sent to. */
function destinations(g: AbujaNetwork['graph']): XZ[] {
  let had = middles.get(g);
  if (!had) {
    const lasting = onward(g);
    middles.set(g, (had = g.edges.filter((e) => e.length >= SHORT && isThrough(e) && lasting.has(e.id)).map((e) => middle(e.points))));
  }
  return had;
}

/** A lane on from (x, z), leaving the way `yaw` faces, or null when no loaded road leads on. */
export function onwardLane(net: Pick<AbujaNetwork, 'graph' | 'route' | 'lanePath'>, x: number, z: number, yaw: number, o: OnwardOptions): { lane: XZ[]; junctions: TrafficJunction[] } | null {
  const pool = destinations(net.graph).filter((p) => { const d = Math.hypot(p[0] - x, p[1] - z); return d >= o.near && d <= FAR; });
  // loaded streets first; with none on the way it faces, one further out, as far as its road is loaded
  const loaded: XZ[] = [], beyond: XZ[] = [];
  for (let looked = 0; looked < LOOKED && loaded.length < o.tries && pool.length; looked++) {
    const p = pool.splice(Math.floor(o.rand() * pool.length), 1)[0];
    (o.drivable(p[0], p[1]) ? loaded : beyond).push(p);
  }
  for (const [tx, tz] of [...loaded, ...beyond.slice(0, 1)]) {
    const r = net.route(x, z, tx, tz, 'drive', yaw);
    // (the planner may end on another street close by, at a junction or on a road that leads nowhere)
    if (!r || r.endOffset > 1) continue;
    let lane = net.lanePath(r);
    if (lane.length < 2 || Math.hypot(lane[0][0] - x, lane[0][1] - z) > 5) continue;
    const cut = lane.findIndex(([lx, lz]) => !o.drivable(lx, lz));
    if (cut >= 0) lane = lane.slice(0, cut);
    let length = 0;
    for (let i = 1; i < lane.length; i++) length += Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]);
    if (length < o.min) continue;
    return { lane, junctions: routeJunctions(net.graph, r, lane) };
  }
  return null;
}
