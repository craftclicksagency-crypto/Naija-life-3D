/**
 * AI traffic (pure, deterministic; tests/geo/traffic.test.ts). Each car follows a right-hand lane path of a
 * planned road route (the same lanes as Auto Drive and the taxi) along its arc length, so it can never leave
 * the road, and its speed comes from the Intelligent Driver Model (IDM: Treiber et al. 2000), the standard
 * car-following model: it accelerates gently toward a desired speed and keeps a time gap to whatever is
 * ahead. "Ahead" is the nearest of:
 *  - another traffic car or any other obstacle (the player, a driven, parked or ride-hailing car) on its lane
 *    ahead, by footprint;
 *  - a stop line at a red light (or amber it can stop for comfortably), from the caller's signals;
 *  - the entry to a junction it must yield at (another car holds it, or a car on the major road is close);
 *  - the end of its path.
 * Desired speed drops for bends ahead (lateral acceleration limit). The caller extends paths, spawns and
 * removes cars, and draws them; this only moves them.
 */
type XZ = [number, number];

export interface TrafficSpec { length: number; width: number; wheelBase: number; maxSteer: number }
export interface TrafficJunction { id: string; s: number; minor: boolean; entry: string }
export interface TrafficCar {
  id: string;
  spec: TrafficSpec;
  /** Lane path (metres, resampled every STEP) and its cumulative arc length. */
  path: XZ[];
  cum: number[];
  /** Junctions along the path (arc length of the junction point). */
  junctions: TrafficJunction[];
  s: number;
  v: number;
  cruise: number;
  /** What limits the car now (HUD, tests). */
  reason: 'free' | 'leader' | 'obstacle' | 'signal' | 'yield' | 'end';
  /** Seconds stopped behind a non-traffic obstacle (horn). */
  heldBy: number;
  /** Seconds stopped for any reason. */
  stoppedFor: number;
  /** Junction ids this car holds. */
  holds: Set<string>;
  /** Set for one step when the car sounds its horn. */
  honk: boolean;
  hornCooldown: number;
  /** Passing a stationary obstacle (a parked or waiting car, a person): offset (m, left of the lane) between s0 and s1, eased in and out. */
  pass: { id: string; s0: number; s1: number; off: number } | null;
  /** The traffic car it waits for now: the one ahead in its lane, or the one it yields a junction to. */
  waitsFor: string | null;
  /** Backing out of a standoff: to this arc length, then letting the others go first for `wait` seconds. */
  backing: { to: number; wait: number } | null;
  /** The standing car across its way that it has already backed up for (once each time it meets one). */
  gaveWayTo: string | null;
}
export interface TrafficObstacle {
  id: string;
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
  speed: number;
  /** Traffic waits behind service vehicles at their stops. */
  keepLane?: boolean;
}
export interface TrafficEnv {
  /** Obstacles other than traffic cars (the player on foot as a small box, driven/parked/ride-hailing cars). */
  obstacles: TrafficObstacle[];
  /** Distance (m) from the car's front to a stop line it must stop at, if any, within `range`. */
  stopLine?: (car: TrafficCar, front: XZ, heading: XZ, range: number) => number | null;
  /** Is this point road a car may drive on (for passing an obstacle)? Without it, cars never pass. */
  drivable?: (x: number, z: number) => boolean;
}

