/**
 * Walking the player to a point on their own (e.g. to the door of the taxi that came for them): the
 * character really walks there (character/LocalPlayer.tsx steers its normal movement, with its collisions;
 * nothing is teleported). Any move input from the player takes over at once (LocalPlayer cancels the walk).
 * The walk gives up when the player stops getting closer (something in the way) or takes too long, and
 * says so through `fail`; arriving within `reach` calls `arrive` (after the frame, never inside it).
 * Pure timing and geometry: tests/geo/autoWalk.test.ts.
 */
export const AUTO_WALK_STUCK_MS = 2500;
export const AUTO_WALK_MAX_MS = 30_000;
/** Further than this (m), the character runs. */
export const AUTO_WALK_RUN_DIST = 12;

export type AutoWalkFail = 'stuck' | 'timeout';
interface Walk {
  x: number; z: number; reach: number;
  startedAt: number; best: number; bestAt: number;
  arrive: () => void; fail: (why: AutoWalkFail) => void;
}
let w: Walk | null = null;
const later = (f: () => void) => { setTimeout(f, 0); };

export const autoWalk = {
  /** Walk to (x, z) (the loaded area's world coordinates) until within `reach` metres. Replaces any walk. */
  start(to: { x: number; z: number }, reach: number, arrive: () => void, fail: (why: AutoWalkFail) => void, now = performance.now()) {
    w = { x: to.x, z: to.z, reach, startedAt: now, best: Infinity, bestAt: now, arrive, fail };
  },
  /** Stop walking (the player took over, or what it was for is over). No callback. */
  cancel() { w = null; },
  active: () => !!w,
  target: () => (w ? { x: w.x, z: w.z } : null),
  /** The game is paused: the walk waits (the stuck and time limits do not run on). */
  hold(dt: number) { if (w) { w.startedAt += dt; w.bestAt += dt; } },
  /**
   * Per frame, from where the player stands: the unit direction (x, z) to walk in and whether to run;
   * null when there is no walk, or it has just arrived or given up (its callback then runs after the frame).
   */
  step(px: number, pz: number, now = performance.now()): { x: number; z: number; run: boolean } | null {
    if (!w) return null;
    const dx = w.x - px, dz = w.z - pz, d = Math.hypot(dx, dz);
    if (d <= w.reach) { const a = w.arrive; w = null; later(a); return null; }
    if (d < w.best - 0.3) { w.best = d; w.bestAt = now; }
    const why: AutoWalkFail | null = now - w.startedAt > AUTO_WALK_MAX_MS ? 'timeout' : now - w.bestAt > AUTO_WALK_STUCK_MS ? 'stuck' : null;
    if (why) { const f = w.fail; w = null; later(() => f(why)); return null; }
    return { x: dx / d, z: dz / d, run: d > AUTO_WALK_RUN_DIST };
  },
};
