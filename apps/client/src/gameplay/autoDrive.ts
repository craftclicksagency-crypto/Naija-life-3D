/**
 * Automatic driving along a planned road route (pure, deterministic; tests/geo/auto-drive.test.ts).
 *
 * The controller turns a route (routing.ts) into the same throttle / steer input a player gives
 * (carPhysics.ts); it never moves the car itself. It:
 *  - keeps to the right-hand lane (half a lane right of the centreline on two-way streets, the
 *    centreline on one-way streets; changes eased over ~30 m), following it with pure pursuit;
 *  - slows for bends and junctions from the lane's upcoming curvature, and stops at the end;
 *  - looks along its own lane for obstacles (the caller's sensor) and keeps a gap; behind one that
 *    does not move it waits, then passes it on the other side where the road is clear for the whole
 *    manoeuvre (never on a bend), and otherwise keeps waiting, resumes by itself when the way clears,
 *    and hands back control only after a long wait;
 *  - behind traffic that stands still with no red light to explain it, a taxi does not sit there: it backs up to
 *    give the others room, goes round them if it can, and gives up after `standstill.giveUp` seconds (options.standstill);
 *  - stops and hands back control if the car leaves the lane or the road;
 *  - can be cancelled at any time: it brakes to a stop, then the driver has the controls.
 */
import type { CarInput, CarSpec, CarState } from './carPhysics.ts';

type XZ = [number, number];

export type AutoDriveStatus = 'driving' | 'arrived' | 'cancelled' | 'blocked' | 'off-route';
export interface AutoDriveSensors {
  /** Is a car-width circle at this point free of obstacles? */
  isFree: (x: number, z: number) => boolean;
  /** Is this point on a drivable road surface? */
  onRoad: (x: number, z: number) => boolean;
  /** Distance to a stop line it must stop at now (a red light), from the front along the heading; null if none. */
  stopLine?: (front: XZ, heading: XZ, speed: number, range: number) => number | null;
  /** The obstacle at this point moves by itself (traffic): wait for it, never pass it, no hand-back. */
  soft?: (x: number, z: number) => boolean;
}
export interface AutoDriveOptions {
  cruise: number; // m/s
  junction: number; // m/s at the sharpest turns
  lateralAccel: number; // m/s² comfortable cornering
  stopGap: number; // metres kept between the nose and an obstacle
  sensorRange: number; // metres scanned along the lane
  blockedTimeout: number; // seconds blocked before handing back control
  maxDeviation: number; // metres off the lane before giving up
  passAfter?: number; // seconds stopped behind an obstacle before passing it (Infinity: never pass)
  settleSpeed?: number; // m/s at most while still lining up with the lane after a turn (default: junction)
  /**
   * For fast driving: plan every bend, and how far to look, from the distance the car needs to slow down at this rate
   * (m/s²). Without it the car looks 30 m ahead for bends, which is enough up to about 15 m/s.
   */
  brakeAhead?: number;
  /**
   * Behind traffic that stands still and is not at a red light (seconds without getting on): back up after each time in
   * `back`, which gives the others room to go and the car room to pull out past them, and stop trying after `giveUp`.
   * Without it the car just waits.
   */
  standstill?: { back: number[]; giveUp: number };
}
/** Nobody sits in a taxi that stands behind a car which is not going anywhere (owner's journey test, 19 Dec 2026: over two minutes). */
const TAXI_STANDSTILL = { back: [8, 22], giveUp: 45 };
export const AUTO_DRIVE_DEFAULTS: AutoDriveOptions = { cruise: 15.0, junction: 5.5, lateralAccel: 3.2, stopGap: 2.8, sensorRange: 30, blockedTimeout: 20, maxDeviation: 4, passAfter: 2.5, settleSpeed: 3 };
/** The taxi on its way to the player, and leaving: town speed (50 km/h). */
export const TAXI_PICKUP: AutoDriveOptions = { cruise: 14, junction: 4, lateralAccel: 2.4, stopGap: 3, sensorRange: 60, blockedTimeout: 12, maxDeviation: 5, passAfter: 3, brakeAhead: 4, standstill: TAXI_STANDSTILL };
/** The taxi with the player aboard: up to 79 km/h on open road (owner, 19 Dec 2026: "very fast"), slowing in time for bends, queues and red lights. */
export const TAXI_RIDE: AutoDriveOptions = { cruise: 22, junction: 4.5, lateralAccel: 3, stopGap: 3, sensorRange: 95, blockedTimeout: 12, maxDeviation: 5, passAfter: 3, brakeAhead: 4.5, standstill: TAXI_STANDSTILL };
/** What the controller is doing while it drives (for the HUD). */
export type AutoDriveActivity = 'cruising' | 'waiting' | 'passing' | 'signal' | 'backing';
/** Lateral offsets tried to pass an obstacle, metres to the left of the lane (the smallest clear one wins). */
const PASS_OFFSETS = [-2.2, -2.8, -3.4];
const PASS_EASE = 7; // metres over which the car moves out and back in
const PASS_MARGIN = 0.4; // metres of extra room either side of the body while passing
const PASS_ONCOMING = 25; // metres of the other lane that must be empty beyond a pass around traffic
const BACK_UP = 6; // metres a taxi backs up to give standing traffic room
const BACK_TIME = 6; // seconds it takes at most over that
const GIVE_WAY = 4; // seconds it then leaves the others to go first
const PULL_OUT = 5.5; // metres it needs before its nose to pull out past a car without touching it

