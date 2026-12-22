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
  /** The car it waits for now: the one ahead in its lane (the player's too), or the traffic car it yields a junction to. */
  waitsFor: string | null;
  /** Backing out of a standoff: to this arc length, then letting the others go first for `wait` seconds. */
  backing: { to: number; wait: number; patience: number } | null;
  /** The standing car across its way that it has backed up for, and how often (a few times at most). */
  gaveWayTo: { id: string; times: number } | null;
  /** The junction it waits for while others use it. */
  wants: string | null;
  /** Cars that drive as one (a motorcade) never yield a junction to each other. */
  group?: string;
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
const BACK_ENOUGH = 5; // metres that clear the way for the others at most crossings
const BACK_MAX = 8, BACK_MIN = 2; // metres it backs up (clear road behind it), and the least worth doing
const BACK_SPEED = 1.5; // m/s
const BACK_WAIT = 6; // seconds it then lets the others go first
const BACK_PATIENCE = 10; // seconds it waits for the queue behind it to make room
const LINKED = 30; // metres: junctions closer together than this are entered only with a claim on all of them
const LINKED_MAX = 40; // metres: not further than this ahead (a route may come back to the same crossing)
const TURN_AFTER = 12; // seconds waiting for a junction after which it is this car's turn, before any that come later
const GIVE_WAY_MAX = 3; // times a car backs up for the same standing car
const GIVE_WAY_TIME = 3.5; // seconds from a junction at which a moving car that is not traffic (the player's) has priority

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

/** Does car `o` wait for car `c`, directly or through others? */
function waitsOn(o: TrafficCar, c: TrafficCar, cars: TrafficCar[]): boolean {
  const seen = new Set<string>();
  for (let id = o.waitsFor; id && !seen.has(id); id = cars.find((x) => x.id === id)?.waitsFor ?? null) { if (id === c.id) return true; seen.add(id); }
  return false;
}

/** The junction as a car comes to it next (a route may pass one twice), or as it last passed it. */
function nextPass(c: TrafficCar, id: string): TrafficJunction | undefined {
  const rear = c.s - c.spec.length / 2;
  let last: TrafficJunction | undefined;
  for (const j of c.junctions) if (j.id === id) { last = j; if (j.s + JUNCTION_CLEAR >= rear) return j; }
  return last;
}

/**
 * Junction rules (unsignalised and signalised alike, after the signal): a car must hold a junction to enter it. It may
 * take it when nobody holds it, or the holders came in the same way (following each other); a car from a minor road also
 * waits while a car on the major road is close to the junction. Released once clear. So that cars never stand in a
 * junction waiting for each other, it goes in only
 *  - with a claim on the junctions close behind it too (the two sides of a dual carriageway): all of them, or none;
 *  - when there is room for it beyond them (not onto the tail of a standing queue, nor past a car standing before them);
 *  - after a car that is not traffic (the player's, a taxi) that is about to cross.
 */
