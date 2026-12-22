/**
 * Traffic signals (pure; tested in tests/geo/traffic.test.ts and tests/geo/auto-drive-signals.test.ts). Signal heads come from OpenStreetMap
 * `highway=traffic_signals` nodes (public/geo/features, tools/geo/build-street-features.mjs), plus the game's own
 * lights described below (negative osmNode); heads within
 * 60 m of each other form one junction, and each head controls the traffic on its road that passes it
 * heading into the junction (the OSM node stands on the carriageway at the approach).
 *
 * TIMINGS ARE FICTIONAL GAME TIMINGS: OpenStreetMap has no signal timing and no official Abuja signal plan
 * is used. The game's own traffic lights at junctions OpenStreetMap maps none for (world/wuse2/roadside) name their phase: the
 * approaches along one line get green together. Otherwise each road of a junction gets green in turn (18 s green, 3 s amber, 2 s all red), so two roads are
 * never green, or green and amber, at the same time.
 */
type XZ = [number, number];

export const SIGNAL_TIMING = { green: 18, amber: 3, allRed: 2 } as const;
export type Aspect = 'green' | 'amber' | 'red';

export interface SignalFeature { osmNode: number; world: XZ; road: { name: string | null; dir: XZ } | null; phase?: string }
export interface SignalHead { id: string; osmNode: number; x: number; z: number; road: string; dir: XZ; /** The way its traffic drives, where known (else found from the junction's middle). */ into?: XZ }
export interface SignalJunction {
  id: string;
  centre: XZ;
  heads: SignalHead[];
  /** Roads in phase order (each gets green in turn). */
  phases: string[];
  /** Seconds into the cycle at t = 0 (junctions are not all in step). */
  offset: number;
}

const roadKey = (f: SignalFeature) => f.phase ?? f.road?.name ?? `osm-${f.osmNode}`;

/** Junctions from the mapped signal heads (heads within `joinM` of another head of the junction). */
export function groupSignals(features: SignalFeature[], joinM = 60): SignalJunction[] {
  const heads: SignalHead[] = features.filter((f) => f.road).map((f) => ({ id: `sig-${f.osmNode}`, osmNode: f.osmNode, x: f.world[0], z: f.world[1], road: roadKey(f), dir: f.road!.dir, ...(f.phase ? { into: f.road!.dir } : {}) }));
  const groups: SignalHead[][] = [];
  for (const h of heads) {
    const g = groups.find((gr) => gr.some((o) => Math.hypot(o.x - h.x, o.z - h.z) <= joinM));
    if (g) g.push(h); else groups.push([h]);
  }
  return groups.map((g, i) => {
    const phases = [...new Set(g.map((h) => h.road))].sort();
    const centre: XZ = [g.reduce((s, h) => s + h.x, 0) / g.length, g.reduce((s, h) => s + h.z, 0) / g.length];
    return { id: `junction-${g.map((h) => h.osmNode).sort((a, b) => a - b)[0]}`, centre, heads: g, phases, offset: (i * 7) % cycleOf(phases.length) };
  });
}

const per = () => SIGNAL_TIMING.green + SIGNAL_TIMING.amber + SIGNAL_TIMING.allRed;
export const cycleOf = (phases: number) => Math.max(1, phases) * per();

/** The aspect shown to a road of the junction at time t (seconds). A junction with one road cycles green → amber → red. */
export function aspectAt(j: SignalJunction, road: string, t: number): Aspect {
  const n = Math.max(1, j.phases.length);
  const c = (((t + j.offset) % cycleOf(n)) + cycleOf(n)) % cycleOf(n);
  const k = Math.floor(c / per()), w = c - k * per();
  const mine = j.phases.indexOf(road);
  if (n === 1) return w < SIGNAL_TIMING.green ? 'green' : w < SIGNAL_TIMING.green + SIGNAL_TIMING.amber ? 'amber' : 'red';
  if (k !== mine) return 'red';
  return w < SIGNAL_TIMING.green ? 'green' : w < SIGNAL_TIMING.green + SIGNAL_TIMING.amber ? 'amber' : 'red';
}

/**
 * The head that controls a vehicle at (x, z) heading (hx, hz) along a lane, if any: its road passes the head
 * heading into the junction, and the vehicle is behind the head (within `range` m). Returns the head and the
 * distance from the vehicle to it along the heading (the stop line is at the head).
 */
export function controllingHead(j: SignalJunction, x: number, z: number, hx: number, hz: number, range = 70): { head: SignalHead; d: number } | null {
  let best: { head: SignalHead; d: number } | null = null;
  for (const h of j.heads) {
    // heading into the junction past this head
    const cx = j.centre[0] - h.x, cz = j.centre[1] - h.z, cl = Math.hypot(cx, cz) || 1;
    if (h.into ? hx * h.into[0] + hz * h.into[1] < 0.8 : (hx * cx + hz * cz) / cl < 0.35) continue;
    // travelling along the head's road (either way along it), not across it
    if (Math.abs(hx * h.dir[0] + hz * h.dir[1]) < 0.8) continue;
    // behind the head, close to its line
    const dx = h.x - x, dz = h.z - z;
    const along = dx * hx + dz * hz, across = Math.abs(dx * hz - dz * hx);
    if (along < -1 || along > range || across > 6) continue;
    if (!best || along < best.d) best = { head: h, d: along };
  }
  return best;
}

/** Must a vehicle stop for this aspect? Red: yes. Amber: only if it can stop comfortably before the line. */
export function mustStop(aspect: Aspect, distToLine: number, speed: number, comfortDecel = 3.5): boolean {
  if (aspect === 'green') return false;
  if (aspect === 'red') return distToLine > 0;
  return distToLine > (speed * speed) / (2 * comfortDecel);
}