export const IDM = { accel: 1.4, brake: 2.6, minGap: 2.2, headway: 1.3, delta: 4, maxDecel: 7 };
export const LATERAL = 1.6; // m/s², comfortable cornering
export const STEP = 1; // path resolution (m)
const LOOK = 45; // metres scanned ahead
const MARGIN = 0.35; // extra clearance beside a car's body when deciding what is in its lane
export const JUNCTION_HOLD = 7; // stop this far before a junction point it must yield at
const JUNCTION_CLEAR = 7; // released once the rear is this far past it
const MAJOR_RADIUS = 30; // a car on the major road this close to the junction has priority
const HORN_AFTER = 4; // seconds held by a non-traffic obstacle before a short horn
const PASS_AFTER = 2.5; // seconds stopped behind a stationary non-traffic obstacle before passing it
const PASS_EASE = 7; // metres to move out and back in
const PASS_SPEED = 4; // m/s while passing
const PASS_CLEAR = 0.5; // metres kept from the obstacle's side while passing
const HOLD_GIVE_UP = 6; // seconds stopped before a held junction (not in it) before giving it up
const HORN_COOLDOWN = 15;
const STANDOFF_AFTER = 5; // seconds stopped, each waiting for the other, before one of them backs up
const BACK_MAX = 8, BACK_MIN = 2; // metres it backs up (clear road behind it), and the least worth doing
const BACK_SPEED = 1.5; // m/s
const BACK_WAIT = 6; // seconds it then lets the others go first

/** Resample a polyline every `step` metres (keeps the end). */
export function resamplePath(points: XZ[], step = STEP): { path: XZ[]; cum: number[] } {
  const path: XZ[] = [points[0]];
  const cum = [0];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    let t = step - carry;
    while (t <= L) { path.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); cum.push(cum[cum.length - 1] + step); t += step; }
    carry = L - (t - step);
  }
  const last = points[points.length - 1], end = path[path.length - 1];
  const d = Math.hypot(last[0] - end[0], last[1] - end[1]);
  if (d > 1e-3) { path.push(last); cum.push(cum[cum.length - 1] + d); }
  return { path, cum };
}

const clampIdx = (c: TrafficCar, i: number) => Math.max(0, Math.min(c.path.length - 1, i));
/** Point and unit heading on the path at arc length s. */
export function poseAt(c: TrafficCar, s: number): { x: number; z: number; hx: number; hz: number } {
  const L = c.cum[c.cum.length - 1];
  s = Math.max(0, Math.min(L, s));
  let i = Math.min(c.path.length - 2, Math.floor(s / STEP));
  while (i > 0 && c.cum[i] > s) i--;
  while (i < c.path.length - 2 && c.cum[i + 1] < s) i++;
  const a = c.path[i], b = c.path[i + 1] ?? a, seg = (c.cum[i + 1] ?? c.cum[i]) - c.cum[i];
  const f = seg > 1e-6 ? (s - c.cum[i]) / seg : 0;
  // heading from a short chord (smooth through the 1 m vertices)
  const p0 = c.path[clampIdx(c, i - 1)], p1 = c.path[clampIdx(c, i + 2)];
  const hx = p1[0] - p0[0], hz = p1[1] - p0[1], hl = Math.hypot(hx, hz) || 1;
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, hx: hx / hl, hz: hz / hl };
}

/** Curvature (1/m) of the path at arc length s (from the heading change over ±2 m). */
export function curvatureAt(c: TrafficCar, s: number): number {
  const a = poseAt(c, s - 2), b = poseAt(c, s + 2);
  const d = Math.atan2(a.hx * b.hz - a.hz * b.hx, a.hx * b.hx + a.hz * b.hz);
  return d / 4;
}

/** Passing offset (m, left of the lane) at arc length s. */
function offsetAt(c: TrafficCar, s: number): number {
  const p = c.pass;
  if (!p) return 0;
  const t = s < p.s0 ? (s - (p.s0 - PASS_EASE)) / PASS_EASE : s > p.s1 ? 1 - (s - p.s1) / PASS_EASE : 1;
  const u = Math.max(0, Math.min(1, t));
  return p.off * u * u * (3 - 2 * u);
}
/** The line the car drives at arc length s: its lane, or beside it while passing. */
export function lineAt(c: TrafficCar, s: number) {
  const p = poseAt(c, s), o = offsetAt(c, s);
  if (!o) return p;
  // left of travel (x east, z south): (hz, -hx)
  return { x: p.x + p.hz * o, z: p.z - p.hx * o, hx: p.hx, hz: p.hz };
}

