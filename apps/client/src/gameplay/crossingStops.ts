/**
 * Auto Drive stops clear of pedestrian crossings (pure; tests/geo/crossing-stops.test.ts). The crossings are Abuja Estate's
 * two zebra crossings (its own fictional street: world/streetlife/RoadCorridor.tsx) and, in Wuse II, the OpenStreetMap
 * highway=crossing nodes each loaded area or section brings (world/wuse2/StreetFeatures.tsx). All in the Abuja frame.
 * OSM maps no crossing widths here: `half` is a game default.
 */
export type XZ = [number, number];
export interface Crossing { x: number; z: number; /** Half its width along the road (m). */ half: number }

/** Abuja Estate's zebra crossings: street-frame s (gameplay/streetNpcs.ts ESTATE_CROSSINGS), the middle of the stripes (u -4.2…1.8), stripes 3.4 m along the street. */
export const ESTATE_ZEBRAS = { s: [-16.5, 24.0], u: -1.2, half: 1.7 } as const;
/** An OSM crossing node's half width along the road (game default). */
export const OSM_CROSSING_HALF = 2;

const bySource = new Map<string, Crossing[]>();
let all: Crossing[] = [];
export const crossingsWorld = {
  /** The crossings of an area or section (replaces what that source had). */
  register(source: string, cs: Crossing[]) { bySource.set(source, cs); all = [...bySource.values()].flat(); },
  unregister(source: string) { bySource.delete(source); all = [...bySource.values()].flat(); },
  all: () => all,
};

/**
 * The lane shortened so that a car stopping at its end (its centre within `arrive` m of the end, half its length `carHalf`)
 * stands clear of every crossing it would stop on or touch: its front `gap` m short of the crossing. A crossing counts
 * where it lies within `near` m of the lane, beside the stretch the car would stand on. A lane that would be left shorter
 * than `minLength` is returned unchanged (nowhere to stop short).
 */
export function endClearOfCrossings(lane: XZ[], crossings: Crossing[], carHalf: number, o: { gap?: number; near?: number; arrive?: number; minLength?: number } = {}): XZ[] {
  const gap = o.gap ?? 1, near = o.near ?? 6, arrive = o.arrive ?? 2, minLength = o.minLength ?? 10;
  if (lane.length < 2 || !crossings.length) return lane;
  const st: number[] = [0];
  for (let i = 1; i < lane.length; i++) st.push(st[i - 1] + Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]));
  const L = st[st.length - 1];
  // each crossing's station along the lane and its distance from it
  const proj = (x: number, z: number) => {
    let best = { s: 0, d: Infinity };
    for (let i = 1; i < lane.length; i++) {
      const [ax, az] = lane[i - 1], dx = lane[i][0] - ax, dz = lane[i][1] - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best.d) best = { s: st[i - 1] + t * (st[i] - st[i - 1]), d };
    }
    return best;
  };
  const near_ = crossings.map((c) => ({ c, ...proj(c.x, c.z) })).filter((p) => p.d <= near);
  let end = L;
  // (a crossing just behind the new end may now be under the car: look again until none is)
  for (let changed = true; changed;) {
    changed = false;
    // the car stands anywhere from `arrive` m short of the end to the end
    const back = end - arrive - carHalf, front = end + carHalf;
    for (const p of near_) {
      if (p.s + p.c.half + gap > back && p.s - p.c.half - gap < front) {
        const e = p.s - p.c.half - gap - carHalf;
        if (e < end - 0.01) { end = e; changed = true; }
      }
    }
  }
  if (end >= L - 0.01 || end < minLength) return lane;
  const out: XZ[] = [];
  for (let i = 0; i < lane.length; i++) {
    if (st[i] < end) { out.push(lane[i]); continue; }
    const t = (end - st[i - 1]) / (st[i] - st[i - 1] || 1);
    out.push([lane[i - 1][0] + (lane[i][0] - lane[i - 1][0]) * t, lane[i - 1][1] + (lane[i][1] - lane[i - 1][1]) * t]);
    break;
  }
  return out;
}
