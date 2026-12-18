/**
 * Where a traffic car drives next (pure; tests/geo/traffic-routes.test.ts): a right-hand lane to a junction near it, on
 * the loaded roads. The network spans every built section (several kilometres) but only the sections around the player are
 * loaded, so the destination is chosen among the junctions within reach that are loaded. A route that runs on into a
 * section that is not loaded is used as far as it is loaded: the car looks for more road again before it gets there.
 */
import type { AbujaNetwork } from '../world/link/abujaNetwork.ts';
import { routeJunctions, type TrafficJunction } from './trafficCore.ts';

type XZ = [number, number];
const FAR = 900; // metres, straight, to the furthest destination

export const isThrough = (e: { highway: string; widthM: number }) => e.widthM >= 4.5 && !['service', 'footway', 'path', 'pedestrian', 'track', 'steps', 'cycleway', 'living_street'].includes(e.highway);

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

/** A lane on from (x, z), leaving the way `yaw` faces, or null when no loaded road leads on. */
export function onwardLane(net: Pick<AbujaNetwork, 'graph' | 'route' | 'lanePath'>, x: number, z: number, yaw: number, o: OnwardOptions): { lane: XZ[]; junctions: TrafficJunction[] } | null {
  const { nodes, edges } = net.graph;
  const pool = nodes.filter((n) => {
    const d = Math.hypot(n.x - x, n.z - z);
    return d >= o.near && d <= FAR && n.edges.some((e) => isThrough(edges[e])) && o.drivable(n.x, n.z);
  });
  for (let k = 0; k < o.tries && pool.length; k++) {
    const n = pool.splice(Math.floor(o.rand() * pool.length), 1)[0];
    const r = net.route(x, z, n.x, n.z, 'drive', yaw);
    if (!r) continue;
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