const STEP = 2; // lane path resolution (m)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Resample a polyline every `step` metres (keeps the end point). */
export function resample(points: XZ[], step = STEP): { p: XZ[]; src: number[] } {
  if (points.length < 2) return { p: points.slice(), src: points.map(() => 0) };
  const p: XZ[] = [points[0]], src = [0];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= L) { p.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); src.push(i - 1); t += step; }
    carry = L - (t - step);
  }
  const last = points[points.length - 1], end = p[p.length - 1];
  if (Math.hypot(last[0] - end[0], last[1] - end[1]) > 0.1) { p.push(last); src.push(points.length - 2); }
  return { p, src };
}

/** Lane offset per route segment from the street it is on: half a lane right on two-way streets, the centreline on one-way streets. */
export function laneOffsets(g: { edges: { oneway: boolean; widthM: number }[] }, edgeAt: number[]): number[] {
  return edgeAt.map((id) => { const e = g.edges[id]; return e && !e.oneway ? e.widthM / 4 : 0; });
}

/**
 * Lane path: the route shifted to the right of travel. `offsets[i]` is the wanted offset on route
 * segment i (laneOffsets); changes are eased over ±15 m so the car never jumps sideways at a junction.
 */
export function lanePath(points: XZ[], offsets: number[]): XZ[] {
  const { p, src } = resample(points);
  if (p.length < 2) return p;
  const raw = src.map((i) => offsets[i] ?? 0);
  const k = Math.round(15 / STEP);
  const off = raw.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - k); j <= Math.min(raw.length - 1, i + k); j++) { s += raw[j]; n++; } return s / n; });
  return p.map((pt, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [pt[0] + (-dz / L) * off[i], pt[1] + (dx / L) * off[i]] as XZ; // (−dz, dx): right of travel (x east, z south)
  });
}