/** Signed curvature to steer by (positive turns right, as carPhysics), and the yaw, at the car's position. */
export function trafficPose(c: TrafficCar) {
  const p = lineAt(c, c.s);
  const k = curvatureAt(c, c.s + c.spec.wheelBase / 2);
  // yaw = atan2(x, z) (nose +Z); k > 0 where the yaw decreases along the path: a right turn, positive
  // steer as in carPhysics. Passing, the heading follows the eased offset line.
  // Sample both axles continuously, including on the offset passing line.
  // A fixed chord per path segment made the body snap at each metre marker.
  const half = c.spec.wheelBase / 2;
  const rear = lineAt(c, c.s - half), front = lineAt(c, c.s + half);
  const dx = front.x - rear.x, dz = front.z - rear.z;
  const yaw = dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : Math.atan2(p.hx, p.hz);
  const steer = Math.atan(c.spec.wheelBase * k);
  return { x: p.x, z: p.z, yaw, steer: Math.max(-c.spec.maxSteer, Math.min(c.spec.maxSteer, steer)) };
}

/** Distance from point (px, pz) to an oriented box (centre, yaw, length, width); 0 inside. */
function boxDist(px: number, pz: number, o: { x: number; z: number; yaw: number; length: number; width: number }) {
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
  const dx = px - o.x, dz = pz - o.z;
  const a = Math.abs(dx * fx + dz * fz) - o.length / 2, b = Math.abs(dx * fz - dz * fx) - o.width / 2;
  return Math.hypot(Math.max(0, a), Math.max(0, b));
}

/** Gap (m, front to the first thing in the lane) and its speed, scanning the path ahead. */
function leaderGap(c: TrafficCar, others: TrafficObstacle[]): { gap: number; v: number; traffic: boolean; o: TrafficObstacle } | null {
  const front = c.s + c.spec.length / 2;
  const reach = c.spec.width / 2 + MARGIN;
  const here = poseAt(c, c.s);
  const near = others.filter((o) => Math.hypot(o.x - here.x, o.z - here.z) < LOOK + 6);
  if (!near.length) return null;
  const end = Math.min(c.cum[c.cum.length - 1], front + LOOK);
  for (let s = front; s <= end; s += 0.5) {
    const p = lineAt(c, s);
    for (const o of near) if (boxDist(p.x, p.z, o) < (c.pass?.id === o.id ? PASS_CLEAR + c.spec.width / 2 - 0.05 : reach)) return { gap: s - front, v: Math.max(0, o.speed), traffic: o.id.startsWith('traffic'), o };
  }
  return null;
}

/**
 * Pass a stationary obstacle that is not traffic (a parked or waiting car, a person standing in the lane) on the
 * left: only where the whole manoeuvre (out, alongside, back in) keeps the car on the road and clear of
 * everything else, and nothing is coming on that side for 30 m beyond it. Returns the plan or null (keep waiting).
 */
function planPass(c: TrafficCar, gap: number, o: TrafficObstacle, others: TrafficObstacle[], env: TrafficEnv): TrafficCar['pass'] {
  if (!env.drivable || o.keepLane) return null;
  const front = c.s + c.spec.length / 2;
  // the obstacle's extent along the lane, and how far left of the lane line its left side reaches
  let s0 = Infinity, s1 = -Infinity, left = -Infinity;
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [o.x + (fz * i * o.width) / 2 + (fx * j * o.length) / 2, o.z + (-fx * i * o.width) / 2 + (fz * j * o.length) / 2]);
  for (let s = Math.max(c.s, front + gap - 3); s <= front + gap + 14; s += 0.25) {
    const p = poseAt(c, s);
    for (const [cx, cz] of corners) {
      const along = (cx - p.x) * p.hx + (cz - p.z) * p.hz;
      if (Math.abs(along) < 0.13) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); left = Math.max(left, (cx - p.x) * p.hz - (cz - p.z) * p.hx); }
    }
  }
  if (!Number.isFinite(s0)) { s0 = front + gap; s1 = s0 + o.length; left = o.width / 2; }
  const off = Math.max(0, left + PASS_CLEAR + c.spec.width / 2);
  if (off > 4.5) return null;
  const plan = { id: o.id, s0: s0 - c.spec.length / 2, s1: s1 + c.spec.length / 2, off };
  const L = c.cum[c.cum.length - 1];
  if (plan.s1 + PASS_EASE + c.spec.length > L) return null;
  const test: TrafficCar = { ...c, pass: plan };
  const half = c.spec.width / 2;
  for (let s = c.s; s <= plan.s1 + PASS_EASE + c.spec.length / 2; s += 1) {
    const p = lineAt(test, s);
    // both sides of the car on the road, and nothing else there
    if (!env.drivable(p.x + p.hz * half, p.z - p.hx * half) || !env.drivable(p.x - p.hz * half, p.z + p.hx * half)) return null;
    for (const q of others) if (q.id !== o.id && boxDist(p.x, p.z, q) < half + MARGIN) return null;
  }
  // oncoming: nothing within 30 m beyond the obstacle on the side it passes on
  for (let s = plan.s1; s <= Math.min(L, plan.s1 + 30); s += 2) {
    const p = poseAt(c, s), qx = p.x + p.hz * off, qz = p.z - p.hx * off;
    for (const r of others) if (r.id !== o.id && Math.hypot(r.x - qx, r.z - qz) < 3.5) return null;
  }
  return plan;
}

