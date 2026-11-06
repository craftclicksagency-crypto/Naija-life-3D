/**
 * How auto drive gets a car onto its route (pure; tests/geo/auto-drive-plan.test.ts). A car facing
 * the way the route leaves simply drives it. A car facing the wrong way is never rotated on the spot,
 * and never U-turned across the road; in order of preference:
 *  1. a legal turnaround: a route that leaves the way the car faces and turns at a junction or round
 *     a block (the router's start-heading option), if it is not much longer than the direct route;
 *  2. a multi-point turn in the road (turnManeuver.ts), only where the simulated turn fits the road's
 *     width and stays clear of obstacles;
 *  3. the legal turnaround whatever its length;
 *  4. otherwise a clear instruction to the player.
 * Also: pulling over to the kerb at the end of a route, as far as the road and parked cars allow.
 * All coordinates here are one frame (the Abuja frame); the caller converts.
 */
import type { CarSpec } from './carPhysics.ts';
import { outline, planTurn, type TurnEnv } from './turnManeuver.ts';

type XZ = [number, number];
export interface PlanRoute { points: XZ[]; length: number }
export interface AutoPlanInput<R extends PlanRoute> {
  car: { x: number; z: number; yaw: number };
  spec: CarSpec;
  /** Road route to the destination; with `heading`, it must leave the start the way the car faces. */
  route: (x: number, z: number, heading?: number) => R | null;
  /** Lane path of a route (where the car actually drives). */
  lane: (r: R) => XZ[];
  env: TurnEnv;
}
export type AutoPlan<R> =
  | { kind: 'drive'; route: R; lane: XZ[]; note: string }
  | { kind: 'turn'; side: 1 | -1; targetYaw: number; legs: number; route: R; lane: XZ[]; note: string }
  | { kind: 'refuse'; message: string };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The car may set off along a lane that starts within this angle of its heading (it steers in). */
export const FACING = 1.75;
/** A legal turnaround is preferred to a multi-point turn when it adds at most this much. */
const DETOUR = (direct: number) => direct * 0.6 + 500;
/** The car must be this close to where its lane starts (it steers onto it; further means another road). */
const START_REACH = 6;
const nearStart = (lane: XZ[], car: { x: number; z: number }) => Math.min(...lane.slice(0, 15).map((p) => Math.hypot(p[0] - car.x, p[1] - car.z))) <= START_REACH;

/** Heading of a lane path over its first metres (yaw: 0 = +z, x = sin). */
export function startYaw(lane: XZ[], over = 8): number {
  let i = 1;
  while (i < lane.length - 1 && Math.hypot(lane[i][0] - lane[0][0], lane[i][1] - lane[0][1]) < over) i++;
  return Math.atan2(lane[i][0] - lane[0][0], lane[i][1] - lane[0][1]);
}
/** Heading error from the car to the way a lane starts, measured from the lane point nearest the car. */
export function facingError(lane: XZ[], car: { x: number; z: number; yaw: number }): number {
  let k = 0, bd = Infinity;
  for (let i = 0; i < Math.min(lane.length, 15); i++) { const d = Math.hypot(lane[i][0] - car.x, lane[i][1] - car.z); if (d < bd) { bd = d; k = i; } }
  return Math.abs(wrap(startYaw(lane.slice(k)) - car.yaw));
}

export function planAutoDrive<R extends PlanRoute>(o: AutoPlanInput<R>): AutoPlan<R> {
  const { car } = o;
  const direct = o.route(car.x, car.z);
  if (!direct) return { kind: 'refuse', message: 'No road route from here.' };
  const directLane = o.lane(direct);
  if (directLane.length < 2) return { kind: 'refuse', message: 'No road route from here.' };
  // the route from the road the car is on, leaving the way it faces: the direct one when it faces the
  // route, otherwise 1. a legal turnaround (at a junction or round a block)
  const fwd = o.route(car.x, car.z, car.yaw);
  const fwdLane = fwd ? o.lane(fwd) : null;
  const fwdOk = !!fwd && !!fwdLane && fwdLane.length > 1 && facingError(fwdLane, car) <= FACING && nearStart(fwdLane, car);
  if (fwdOk && fwd!.length <= direct.length + 1) return { kind: 'drive', route: fwd!, lane: fwdLane!, note: '' };
  if (fwdOk && fwd!.length <= direct.length + DETOUR(direct.length)) return { kind: 'drive', route: fwd!, lane: fwdLane!, note: 'Turning round at the next junction.' };
  if (!fwd && facingError(directLane, car) <= FACING && nearStart(directLane, car)) return { kind: 'drive', route: direct, lane: directLane, note: '' };
  // 2. a multi-point turn where the road is wide and clear enough (simulated first)
  const target = startYaw(directLane);
  const turn = planTurn({ ...car, speed: 0, steer: 0 }, o.spec, target, o.env);
  if (turn.ok) {
    const after = o.route(turn.end.x, turn.end.z, turn.end.yaw);
    const afterLane = after ? o.lane(after) : null;
    if (after && afterLane && afterLane.length > 1 && facingError(afterLane, { ...turn.end }) <= FACING && nearStart(afterLane, turn.end)) {
      return { kind: 'turn', side: turn.side, targetYaw: target, legs: turn.legs, route: after, lane: afterLane, note: `Turning the car round (${turn.legs}-point turn).` };
    }
  }
  // 3. the legal way round, however long
  if (fwdOk) return { kind: 'drive', route: fwd!, lane: fwdLane!, note: 'Taking the long way round to turn legally.' };
  // 4. nothing safe: say what to do
  return { kind: 'refuse', message: "Auto drive can't turn the car round safely here (the street is too narrow or blocked). Drive forward to a junction or turn the car yourself, then choose Auto drive again." };
}

/**
 * Pull over at the end: the last stretch of the lane eased toward the kerb, by the largest offset that
 * keeps the stopped car's outline on the road and clear (parked cars, bollards). Returns the new lane
 * (unchanged when there is no room).
 */
export function pullOver(lane: XZ[], spec: CarSpec, env: TurnEnv, over = 16): XZ[] {
  if (lane.length < 3) return lane;
  const n = lane.length - 1;
  const cum = [0];
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]));
  const L = cum[n];
  if (L < over + 4) return lane;
  const right = (i: number): XZ => { const a = lane[Math.max(0, i - 1)], b = lane[Math.min(n, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1; return [-dz / d, dx / d]; };
  const ease = (s: number) => { const t = Math.max(0, Math.min(1, (s - (L - over)) / (over - 4))); return t * t * (3 - 2 * t); };
  for (let extra = 2; extra >= 0.25; extra -= 0.25) {
    const shifted = lane.map((p, i) => { const r = right(i), e = extra * ease(cum[i]); return [p[0] + r[0] * e, p[1] + r[1] * e] as XZ; });
    const end = shifted[n], prev = shifted[Math.max(0, n - 2)];
    const yaw = Math.atan2(end[0] - prev[0], end[1] - prev[1]);
    // the stopped car (and where it passes on the way in) must fit
    const okEnd = outline(spec, end[0], end[1], yaw, 0.2).every(([x, z]) => env.onRoad(x, z) && env.isFree(x, z));
    const okWay = shifted.every((p, i) => cum[i] < L - over || (env.onRoad(p[0], p[1]) && env.isFree(p[0], p[1])));
    if (okEnd && okWay) return shifted;
  }
  return lane;
}