export class AutoDriver {
  status: AutoDriveStatus = 'driving';
  /** Distance along the lane path reached so far. */
  s = 0;
  readonly path: XZ[];
  readonly spec: CarSpec;
  readonly opts: AutoDriveOptions;
  readonly length: number;
  private cum: number[];
  private blockedFor = 0;
  private stall = { t: 0, s: 0 };
  private reason = '';
  /** Passing an obstacle: lateral offset (m, negative = left) between stations s0 and s1, eased at both ends. */
  private pass: { off: number; s0: number; s1: number } | null = null;
  /** Standing behind traffic: how long without getting past station s, and how often it has backed up for it. */
  private held = { t: 0, s: 0, backs: 0 };
  /** Backing up to station `to` (seconds left), then giving way for `wait` seconds. */
  private back: { to: number; left: number; wait: number } | null = null;
  /** It has just backed up and given way: go round what still stands there, if it can. */
  private goRound = false;
  activity: AutoDriveActivity = 'cruising';
  /** Stopped for lack of progress with nothing in the way (not an obstacle): a new route may help. */
  stalled = false;
  constructor(path: XZ[], spec: CarSpec, opts: AutoDriveOptions = AUTO_DRIVE_DEFAULTS) {
    this.path = path;
    this.spec = spec;
    this.opts = opts;
    this.cum = [0];
    for (let i = 1; i < path.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    this.length = this.cum[this.cum.length - 1] ?? 0;
  }
  get message() { return this.reason; }
  cancel() { if (this.status === 'driving') { this.status = 'cancelled'; this.reason = 'Auto drive cancelled. You have the wheel.'; } }
  /** The car was held still on purpose (backing away from a kerb): that is not a stall. */
  resetStall() { this.stall = { t: 0, s: this.s }; }
  /** Stop for a reason the caller knows (e.g. a turn round could not finish). */
  stop(status: Exclude<AutoDriveStatus, 'driving'>, reason: string) { if (this.status === 'driving') { this.status = status; this.reason = reason; } }

  /** Point and heading at station s. */
  at(s: number): { p: XZ; dir: XZ } {
    const c = this.cum, t = Math.max(0, Math.min(this.length, s));
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= t) lo = m; else hi = m; }
    const a = this.path[lo], b = this.path[hi], L = c[hi] - c[lo] || 1, f = (t - c[lo]) / L;
    return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
  }

  /** Closest station to (x, z) within [s0, s1] (local search: routes may reuse a street). */
  private nearest(x: number, z: number, s0: number, s1: number) {
    let best = { s: s0, d: Infinity };
    for (let i = 1; i < this.path.length; i++) {
      if (this.cum[i] < s0 || this.cum[i - 1] > s1) continue;
      const a = this.path[i - 1], b = this.path[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
      const u = Math.max(0, Math.min(L, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
      const d = Math.hypot(x - a[0] - (dx / L) * u, z - a[1] - (dz / L) * u);
      if (d < best.d) best = { s: this.cum[i - 1] + u, d };
    }
    return best;
  }

  /** Curvature bound (1/m) over the next `ahead` metres, from heading changes along the lane. */
  private curvatureAhead(from: number, ahead: number) {
    let k = 0;
    for (let d = 0; d <= ahead; d += 3) {
      const h0 = this.at(from + d).dir, h1 = this.at(from + d + 6).dir;
      const ang = Math.abs(wrap(Math.atan2(h1[0], h1[1]) - Math.atan2(h0[0], h0[1])));
      // a bend that is `d` m away limits the speed now as much as braking allows
      k = Math.max(k, ang / 6 / (1 + d / 18));
    }
    return k;
  }

  /** Fastest speed now from which every bend ahead can still be taken at its own speed, slowing at `decel`. */
  private bendSpeed(speed: number, decel: number) {
    const reach = (speed * speed) / (2 * decel) + 12;
    let v = this.opts.cruise;
    for (let d = 0; d <= reach; d += 3) {
      const h0 = this.at(this.s + d).dir, h1 = this.at(this.s + d + 6).dir;
      const k = Math.abs(wrap(Math.atan2(h1[0], h1[1]) - Math.atan2(h0[0], h0[1]))) / 6;
      const bend = Math.max(this.opts.junction, Math.sqrt(this.opts.lateralAccel / Math.max(k, 1e-4)));
      v = Math.min(v, Math.sqrt(bend * bend + 2 * decel * Math.max(0, d - 3)));
    }
    return v;
  }

  /** Lateral offset of the driven line at station s (passing an obstacle), eased in and out. */
  private offAt(s: number) {
    const p = this.pass;
    if (!p) return 0;
    const e = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
    return p.off * Math.min(e((s - p.s0) / PASS_EASE), e((p.s1 - s) / PASS_EASE));
  }
  /** The driven point at station s: the lane, moved sideways while passing (right of travel is positive). */
  private lineAt(s: number): XZ {
    const { p, dir } = this.at(s), o = this.offAt(s);
    return o ? [p[0] - dir[1] * o, p[1] + dir[0] * o] : p;
  }

  /**
   * Behind an obstacle that has not moved: a pass on the left, if the whole manoeuvre (out, alongside and
   * back in) stays on the road and clear, on a straight stretch. Returns true if a pass was planned.
   */
  private planPass(free: number, sensors: AutoDriveSensors, oncoming = 0): boolean {
    const nose = this.spec.length / 2;
    const s0 = this.s; // start moving out at once (it waited a pass-length back)
    // the obstacle's length along the lane: blocked from `free` until 3 m clear (at most 18 m)
    let end = free, clearRun = 0;
    for (let d = free; d < free + 18 && clearRun < 3; d += 0.5) { const q = this.at(this.s + nose + d).p; if (sensors.isFree(q[0], q[1])) clearRun += 0.5; else { clearRun = 0; end = d; } }
    if (clearRun < 3) return false;
    const s1 = this.s + nose + end + nose + PASS_EASE + 2; // back in once the tail is clear
    if (s1 > this.length - 8) return false; // not at the destination
    if (this.curvatureAhead(this.s, s1 - this.s + 10) > 0.02) return false; // never on a bend or through a junction turn
    for (const off of PASS_OFFSETS) {
      this.pass = { off, s0, s1 };
      let ok = true;
      // the car's body along the passing line: its front and rear circles (as the physics models it) on the
      // road and clear, with the heading of the line
      const r = this.spec.width / 2, axle = this.spec.length / 2 - r;
      for (let s = this.s; s <= s1 + 2 && ok; s += 0.5) {
        const q = this.lineAt(s), q0 = this.lineAt(s - 0.5), q1 = this.lineAt(s + 0.5), L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
        const fx = (q1[0] - q0[0]) / L, fz = (q1[1] - q0[1]) / L;
        // with a margin either side: the car follows the line closely, not exactly
        for (const k of [0, 1, -1]) for (const m of [0, PASS_MARGIN, -PASS_MARGIN]) { const x = q[0] + fx * axle * k - fz * m, z = q[1] + fz * axle * k + fx * m; if (!(sensors.onRoad(x, z) && sensors.isFree(x, z))) { ok = false; break; } }
      }
      // nobody coming the other way
      for (let s = s1; s <= s1 + oncoming && ok; s += 1) { const { p, dir } = this.at(s); ok = sensors.isFree(p[0] - dir[1] * off, p[1] + dir[0] * off); }
      if (ok) return true;
    }
    this.pass = null;
    return false;
  }

  /** Is there room to back up over the next metres behind the car? */
  private clearBehind(car: CarState, metres: number, sensors: AutoDriveSensors): boolean {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    for (let d = 0.5; d <= metres; d += 0.5) { const b = this.spec.length / 2 + d, x = car.x - fx * b, z = car.z - fz * b; if (!sensors.onRoad(x, z) || !sensors.isFree(x, z)) return false; }
    return true;
  }
  /** Backing up along its lane to give standing traffic room, then giving way; null once that is done. */
  private stepBack(car: CarState, dt: number, sensors: AutoDriveSensors): CarInput | null {
    const b = this.back!;
    const near = this.nearest(car.x, car.z, Math.max(0, b.to - 4), this.s + 2);
    this.s = near.s;
    this.stall = { t: 0, s: this.s };
    if (b.left > 0) {
      b.left -= dt;
      if (this.s > b.to && near.d < 3 && this.clearBehind(car, 1.2, sensors)) {
        // the lane behind it, followed backwards (the same pursuit as forwards, mirrored)
        const look = 5, q = this.at(this.s - look).p, dx = q[0] - car.x, dz = q[1] - car.z;
        const a = this.s < look ? 0 : wrap(Math.atan2(-dx, -dz) - car.yaw);
        const steer = Math.atan((2 * this.spec.wheelBase * Math.sin(a)) / Math.max(1, Math.hypot(dx, dz))) / this.spec.maxSteer;
        return { throttle: car.speed < -1.5 ? 0 : -0.5, steer: Math.max(-1, Math.min(1, steer)) };
      }
      b.left = 0;
    }
    if (car.speed < -0.2) return { throttle: 1, steer: 0 }; // brake out of reverse
    this.activity = 'waiting';
    if ((b.wait -= dt) > 0) return { throttle: 0, steer: 0 };
    this.back = null;
    this.goRound = true;
    return null;
  }

  /** One control step: the input for carPhysics.stepCar. Stopped states brake to rest. */
  update(car: CarState, dt: number, sensors: AutoDriveSensors): CarInput {
    const brake = (): CarInput => ({ throttle: car.speed > 0.2 ? -1 : 0, steer: 0 });
    if (this.status !== 'driving') return brake();
    if (this.back) { this.held.t += dt; const c = this.stepBack(car, dt, sensors); if (c) return c; }
    const near = this.nearest(car.x, car.z, Math.max(0, this.s - 4), this.s + 12);
    this.s = Math.max(this.s, near.s);
    if (this.pass && this.s > this.pass.s1) this.pass = null;
    // distance from the line being driven (the lane, or the passing line)
    const dev = Math.abs(near.d - Math.abs(this.offAt(this.s)));
    const remaining = this.length - this.s;
    // leaving a parking spot or the kerb, the car may start a few metres off its lane: it steers in first
    const slack = this.s < 15 ? 6 : 0;
    if (dev > this.opts.maxDeviation + slack) { this.status = 'off-route'; this.reason = 'The car left the route, so auto drive stopped. You have the wheel.'; return brake(); }
    if (!sensors.onRoad(car.x, car.z)) { this.status = 'off-route'; this.reason = 'The car is off the road, so auto drive stopped. You have the wheel.'; return brake(); }
    if (remaining < 2 && Math.abs(car.speed) < 0.6) { this.status = 'arrived'; this.reason = 'You have arrived.'; return brake(); }

    // speed plan: cruise; slower for bends ahead; stop at the end; keep a gap to obstacles on the line
    const ahead = this.opts.brakeAhead;
    let target = ahead ? this.bendSpeed(car.speed, ahead)
      : Math.min(this.opts.cruise, Math.max(this.opts.junction, Math.sqrt(this.opts.lateralAccel / Math.max(this.curvatureAhead(this.s, 30), 1e-4))));
    target = Math.min(target, Math.sqrt(2 * 2.2 * Math.max(0, remaining - 1)));
    // still settling into the lane (e.g. leaving a turn): hold back until heading and position line up
    const h = this.at(this.s).dir;
    const headingErr = Math.abs(wrap(Math.atan2(h[0], h[1]) - car.yaw));
    const settle = Math.max(0, Math.min(1, 1 - headingErr / 0.35 - dev / 1.2));
    // until it has settled: no faster than `settleSpeed` where set (Auto Drive: at junction speed the pursuit overshoots the
    // lane coming out of a turn into a gentle bend, TRN-13)
    const floor = Math.min(this.opts.junction, this.opts.settleSpeed ?? this.opts.junction);
    target = Math.min(target, floor + (this.opts.cruise - floor) * Math.max(settle, this.pass ? 0.4 : 0));
    if (this.pass) target = Math.min(target, 3); // passing slowly (and close to the line)
    const nose = this.spec.length / 2;
    // how far it looks: the whole range, or as far as it needs to stop from this speed (and to speed up safely)
    const range = ahead ? Math.min(this.opts.sensorRange, Math.max(25, (car.speed * car.speed) / (2 * 3.5) + this.opts.stopGap + 12)) : this.opts.sensorRange;
    let free = range, soft = false;
    for (let d = 0.5; d <= range; d += d < 25 ? 0.5 : 1) {
      const q = this.lineAt(this.s + nose + d);
      if (!sensors.isFree(q[0], q[1])) { free = d; soft = !!sensors.soft?.(q[0], q[1]); break; }
      if (this.s + nose + d >= this.length) break;
    }
    // a red light ahead: the stop line is where it waits (never passed, never a reason to hand back)
    let atSignal = false;
    if (sensors.stopLine) {
      const line = sensors.stopLine(this.lineAt(this.s + nose), this.at(this.s + nose).dir, car.speed, range);
      if (line !== null && line < free + 0.5) { free = Math.max(0, line) + 0.5; atSignal = true; soft = true; }
    }
    // behind something it may have to pass, the car waits further back (room to pull out); behind traffic or
    // at a stop line it closes up as a driver does
    // getting on again: not a standstill
    const hold = this.opts.standstill;
    if (this.s > this.held.s + 3) this.held = { t: 0, s: this.s, backs: 0 };
    const front = this.s + nose;
    const red = () => atSignal || sensors.stopLine?.(this.lineAt(front), this.at(front).dir, car.speed, this.opts.sensorRange) != null;
    if (this.goRound) {
      this.goRound = false;
      if (soft && free >= PULL_OUT && free < 14 && !red() && this.planPass(free, sensors, PASS_ONCOMING)) { this.activity = 'passing'; return { throttle: 0, steer: 0 }; }
    }
    const gap = atSignal ? free - 0.8 : free - (!soft && this.opts.passAfter !== undefined && Number.isFinite(this.opts.passAfter) ? Math.max(this.opts.stopGap, 6) : this.opts.stopGap);
    target = Math.min(target, Math.sqrt(2 * 3.5 * Math.max(0, gap)));
    if (gap <= 0.3) {
      // stopped behind something: wait; pass it once it has stayed put; resume as soon as it clears
      // waiting at a red light, or behind traffic that will move on, is not being blocked
      this.blockedFor = atSignal || (hold && soft) ? 0 : this.blockedFor + dt * (soft ? 1 / 6 : 1); // a minute in a queue is not a blocked road (a taxi has its own rule, below)
      this.activity = atSignal ? 'signal' : 'waiting';
      this.stall = { t: 0, s: this.s }; // waiting is not a stall
      if (hold && soft) {
        // (a red light further up the queue only stops the count: a jam before a light must not last for ever)
        const atRed = red();
        if (!atRed && Math.abs(car.speed) < 0.3) this.held.t += dt;
        const { t, backs } = this.held;
        if (atRed) { /* waiting its turn */ }
        else if (t > hold.giveUp) { this.status = 'blocked'; this.reason = 'The traffic ahead is not moving, so auto drive stopped. You have the wheel.'; return brake(); }
        else if (t > (hold.back[backs] ?? Infinity) && this.clearBehind(car, 3, sensors)) {
          this.held.backs++;
          this.pass = null;
          this.back = { to: Math.max(0, this.s - BACK_UP), left: BACK_TIME, wait: GIVE_WAY };
          this.activity = 'backing';
          return { throttle: -0.5, steer: 0 };
        }
      }
      if (!this.pass && !soft && this.blockedFor > (this.opts.passAfter ?? Infinity) && Math.abs(car.speed) < 0.3 && this.planPass(free, sensors)) { this.blockedFor = 0; this.activity = 'passing'; }
      else if (this.blockedFor > this.opts.blockedTimeout) { this.status = 'blocked'; this.reason = 'The road ahead is blocked, so auto drive stopped. You have the wheel.'; return brake(); }
    } else { this.blockedFor = 0; this.activity = this.pass ? 'passing' : 'cruising'; }
    // no progress for a while without a known obstacle (e.g. a turn too tight for this car): hand back
    if (this.s > this.stall.s + 0.5) this.stall = { t: 0, s: this.s };
    else if ((this.stall.t += dt) > Math.min(this.opts.blockedTimeout, 8)) { this.status = 'blocked'; this.stalled = true; this.reason = "Auto drive can't continue safely here. You have the wheel."; return brake(); }

    // pure pursuit on the driven line
    const look = Math.max(4, Math.min(ahead ? 17 : 11, 3 + Math.abs(car.speed) * 0.7));
    const goal = this.lineAt(Math.min(this.length, this.s + look));
    const dx = goal[0] - car.x, dz = goal[1] - car.z;
    const alpha = wrap(Math.atan2(dx, dz) - car.yaw);
    const Ld = Math.max(1, Math.hypot(dx, dz));
    const delta = Math.atan((2 * this.spec.wheelBase * Math.sin(alpha)) / Ld);
    // positive steer turns right (reduces yaw); alpha > 0 means the goal is to the left
    const steer = Math.max(-1, Math.min(1, -delta / this.spec.maxSteer));
    const err = target - car.speed;
    const throttle = err > 0 ? Math.min(1, err * 0.6) : Math.max(-1, err * 0.8);
    return { throttle, steer };
  }
}