/** IDM acceleration for speed v toward v0 with a gap to a leader moving at vl (gap = Infinity: free road). */
export function idmAccel(v: number, v0: number, gap: number, vl: number): number {
  const free = 1 - Math.pow(Math.max(0, v) / Math.max(1e-3, v0), IDM.delta);
  if (!Number.isFinite(gap)) return IDM.accel * free;
  const sStar = IDM.minGap + Math.max(0, v * IDM.headway + (v * (v - vl)) / (2 * Math.sqrt(IDM.accel * IDM.brake)));
  return IDM.accel * (free - Math.pow(sStar / Math.max(0.1, gap), 2));
}

/** Desired speed: cruise, slower for the sharpest bend in the next 30 m, stopping at the path's end. */
function desired(c: TrafficCar): number {
  let k = 0;
  for (let d = 0; d <= 30; d += 3) k = Math.max(k, Math.abs(curvatureAt(c, c.s + d)));
  return Math.min(c.cruise, Math.max(2.5, Math.sqrt(LATERAL / Math.max(k, 1e-4))));
}

/**
 * Junction rules (unsignalised and signalised alike, after the signal): a car must hold a junction to enter
 * it. It may take it when nobody holds it, or the holders came in the same way (following each other); a car
 * from a minor road also waits while a car on the major road is close to the junction. Released once clear.
 */
function junctionHold(c: TrafficCar, cars: TrafficCar[], holders: Map<string, Set<TrafficCar>>): number | null {
  const front = c.s + c.spec.length / 2, rear = c.s - c.spec.length / 2;
  let stopAt: number | null = null;
  for (const j of c.junctions) {
    const set = holders.get(j.id) ?? new Set<TrafficCar>();
    holders.set(j.id, set);
    if (c.holds.has(j.id)) {
      if (rear > j.s + JUNCTION_CLEAR) { c.holds.delete(j.id); set.delete(c); }
      continue;
    }
    if (front < j.s - JUNCTION_HOLD - 12 || rear > j.s) continue; // not yet near, or already through
    // a holder stopped before the junction for a while (held up by something else) gives it up
    for (const o of [...set]) { const oj = o.junctions.find((x) => x.id === j.id); if (o !== c && oj && o.stoppedFor > HOLD_GIVE_UP && o.s + o.spec.length / 2 < oj.s - 1) { set.delete(o); o.holds.delete(j.id); } }
    const others = [...set].filter((o) => o !== c);
    const conflict = others.find((o) => o.junctions.find((x) => x.id === j.id)?.entry !== j.entry);
    const major = !j.minor ? undefined : cars.find((o) => o !== c && o.junctions.some((x) => x.id === j.id && !x.minor && x.s - (o.s + o.spec.length / 2) < MAJOR_RADIUS && x.s - (o.s + o.spec.length / 2) > -2 && !o.holds.has(j.id) && o.v > 0.5));
    if (!conflict && !major) { c.holds.add(j.id); set.add(c); continue; }
    stopAt = j.s - JUNCTION_HOLD;
    c.waitsFor = (conflict ?? major)!.id;
    break;
  }
  return stopAt;
}

