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

export interface AutoWalkBox {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

export interface AutoWalkOptions {
  avoidBox?: AutoWalkBox;
  waypoints?: { x: number; z: number }[];
}

/** Slab intersection test: does segment (ax, az) -> (bx, bz) enter [-rx, rx] x [-rz, rz]? */
function segmentHitsRect(ax: number, az: number, bx: number, bz: number, rx: number, rz: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, ax + rx) && clip(dx, rx - ax) && clip(-dz, az + rz) && clip(dz, rz - az) && t0 <= t1;
}

/**
 * Plan waypoints from `from` to `to` around an oriented vehicle box (`box`) when the straight segment
 * would clip or pass within the vehicle's footprint. Returns the ordered waypoints ending with `to`.
 */
export function planWalkAroundBox(
  from: { x: number; z: number },
  to: { x: number; z: number },
  box: AutoWalkBox,
  margin = 0.65,
): { x: number; z: number }[] {
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
  const toLocal = (wx: number, wz: number): [number, number] => {
    const dx = wx - box.x, dz = wz - box.z;
    return [c * dx - s * dz, s * dx + c * dz];
  };
  const toWorld = (lx: number, lz: number): { x: number; z: number } => ({
    x: box.x + c * lx + s * lz,
    z: box.z - s * lx + c * lz,
  });
  const [x0, z0] = toLocal(from.x, from.z);
  const [x1, z1] = toLocal(to.x, to.z);
  const hw = box.width / 2, hl = box.length / 2;
  const bx = hw + Math.min(0.38, margin * 0.6), bz = hl + Math.min(0.38, margin * 0.6);
  if (!segmentHitsRect(x0, z0, x1, z1, bx, bz)) {
    return [{ x: to.x, z: to.z }];
  }
  const HX = hw + margin, HZ = hl + margin;
  const targetSide = (x1 >= 0 ? 1 : -1) * HX;
  const pathLen = (pts: [number, number][]) => {
    let d = 0, px = x0, pz = z0;
    for (const [qx, qz] of pts) { d += Math.hypot(qx - px, qz - pz); px = qx; pz = qz; }
    return d;
  };
  const buildCandidate = (endZ: number): [number, number][] => {
    const c2: [number, number] = [targetSide, endZ];
    const c1: [number, number] = [-targetSide, endZ];
    if (!segmentHitsRect(x0, z0, c2[0], c2[1], hw + 0.15, hl + 0.15)) {
      return [c2, [x1, z1]];
    }
    return [c1, c2, [x1, z1]];
  };
  const rear = buildCandidate(-HZ);
  const front = buildCandidate(HZ);
  const chosen = pathLen(rear) <= pathLen(front) ? rear : front;
  return chosen.map(([lx, lz]) => toWorld(lx, lz));
}

interface Walk {
  x: number; z: number; reach: number;
  startedAt: number; best: number; bestAt: number;
  arrive: () => void; fail: (why: AutoWalkFail) => void;
  avoidBox?: AutoWalkBox;
  waypoints: { x: number; z: number }[];
  planned: boolean;
}
let w: Walk | null = null;
const later = (f: () => void) => { setTimeout(f, 0); };

export const autoWalk = {
  /** Walk to (x, z) (the loaded area's world coordinates) until within `reach` metres. Replaces any walk. */
  start(to: { x: number; z: number }, reach: number, arrive: () => void, fail: (why: AutoWalkFail) => void, now = performance.now(), opts?: AutoWalkOptions) {
    const wps = opts?.waypoints?.length ? [...opts.waypoints] : [{ x: to.x, z: to.z }];
    w = { x: to.x, z: to.z, reach, startedAt: now, best: Infinity, bestAt: now, arrive, fail, avoidBox: opts?.avoidBox, waypoints: wps, planned: !!opts?.waypoints?.length || !opts?.avoidBox };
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
    const dGoal = Math.hypot(w.x - px, w.z - pz);
    if (dGoal <= w.reach) { const a = w.arrive; w = null; later(a); return null; }
    if (w.avoidBox && !w.planned) {
      w.waypoints = planWalkAroundBox({ x: px, z: pz }, { x: w.x, z: w.z }, w.avoidBox);
      w.planned = true;
    }
    while (w.waypoints.length > 1) {
      const wp = w.waypoints[0];
      if (Math.hypot(wp.x - px, wp.z - pz) <= 0.55) w.waypoints.shift();
      else break;
    }
    const aim = w.waypoints[0] ?? { x: w.x, z: w.z };
    const dx = aim.x - px, dz = aim.z - pz, dAim = Math.hypot(dx, dz) || 1;
    let ux = dx / dAim, uz = dz / dAim;
    if (w.avoidBox) {
      const box = w.avoidBox;
      const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
      const rdx = px - box.x, rdz = pz - box.z;
      const lx = c * rdx - s * rdz, lz = s * rdx + c * rdz;
      const vx = c * ux - s * uz, vz = s * ux + c * uz;
      const rx = box.width / 2 + 0.42, rz = box.length / 2 + 0.42;
      const nlx = lx + vx * 0.35, nlz = lz + vz * 0.35;
      if (Math.abs(nlx) < rx && Math.abs(nlz) < rz) {
        const adx = aim.x - box.x, adz = aim.z - box.z;
        const alx = c * adx - s * adz, alz = s * adx + c * adz;
        let svx: number, svz: number;
        if (Math.abs(lx) / rx >= Math.abs(lz) / rz) {
          const signX = lx >= 0 ? 1 : -1;
          const dirZ = alz >= lz ? 1 : -1;
          svx = signX * 0.35; svz = dirZ * 0.9367;
        } else {
          const signZ = lz >= 0 ? 1 : -1;
          const dirX = alx >= lx ? 1 : -1;
          svx = dirX * 0.9367; svz = signZ * 0.35;
        }
        const wx = c * svx + s * svz, wz = -s * svx + c * svz;
        const wl = Math.hypot(wx, wz) || 1;
        ux = wx / wl; uz = wz / wl;
      }
    }
    let remDist = Math.hypot(aim.x - px, aim.z - pz);
    for (let i = 1; i < w.waypoints.length; i++) {
      remDist += Math.hypot(w.waypoints[i].x - w.waypoints[i - 1].x, w.waypoints[i].z - w.waypoints[i - 1].z);
    }
    if (remDist < w.best - 0.3) { w.best = remDist; w.bestAt = now; }
    const why: AutoWalkFail | null = now - w.startedAt > AUTO_WALK_MAX_MS ? 'timeout' : now - w.bestAt > AUTO_WALK_STUCK_MS ? 'stuck' : null;
    if (why) { const f = w.fail; w = null; later(() => f(why)); return null; }
    return { x: ux, z: uz, run: remDist > AUTO_WALK_RUN_DIST };
  },
};
