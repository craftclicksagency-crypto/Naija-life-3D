/**
 * Multi-point turn (pure, deterministic; tests/geo/turn-maneuver.test.ts): turns a car round in the
 * road with alternate forward and reverse legs at full lock, using the same car physics the player
 * drives (carPhysics.ts). It never moves or rotates the car itself.
 *
 * Each leg ends before any part of the car's outline would leave the road or touch an obstacle
 * (checked a margin ahead of the moving end), so the car cannot be turned through a kerb, a building
 * or another car. `planTurn` simulates the whole turn first: auto drive only starts one that finishes
 * within the leg limit on a road wide enough; otherwise the caller falls back (a longer route, or an
 * instruction to the player). `TurnDriver` then drives the planned turn with the same live checks.
 */
import { stepCar, type CarInput, type CarSpec, type CarState } from './carPhysics.ts';

export interface TurnEnv {
  /** Is this point on a drivable road surface (not a kerb, sidewalk or building)? */
  onRoad: (x: number, z: number) => boolean;
  /** Is a small circle here free of obstacles (buildings, cars, the player)? */
  isFree: (x: number, z: number) => boolean;
}
export interface TurnPlan { ok: boolean; legs: number; reason: string; end: { x: number; z: number; yaw: number } }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const LEG_SPEED = 1.4; // m/s
const MARGIN = 0.25; // metres kept between the car's outline and a kerb or obstacle
const MAX_LEGS = 7;
const DONE = 0.3; // rad: close enough to the wanted heading to drive off along the lane

/** Points on the car's outline (corners and mid sides), grown by `m`, at pose (x, z, yaw). */
export function outline(spec: CarSpec, x: number, z: number, yaw: number, m = 0): [number, number][] {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const hl = spec.length / 2 + m, hw = spec.width / 2 + m;
  const out: [number, number][] = [];
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) out.push([x + fx * hl * a + rx * hw * b, z + fz * hl * a + rz * hw * b]);
  return out;
}
const poseClear = (spec: CarSpec, env: TurnEnv, x: number, z: number, yaw: number, m: number) => outline(spec, x, z, yaw, m).every(([px, pz]) => env.onRoad(px, pz) && env.isFree(px, pz));

/**
 * The turn's controller. `side` +1 starts with a right turn going forward (then reverses turning left),
 * −1 the mirror. The input is what a player would give: throttle and steer.
 */
export class TurnDriver {
  legs = 0;
  status: 'turning' | 'done' | 'failed' = 'turning';
  reason = '';
  private dir: 1 | -1 = 1;
  private legDist = 0;
  private last: { x: number; z: number } | null = null;
  readonly spec: CarSpec;
  readonly targetYaw: number;
  readonly side: 1 | -1;
  readonly env: TurnEnv;
  constructor(spec: CarSpec, targetYaw: number, side: 1 | -1, env: TurnEnv) {
    this.spec = spec; this.targetYaw = targetYaw; this.side = side; this.env = env;
  }

  /** Is the next stretch of this leg clear (the outline a little further along the current motion)? */
  private aheadClear(c: CarState) {
    const steer = this.side * this.dir * this.spec.maxSteer;
    const yawRate = (this.dir / this.spec.wheelBase) * Math.tan(steer);
    for (const d of [0.1, 0.2, 0.3]) {
      const yaw = c.yaw - yawRate * d;
      const x = c.x + Math.sin(yaw) * d * this.dir, z = c.z + Math.cos(yaw) * d * this.dir;
      if (!poseClear(this.spec, this.env, x, z, yaw, MARGIN)) return false;
    }
    return true;
  }

  update(c: CarState, _dt: number): CarInput {
    const brake = (): CarInput => ({ throttle: c.speed > 0.1 ? -1 : c.speed < -0.1 ? 1 : 0, steer: 0 });
    if (this.status !== 'turning') return brake();
    const err = wrap(this.targetYaw - c.yaw);
    if (Math.abs(err) < DONE && this.dir === 1) { this.status = 'done'; return brake(); }
    if (this.last) this.legDist += Math.hypot(c.x - this.last.x, c.z - this.last.z);
    this.last = { x: c.x, z: c.z };
    // end of a leg: the way on is not clear (or the heading is right but the car is reversing)
    const switchLeg = !this.aheadClear(c) || (Math.abs(err) < DONE && this.dir === -1);
    if (switchLeg) {
      if (Math.abs(c.speed) > 0.05) return brake();
      this.legs++;
      if (this.legs > MAX_LEGS) { this.status = 'failed'; this.reason = 'too many legs'; return brake(); }
      this.dir = this.dir === 1 ? -1 : 1;
      this.legDist = 0;
      // neither way is clear: the car is boxed in
      if (!this.aheadClear(c)) { this.status = 'failed'; this.reason = 'no room to turn'; return brake(); }
    }
    const steer = this.side * this.dir; // forward: turn toward `side`; reverse: the opposite lock swings the nose the same way
    const want = LEG_SPEED * this.dir;
    const e = want - c.speed;
    return { throttle: Math.max(-1, Math.min(1, e * 1.5)), steer };
  }
}

/**
 * Simulate a turn from `car` to heading `targetYaw` (both sides; the one with fewer legs wins).
 * ok only if it ends facing the target within the leg limit, without leaving the road.
 */
export function planTurn(car: CarState, spec: CarSpec, targetYaw: number, env: TurnEnv): TurnPlan & { side: 1 | -1 } {
  // the car must start fully on the road and clear (a car half on the kerb is not turned automatically)
  if (!poseClear(spec, env, car.x, car.z, car.yaw, 0.05)) return { ok: false, legs: 0, reason: 'The car is not clear of the kerb or an obstacle.', end: { x: car.x, z: car.z, yaw: car.yaw }, side: 1 };
  const err = wrap(targetYaw - car.yaw);
  const sides: (1 | -1)[] = err < 0 ? [1, -1] : [-1, 1]; // the shorter way first (positive steer turns right: yaw decreases)
  let best: (TurnPlan & { side: 1 | -1 }) | null = null;
  for (const side of sides) {
    const c: CarState = { ...car, speed: 0, steer: 0 };
    const d = new TurnDriver(spec, targetYaw, side, env);
    const physicsEnv = { drivable: env.onRoad, resolve: (p: { x: number; z: number }) => !env.isFree(p.x, p.z) };
    let t = 0;
    for (; t < 60 && d.status === 'turning'; t += 1 / 30) {
      stepCar(c, d.update(c, 1 / 30), 1 / 30, spec, physicsEnv);
      if (!poseClear(spec, env, c.x, c.z, c.yaw, 0)) { d.status = 'failed'; d.reason = 'left the road'; }
    }
    const plan = { ok: d.status === 'done', legs: d.legs + 1, reason: d.status === 'done' ? '' : d.reason || 'timed out', end: { x: c.x, z: c.z, yaw: c.yaw }, side };
    if (plan.ok && (!best || !best.ok || plan.legs < best.legs)) best = plan;
    else if (!best) best = plan;
  }
  return best!;
}