function junctionHold(c: TrafficCar, cars: TrafficCar[], holders: Map<string, Set<TrafficCar>>, obstacles: TrafficObstacle[], queueAt: { s: number; id: string } | null): number | null {
  const front = c.s + c.spec.length / 2, rear = c.s - c.spec.length / 2;
  c.wants = null;
  const holdersOf = (id: string) => { let set = holders.get(id); if (!set) holders.set(id, (set = new Set<TrafficCar>())); return set; };
  const ahead = c.junctions.filter((j) => rear <= j.s + JUNCTION_CLEAR).sort((a, b) => a.s - b.s);
  for (const j of c.junctions) if (rear > j.s + JUNCTION_CLEAR && c.holds.has(j.id) && !ahead.some((a) => a.id === j.id && a.s - front < LINKED)) { c.holds.delete(j.id); holdersOf(j.id).delete(c); }
  for (let n = 0; n < ahead.length; n++) {
    const j = ahead[n];
    if (c.holds.has(j.id) || rear > j.s) continue;
    // it stands in the junction already (it backed up there, or was put there): waiting to go in would keep it there for ever
    if (front > j.s + 1) { c.holds.add(j.id); holdersOf(j.id).add(c); continue; }
    if (front < j.s - JUNCTION_HOLD - 12) break; // not yet near
    // this junction and those linked to it
    const linked = [j];
    for (let k = n + 1; k < ahead.length && ahead[k].s - linked[linked.length - 1].s < LINKED && ahead[k].s - j.s < LINKED_MAX; k++) linked.push(ahead[k]);
    let waitFor: string | null = null, wait = false;
    for (const q of linked) {
      const set = holdersOf(q.id);
      // a holder stopped before the junction for a while (held up by something else) gives it up
      for (const o of [...set]) { const oj = nextPass(o, q.id); if (o !== c && oj && o.stoppedFor > HOLD_GIVE_UP && o.s + o.spec.length / 2 < oj.s - 1) { set.delete(o); o.holds.delete(q.id); } }
      const conflict = [...set].find((o) => o !== c && !(c.group && o.group === c.group) && nextPass(o, q.id)?.entry !== q.entry);
      if (conflict) { waitFor = conflict.id; wait = true; break; }
    }
    // a car that has waited its time goes before those that come after it, from a minor road too
    if (!wait && c.holds.size === 0) {
      const first = cars.find((o) => o !== c && !waitsOn(o, c, cars) && !(c.group && o.group === c.group) && o.reason === 'yield' && o.stoppedFor > TURN_AFTER && o.stoppedFor > c.stoppedFor && o.wants !== null && linked.some((q) => q.id === o.wants && nextPass(o, q.id)?.entry !== q.entry));
      if (first) { waitFor = first.id; wait = true; }
    }
    if (!wait && j.minor && c.stoppedFor < TURN_AFTER) {
      const major = cars.find((o) => o !== c && !(c.group && o.group === c.group) && o.junctions.some((x) => x.id === j.id && !x.minor && x.s - (o.s + o.spec.length / 2) < MAJOR_RADIUS && x.s - (o.s + o.spec.length / 2) > -2 && !o.holds.has(j.id) && o.v > 0.5));
      if (major) { waitFor = major.id; wait = true; }
    }
    if (wait) c.wants = j.id;
    if (!wait && queueAt && queueAt.s < linked[linked.length - 1].s + JUNCTION_CLEAR + c.spec.length) { waitFor = queueAt.id; wait = true; }
    if (!wait) {
      const p = poseAt(c, j.s);
      wait = obstacles.some((o) => {
        if (o.length < 2 || o.keepLane || o.speed < 1) return false;
        const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), dx = p.x - o.x, dz = p.z - o.z, along = dx * fx + dz * fz;
        return fx * p.hx + fz * p.hz < 0.7 && along > -o.length && along < Math.max(8, o.speed * GIVE_WAY_TIME) && Math.abs(dx * fz - dz * fx) < 8;
      });
    }
    if (wait) { c.waitsFor = waitFor; return j.s - JUNCTION_HOLD; }
    for (const q of linked) { c.holds.add(q.id); holdersOf(q.id).add(c); }
  }
  return null;
}

/** Does an obstacle stand the way the car goes at arc length s (the tail of a queue), not across or against it? */
const sameWay = (c: TrafficCar, s: number, o: TrafficObstacle) => { const p = poseAt(c, s); return p.hx * Math.sin(o.yaw) + p.hz * Math.cos(o.yaw) > 0.5; };

