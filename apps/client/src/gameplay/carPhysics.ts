/**
 * Arcade car model for drivable vehicles (pure, no three.js; tests/geo/car-physics.test.ts).
 * Kinematic bicycle steering, throttle / brake / reverse, rolling drag, a speed limit suited to
 * city streets, collisions as two circles along the body, and a road boundary: the car only moves
 * where `drivable` allows (road layers, driveways, forecourts).
 *
 *  - Frame-rate stable: a frame is simulated in fixed sub-steps (≤ 1/60 s, up to a quarter second of
 *    real time), so the car covers the same ground at 15 fps as at 60, and cannot pass through a
 *    thin collider between two frames.
 *  - Pedals ease in (keyboard keys are on/off): a tap creeps for parking, holding it pulls hard.
 *    Acceleration is strongest from rest and tapers toward the top speed; braking builds up smoothly.
 *  - Steering eases toward the input at the car's own rate, with less lock and a slower response at speed.
 *  - Collisions cost speed by how square the hit is: a glancing scrape keeps most of it, a head-on hit
 *    stops the car (and a hard one bounces it back a little).
 *  - The road edge: the car slides along it instead of stopping dead, as long as the slide stays on the
 *    road; otherwise it stops there and can still back away. A car already off the road (e.g. placed on
 *    a forecourt edge) may crawl, so it is never stuck.
 */
export interface CarState {
  x: number; z: number; yaw: number; speed: number; steer: number;
  /** Eased pedal position (−1 brake/reverse … 1 throttle); kept between frames. */
  pedal?: number;
  /** In contact with an obstacle last sub-step (hit losses apply once per contact). */
  contact?: boolean;
}
export interface CarSpec { length: number; width: number; wheelBase: number; maxSpeed: number; maxReverse: number; accel: number; brake: number; maxSteer: number; steerRate?: number }
export interface CarInput { throttle: number; steer: number }
export interface CarEnv {
  /** May the car's centre be here? */
  drivable: (x: number, z: number) => boolean;
  /** Push a circle out of colliders; returns true if it was moved. */
  resolve: (p: { x: number; z: number }, radius: number) => boolean;
}
export interface StepResult { collided: boolean; blocked: boolean; slid: boolean }

export const SALOON: CarSpec = { length: 4.4, width: 1.7, wheelBase: 2.65, maxSpeed: 15, maxReverse: 4, accel: 4.5, brake: 10, maxSteer: 0.6 };

const SUB = 1 / 60;
const MAX_FRAME = 0.25;
const PEDAL_RISE = 5; // 1/s: ~0.2 s to full throttle
const PEDAL_FALL = 10; // 1/s: lifting off is quicker
const SLIDE = [0.26, -0.26, 0.52, -0.52]; // rad: headings tried along a kerb (15°, 30°)
const OFF_ROAD_CRAWL = 2.5; // m/s
const SLIDE_TURN = 0.8; // rad/s: how fast a kerb turns a car sliding along it

/** One frame of driving; `dt` is the real frame time. */
export function stepCar(c: CarState, input: CarInput, dt: number, spec: CarSpec, env: CarEnv): StepResult {
  const frame = Math.min(Math.max(dt, 0), MAX_FRAME);
  const n = Math.max(1, Math.ceil(frame / SUB - 1e-9));
  const out: StepResult = { collided: false, blocked: false, slid: false };
  for (let i = 0; i < n; i++) {
    const r = subStep(c, input, frame / n, spec, env);
    out.collided ||= r.collided; out.blocked ||= r.blocked; out.slid ||= r.slid;
  }
  return out;
}

