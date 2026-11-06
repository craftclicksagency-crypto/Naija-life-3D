import { aspectAt, controllingHead, groupSignals, mustStop, type Aspect, type SignalFeature, type SignalHead, type SignalJunction } from './trafficSignals';

/**
 * The signalised junctions of the loaded areas (registered by world/wuse2/StreetFeatures.tsx from the mapped
 * OSM signal heads, dropped when their area or tile unloads) and their aspects now. Traffic, Auto Drive and
 * the ride-hailing car stop at a red light (or amber they can stop for) through `stopLineAhead`.
 * Timings are fictional game timings (trafficSignals.ts); the player's own driving is not policed.
 */
type XZ = [number, number];
const bySource = new Map<string, SignalJunction[]>();
let all: SignalJunction[] = [];
const rebuild = () => { all = [...bySource.values()].flat(); };
/** Signal time (s): one clock for every junction. */
const now = () => performance.now() / 1000;

export const signalsWorld = {
  /** Junctions from a features file (area or tile); replaces what that source had. */
  register(source: string, features: SignalFeature[]) {
    bySource.set(source, groupSignals(features));
    rebuild();
    return bySource.get(source)!;
  },
  unregister(source: string) { bySource.delete(source); rebuild(); },
  junctions: () => all,
  aspect: (j: SignalJunction, h: SignalHead, t = now()): Aspect => aspectAt(j, h.road, t),
  /**
   * Distance (m) from a vehicle's front (world x, z; unit heading) to the stop line it must stop at now, if
   * one is within `range`: a red light, or amber it can stop for comfortably at this speed.
   */
  stopLineAhead(front: XZ, heading: XZ, speed: number, range: number, t = now()): number | null {
    let best: number | null = null;
    for (const j of all) {
      if (Math.hypot(j.centre[0] - front[0], j.centre[1] - front[1]) > range + 80) continue;
      const c = controllingHead(j, front[0], front[1], heading[0], heading[1], range);
      if (!c) continue;
      if (mustStop(aspectAt(j, c.head.road, t), c.d, speed) && (best === null || c.d < best)) best = c.d;
    }
    return best;
  },
};

if (import.meta.env?.DEV) (window as unknown as { __signals: unknown }).__signals = signalsWorld;