/** Clear road (m, at most `max`) behind a car on the line it came by. */
function roomBehind(c: TrafficCar, others: TrafficObstacle[], max: number): number {
  const rear = c.s - c.spec.length / 2;
  for (let d = 0.5; d <= max + 1; d += 0.5) {
    if (rear - d < 0) return Math.max(0, d - 1.5);
    const p = lineAt(c, rear - d);
    if (others.some((o) => boxDist(p.x, p.z, o) < c.spec.width / 2 + 0.2)) return Math.max(0, d - 1.5);
  }
  return max;
}

/** One step of a car backing out of a standoff; it has given up the junctions it has not passed. */
function stepBacking(c: TrafficCar, others: TrafficObstacle[], dt: number, holders: Map<string, Set<TrafficCar>>) {
  const b = c.backing!;
  c.v = 0; c.reason = 'yield'; c.waitsFor = null; c.honk = false; c.heldBy = 0; c.stoppedFor += dt;
  for (const j of c.junctions) if (c.holds.has(j.id) && c.s - c.spec.length / 2 < j.s) { c.holds.delete(j.id); holders.get(j.id)?.delete(c); }
  if (c.s > b.to && roomBehind(c, others, 1) > 0.2) c.s = Math.max(b.to, c.s - BACK_SPEED * dt);
  else { b.to = c.s; if ((b.wait -= dt) <= 0) { c.backing = null; c.stoppedFor = 0; } }
}

/**
 * Stopped cars that wait for each other in a ring (each ahead of, or holding the junction for, the next) would stay
 * there for ever. The one with the most clear road behind it backs up and lets the others go first.
 */
function breakStandoff(cars: TrafficCar[], obstaclesFor: (c: TrafficCar) => TrafficObstacle[]) {
  const byId = new Map(cars.map((c) => [c.id, c]));
  for (const c of cars) {
    const ring: TrafficCar[] = [];
    let o: TrafficCar | undefined = c;
    while (o && !ring.includes(o) && !o.backing && o.waitsFor && o.stoppedFor > STANDOFF_AFTER) { ring.push(o); o = byId.get(o.waitsFor); }
    if (o !== c || ring.length < 2) continue;
    const best = ring.map((r) => ({ r, room: roomBehind(r, obstaclesFor(r), BACK_MAX) })).sort((a, b) => b.room - a.room)[0];
    if (best.room >= BACK_MIN) best.r.backing = { to: best.r.s - best.room, wait: BACK_WAIT };
    return;
  }
}