/** Clear road (m, at most `max`) behind a car on the line it came by, and what ends it. */
function behind(c: TrafficCar, others: TrafficObstacle[], max: number): { room: number; by: TrafficObstacle | null } {
  const rear = c.s - c.spec.length / 2;
  for (let d = 0.5; d <= max + 1; d += 0.5) {
    if (rear - d < 0) return { room: Math.max(0, d - 1.5), by: null };
    const p = lineAt(c, rear - d);
    const by = others.find((o) => boxDist(p.x, p.z, o) < c.spec.width / 2 + 0.2);
    if (by) return { room: Math.max(0, d - 1.5), by };
  }
  return { room: max, by: null };
}
const roomBehind = (c: TrafficCar, others: TrafficObstacle[], max: number) => behind(c, others, max).room;

/** One step of a car backing out of a standoff; it has given up every junction it has not left, so the others may go through. */
function stepBacking(c: TrafficCar, others: TrafficObstacle[], dt: number, holders: Map<string, Set<TrafficCar>>) {
  const b = c.backing!;
  c.v = 0; c.reason = 'yield'; c.waitsFor = null; c.wants = null; // it lets the others go: not its turn
  c.honk = false; c.heldBy = 0; c.stoppedFor += dt;
  for (const j of c.junctions) if (c.holds.has(j.id)) { c.holds.delete(j.id); holders.get(j.id)?.delete(c); }
  if (c.s > b.to && roomBehind(c, others, 1) > 0.2) c.s = Math.max(b.to, c.s - BACK_SPEED * dt);
  else if (c.s > b.to && (b.patience -= dt) > 0) return; // the car behind it is backing up too
  else { b.to = c.s; if ((b.wait -= dt) <= 0) { c.backing = null; c.stoppedFor = 0; if (c.pass && offsetAt(c, c.s) === 0) c.pass = null; } }
}

/** Does a car stand close behind another on the line it drives itself? */
const follows = (o: TrafficCar, last: TrafficCar) => { const p = trafficPose(last), gap = leaderGap(o, [{ id: last.id, x: p.x, z: p.z, yaw: p.yaw, length: last.spec.length, width: last.spec.width, speed: last.v }]); return !!gap && gap.gap < BACK_MAX; };

/** The queue that would have to back up for a car to do so (itself first), and the clear road (m) behind the last of it. */
function queueBehind(c: TrafficCar, cars: TrafficCar[], obstaclesFor: (c: TrafficCar) => TrafficObstacle[]): { queue: TrafficCar[]; room: number } {
  const queue = [c];
  for (;;) {
    const last = queue[queue.length - 1], { room, by } = behind(last, obstaclesFor(last), BACK_MAX);
    if (room >= BACK_MIN) return { queue, room };
    // the car behind follows it (round a bend too, and whatever it waits for itself), or at least stands the same way
    const next = by ? cars.find((o) => o.id === by.id && !queue.includes(o) && !o.backing && o.v < 0.2 && (o.waitsFor === last.id || follows(o, last) || Math.cos(by.yaw - trafficPose(last).yaw) > 0.7)) : undefined;
    if (!next) return { queue, room: 0 };
    queue.push(next);
  }
}
/** The car, and any queue behind it, backs up and lets the others go first. False when there is no room. */
function backUp(q: { queue: TrafficCar[]; room: number }): boolean {
  if (q.room < BACK_MIN) return false;
  for (const o of q.queue) o.backing = { to: o.s - q.room, wait: BACK_WAIT, patience: BACK_PATIENCE };
  return true;
}

/** The traffic car that stands close before the nose of a standing car that is not traffic (the player's, a taxi). */
function inFrontOf(o: TrafficObstacle, cars: TrafficCar[], poses: TrafficObstacle[]): string | null {
  const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
  for (let d = o.length / 2 + 0.5; d <= o.length / 2 + 6; d += 0.5) {
    const n = poses.findIndex((p) => boxDist(o.x + fx * d, o.z + fz * d, p) < o.width / 2 + 0.2);
    if (n >= 0) return cars[n].id;
  }
  return null;
}

/**
 * Stopped cars that wait for each other in a ring (each ahead of, or holding the junction for, the next; the player's
 * car or a taxi may be one of them) would stay there for ever. The one that needs the fewest others to back up with it
 * does so, as far as clears the way if it can, and lets the rest go first.
 */