function subStep(c: CarState, input: CarInput, h: number, spec: CarSpec, env: CarEnv): StepResult {
  const want = Math.max(-1, Math.min(1, input.throttle));
  // pedal easing: toward the input, faster on release and when changing direction
  const p0 = c.pedal ?? 0;
  const rate = Math.abs(want) < Math.abs(p0) || want * p0 < 0 ? PEDAL_FALL : PEDAL_RISE;
  const pedal = p0 + Math.max(-rate * h, Math.min(rate * h, want - p0));
  c.pedal = pedal;
  const v = c.speed, vmax = spec.maxSpeed;
  if (pedal > 0.05) {
    if (v < -0.3) c.speed = Math.min(0, v + spec.brake * pedal * h); // braking out of reverse
    else c.speed += spec.accel * pedal * (1.25 - 0.75 * Math.max(0, v) / vmax) * h; // strong from rest, tapering
  } else if (pedal < -0.05) {
    if (v > 0.3) c.speed = Math.max(0, v + spec.brake * pedal * h); // braking never flips direction
    else c.speed += spec.accel * 0.6 * pedal * h; // reverse
  } else c.speed -= Math.sign(v) * Math.min(Math.abs(v), 1.6 * h); // rolling drag
  c.speed = Math.max(-spec.maxReverse, Math.min(vmax, c.speed - c.speed * 0.02 * h));
  // steering: eases toward the input at the car's rate; less lock and a slower response at speed
  const sp = Math.min(1, Math.abs(c.speed) / vmax);
  const target = Math.max(-1, Math.min(1, input.steer)) * spec.maxSteer * (1 - 0.45 * sp);
  c.steer += (target - c.steer) * (1 - Math.exp(-(spec.steerRate ?? 8) * (1 - 0.4 * sp) * h));
  const yawRate = (c.speed / spec.wheelBase) * Math.tan(c.steer);
  const prev = { x: c.x, z: c.z, yaw: c.yaw };
  const wasOnRoad = env.drivable(prev.x, prev.z);
  if (!wasOnRoad) c.speed = Math.max(-OFF_ROAD_CRAWL, Math.min(OFF_ROAD_CRAWL, c.speed));
  c.yaw -= yawRate * h; // yaw: 0 = +z; positive steer (right) turns clockwise seen from above
  c.x += Math.sin(c.yaw) * c.speed * h;
  c.z += Math.cos(c.yaw) * c.speed * h;
  // collisions: overlapping circles along the chassis, pushed out; the loss depends on how square the hit is
  const r = spec.width / 2, off = spec.length / 2 - r;
  let collided = false, px = 0, pz = 0;
  const intervals = Math.max(2, Math.ceil(2 * off / r));
  const sx = Math.sin(c.yaw) * off, sz = Math.cos(c.yaw) * off;
  for (let i = 0; i <= intervals; i++) {
    const k = 1 - 2 * i / intervals;
    const p = { x: c.x + sx * k, z: c.z + sz * k };
    const bx = p.x, bz = p.z;
    if (env.resolve(p, r)) { collided = true; const dx = p.x - bx, dz = p.z - bz; c.x += dx; c.z += dz; px += dx; pz += dz; }
  }
  if (collided) {
    const pl = Math.hypot(px, pz);
    const dir = Math.sign(c.speed || 1);
    // how directly the car drove into the obstacle: 1 head-on, 0 parallel to it
    const square = pl > 1e-6 ? Math.max(0, -(Math.sin(c.yaw) * dir * px + Math.cos(c.yaw) * dir * pz) / pl) : 1;
    if (!c.contact) c.speed = square > 0.85 && Math.abs(c.speed) > 4 ? -c.speed * 0.15 : c.speed * (1 - 0.9 * square);
    c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), 3 * h); // scraping friction while in contact
  }
  c.contact = collided;
  // road boundary: centre and the leading end must stay drivable (a car already off the road may crawl)
  const dirSign = Math.sign(c.speed || 1);
  const ok = (x: number, z: number, yaw: number) => env.drivable(x, z) && env.drivable(x + Math.sin(yaw) * spec.length * 0.45 * dirSign, z + Math.cos(yaw) * spec.length * 0.45 * dirSign);
  if (!wasOnRoad || ok(c.x, c.z, c.yaw)) return { collided, blocked: false, slid: false };
  // slide along the edge: the same distance at a heading turned a little along it
  const dist = Math.hypot(c.x - prev.x, c.z - prev.z) * dirSign;
  for (const a of SLIDE) {
    const yaw = prev.yaw + a * dirSign;
    const x = prev.x + Math.sin(yaw) * dist, z = prev.z + Math.cos(yaw) * dist;
    if (ok(x, z, prev.yaw + (c.yaw - prev.yaw))) {
      c.x = x; c.z = z;
      // the kerb turns the body gently along it (at most SLIDE_TURN rad/s) and scrubs speed
      // (never so far that its leading end leaves the road: it would be held there)
      const turned = c.yaw + Math.sign(a * dirSign) * Math.min(Math.abs(a), SLIDE_TURN * h);
      if (ok(x, z, turned)) c.yaw = turned;
      c.speed *= Math.pow(0.35, h); // ≈ −65 %/s while sliding
      return { collided, blocked: false, slid: true };
    }
  }
  // a car standing with its leading end already over the edge (parked so) may crawl back on, its centre on the road
  if (!ok(prev.x, prev.z, prev.yaw) && env.drivable(c.x, c.z)) {
    c.speed = Math.max(-OFF_ROAD_CRAWL, Math.min(OFF_ROAD_CRAWL, c.speed));
    return { collided, blocked: false, slid: false };
  }
  c.x = prev.x; c.z = prev.z; c.yaw = prev.yaw; c.speed = 0;
  return { collided, blocked: true, slid: false };
}