/** Advance all cars by dt seconds. Cars that hold junctions and others are resolved in order (deterministic). */
export function stepTraffic(cars: TrafficCar[], dt: number, env: TrafficEnv, holders: Map<string, Set<TrafficCar>>) {
  // a car stopped for good at the end of its route is a parked car to the others (they may pass it), not a leader to wait for
  const asObstacle = (o: TrafficCar): TrafficObstacle => { const p = trafficPose(o); return { id: o.reason === 'end' && o.v < 0.1 ? `parked:${o.id}` : o.id, x: p.x, z: p.z, yaw: p.yaw, length: o.spec.length, width: o.spec.width, speed: o.v }; };
  const poses = cars.map(asObstacle);
  for (let n = 0; n < cars.length; n++) {
    const c = cars[n];
    const others = [...poses.filter((_, i) => i !== n), ...env.obstacles];
    if (c.backing) { stepBacking(c, others, dt, holders); poses[n] = asObstacle(c); continue; }
    const L = c.cum[c.cum.length - 1];
    const front = c.s + c.spec.length / 2;
    let gap = Infinity, vl = 0;
    c.reason = 'free';
    c.waitsFor = null;
    if (c.pass && c.s - c.spec.length / 2 > c.pass.s1 + PASS_EASE) c.pass = null; // back in its lane
    let lead = leaderGap(c, others);
    // held a while by something that stays put and is not traffic: go round it where the road allows
    if (lead && !lead.traffic && !c.pass && c.v < 0.2 && lead.o.speed < 0.1 && c.heldBy > PASS_AFTER) {
      const plan = planPass(c, lead.gap, lead.o, others, env);
      if (plan) { c.pass = plan; c.heldBy = 0; lead = leaderGap(c, others); }
    }
    if (lead) { gap = lead.gap; vl = lead.v; c.reason = lead.traffic ? 'leader' : 'obstacle'; }
    // the stop line at a red light, the entry to a junction it must yield at, the path's end
    const fp = poseAt(c, front);
    const line = env.stopLine?.(c, [fp.x, fp.z], [fp.hx, fp.hz], LOOK) ?? null;
    if (line !== null && line < gap) { gap = Math.max(0, line); vl = 0; c.reason = 'signal'; }
    const hold = junctionHold(c, cars, holders);
    if (hold !== null && hold - front < gap) { gap = Math.max(0, hold - front); vl = 0; c.reason = 'yield'; }
    else c.waitsFor = c.reason === 'leader' ? lead!.o.id : null;
    const endGap = L - front + IDM.minGap; // stop with the front at the end
    if (endGap < gap) { gap = endGap; vl = 0; if (endGap < 15) c.reason = 'end'; }
    const a = Math.max(-IDM.maxDecel, Math.min(IDM.accel, idmAccel(c.v, c.pass ? Math.min(desired(c), PASS_SPEED) : desired(c), gap, vl)));
    c.v = Math.max(0, c.v + a * dt);
    // never close the last half metre to anything (a hard limit under the model)
    const room = Number.isFinite(gap) ? Math.max(0, gap - 0.5) : Infinity;
    const ds = Math.min(c.v * dt, room);
    if (ds < c.v * dt) c.v = Math.min(c.v, ds / Math.max(dt, 1e-3));
    c.s = Math.min(L, c.s + ds);
    poses[n] = asObstacle(c);
    // horn: held a while by something that is not traffic (the player, a car left in the lane), sparingly
    c.hornCooldown = Math.max(0, c.hornCooldown - dt);
    c.honk = false;
    if (c.v < 0.2) c.stoppedFor += dt; else c.stoppedFor = 0;
    if (c.v < 0.2 && c.reason === 'obstacle') c.heldBy += dt; else c.heldBy = 0;
    // a car that is not traffic (the player's, a taxi) standing across its way, waiting for it to go: back up once and let it by
    if (c.reason === 'free' && c.v > 1) c.gaveWayTo = null;
    if (c.heldBy > STANDOFF_AFTER && !c.pass && lead && c.gaveWayTo !== lead.o.id && !lead.o.keepLane && lead.o.length > 2 && lead.o.speed < 0.1 && Math.abs(Math.sin(lead.o.yaw - poses[n].yaw)) > 0.5) {
      const back = roomBehind(c, others, BACK_MAX);
      if (back >= BACK_MIN) { c.gaveWayTo = lead.o.id; c.backing = { to: c.s - back, wait: BACK_WAIT }; }
    }
    if (c.heldBy > HORN_AFTER && c.hornCooldown === 0) { c.honk = true; c.hornCooldown = HORN_COOLDOWN; }
  }
  breakStandoff(cars, (c) => [...poses.filter((_, i) => cars[i] !== c), ...env.obstacles]);
}

/** A new traffic car on a lane path. */
export function makeTrafficCar(id: string, spec: TrafficSpec, lane: XZ[], junctions: TrafficJunction[], cruise: number, v = 0): TrafficCar {
  const { path, cum } = resamplePath(lane);
  return { id, spec, path, cum, junctions, s: spec.length / 2 + 0.5, v, cruise, reason: 'free', heldBy: 0, stoppedFor: 0, holds: new Set(), honk: false, hornCooldown: 0, pass: null, waitsFor: null, backing: null, gaveWayTo: null };
}