function breakStandoff(cars: TrafficCar[], obstaclesFor: (c: TrafficCar) => TrafficObstacle[], poses: TrafficObstacle[], obstacles: TrafficObstacle[]) {
  const next = new Map<string, string | null>();
  for (const c of cars) next.set(c.id, !c.backing && c.stoppedFor > STANDOFF_AFTER ? c.waitsFor : null);
  for (const o of obstacles) if (o.length > 2 && !o.keepLane && o.speed < 0.1 && cars.some((c) => c.waitsFor === o.id)) next.set(o.id, inFrontOf(o, cars, poses));
  const tried = new Set<string>();
  for (const c of cars) {
    const ring: string[] = [];
    let id: string | null | undefined = c.id;
    while (id && !ring.includes(id) && next.get(id)) { ring.push(id); id = next.get(id); }
    if (id !== c.id || ring.length < 2 || tried.has(c.id)) continue;
    ring.forEach((r) => tried.add(r));
    const enough = (q: { room: number }) => (q.room >= BACK_ENOUGH ? 0 : 1);
    const best = cars.filter((r) => ring.includes(r.id)).map((r) => queueBehind(r, cars, obstaclesFor)).filter((q) => q.room >= BACK_MIN)
      .sort((a, b) => enough(a) - enough(b) || a.queue.length - b.queue.length || b.room - a.room)[0];
    if (best) backUp(best); // (a ring with no room anywhere does not keep the others waiting)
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
    const hold = junctionHold(c, cars, holders, env.obstacles, lead?.traffic && lead.v < 1 && sameWay(c, front + lead.gap, lead.o) ? { s: front + lead.gap, id: lead.o.id } : null);
    if (hold !== null && hold - front < gap) { gap = Math.max(0, hold - front); vl = 0; c.reason = 'yield'; }
    else c.waitsFor = c.reason === 'leader' || (c.reason === 'obstacle' && lead!.o.length > 2) ? lead!.o.id : null;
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
    // a car that is not traffic (the player's, a taxi) standing across its way, waiting for it to go: back up and let it by
    // (also from beside it, when it moved while this car was going round it: back the way it came out)
    if (c.reason === 'free' && c.v > 1) c.gaveWayTo = null;
    if (c.heldBy > STANDOFF_AFTER && lead && (c.gaveWayTo?.id !== lead.o.id || c.gaveWayTo.times < GIVE_WAY_MAX) && !lead.o.keepLane && lead.o.length > 2 && lead.o.speed < 0.1 && (c.pass || Math.cos(lead.o.yaw - poses[n].yaw) < 0.85)) {
      if (backUp(queueBehind(c, cars, (o) => [...poses.filter((_, i) => cars[i] !== o), ...env.obstacles]))) c.gaveWayTo = { id: lead.o.id, times: (c.gaveWayTo?.id === lead.o.id ? c.gaveWayTo.times : 0) + 1 };
    }
    if (c.heldBy > HORN_AFTER && c.hornCooldown === 0) { c.honk = true; c.hornCooldown = HORN_COOLDOWN; }
  }
  breakStandoff(cars, (c) => [...poses.filter((_, i) => cars[i] !== c), ...env.obstacles], poses, env.obstacles);
}

/** A new traffic car on a lane path. */
export function makeTrafficCar(id: string, spec: TrafficSpec, lane: XZ[], junctions: TrafficJunction[], cruise: number, v = 0): TrafficCar {
  const { path, cum } = resamplePath(lane);
  return { id, spec, path, cum, junctions, s: spec.length / 2 + 0.5, v, cruise, reason: 'free', heldBy: 0, stoppedFor: 0, holds: new Set(), honk: false, hornCooldown: 0, pass: null, waitsFor: null, backing: null, gaveWayTo: null, wants: null };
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