/** Extend a car's path with more lane (it continues seamlessly; arc lengths of what it has stay the same). */
export function extendTrafficCar(c: TrafficCar, more: XZ[], junctions: TrafficJunction[]) {
  if (more.length < 2) return;
  const base = c.cum[c.cum.length - 1];
  const joined = resamplePath([c.path[c.path.length - 1], ...more.slice(Math.hypot(more[0][0] - c.path[c.path.length - 1][0], more[0][1] - c.path[c.path.length - 1][1]) < 0.5 ? 1 : 0)]);
  for (let i = 1; i < joined.path.length; i++) { c.path.push(joined.path[i]); c.cum.push(base + joined.cum[i]); }
  for (const j of junctions) c.junctions.push({ ...j, s: j.s + base });
}

/** Drop the part of the path well behind the car (keeps memory bounded on long drives). */
export function trimTrafficCar(c: TrafficCar, keepBehind = 30) {
  const cut = Math.floor((c.s - keepBehind) / STEP);
  if (cut < 50) return;
  const base = c.cum[cut];
  c.path.splice(0, cut);
  c.cum = c.cum.slice(cut).map((x) => x - base);
  c.s -= base;
  if (c.pass) c.pass = { ...c.pass, s0: c.pass.s0 - base, s1: c.pass.s1 - base };
  if (c.backing) c.backing.to -= base;
  c.junctions = c.junctions.filter((j) => j.s - base > -JUNCTION_CLEAR - c.spec.length).map((j) => ({ ...j, s: j.s - base }));
}

/** Road class ranks (OpenStreetMap highway): a junction approach is minor if another road there ranks higher. */
const RANK: Record<string, number> = { motorway: 6, motorway_link: 5, trunk: 5, trunk_link: 4, primary: 4, primary_link: 3, secondary: 3, secondary_link: 2, tertiary: 2, tertiary_link: 1, unclassified: 1, residential: 1, living_street: 0, service: 0 };
const rankOf = (h: string) => RANK[h] ?? 1;

/**
 * The junctions a lane passes (graph nodes where three or more roads meet), with the lane's arc length there
 * (the same resampling as makeTrafficCar), whether it comes in on the minor road, and the way it comes in
 * (cars coming in the same way may follow each other through).
 */
export function routeJunctions(
  g: { nodes: { x: number; z: number; edges: number[] }[]; edges: { highway: string; from: number; to: number }[] },
  route: { edgeAt: number[] },
  lane: XZ[],
): TrafficJunction[] {
  const { path, cum } = resamplePath(lane);
  const out: TrafficJunction[] = [];
  let from = 0;
  for (let i = 1; i < route.edgeAt.length; i++) {
    const ePrev = route.edgeAt[i - 1], eNext = route.edgeAt[i];
    if (ePrev === eNext) continue;
    const a = g.edges[ePrev], b = g.edges[eNext];
    if (!a || !b) continue;
    const nodeId = [a.from, a.to].find((n) => n === b.from || n === b.to);
    if (nodeId === undefined) continue;
    const n = g.nodes[nodeId];
    if (!n || n.edges.length < 3) continue; // two roads joining end to end: not a junction
    let best = -1, bd = Infinity;
    for (let j = from; j < path.length; j++) {
      const d = Math.hypot(path[j][0] - n.x, path[j][1] - n.z);
      if (d < bd) { bd = d; best = j; }
      else if (bd < 12 && d > bd + 20) break;
    }
    if (best < 0 || bd > 12) continue;
    from = best;
    const p0 = path[Math.max(0, best - 3)], p1 = path[best];
    const entry = `${ePrev}:${Math.round(Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) / (Math.PI / 4))}`;
    const minor = n.edges.some((e) => e !== ePrev && rankOf(g.edges[e]?.highway ?? '') > rankOf(a.highway));
    if (!out.some((j) => j.id === `n${nodeId}` && Math.abs(j.s - cum[best]) < 5)) out.push({ id: `n${nodeId}`, s: cum[best], minor, entry });
  }
  return out;
}
