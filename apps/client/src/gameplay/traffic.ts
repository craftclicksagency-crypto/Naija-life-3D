import * as THREE from 'three';
import { physicsWorld } from '../engine/physics/collision';
import { localPlayerMotion } from '../engine/playerMotion';
import { startHorn, stopHorn } from '../engine/audio/horn';
import { activeLocation, activeLocationId } from '../world/activeLocation';
import { abujaNet, fromAbuja, isConnectedArea, toAbuja } from '../world/link/networkStore';
import { ESTATE_STREET_ID, LINK_ROAD_ID, estateStreetLine } from '../world/link/abujaNetwork';
import { T, dE, estateYawToAbuja } from '../world/link/abujaLink';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { footprint } from '../world/vehicles/vehicleFootprint';
import { dynamicPlacementList, registerDynamicPlacement, type VehiclePlacement } from '../world/vehicles/vehiclePlacements';
import { carMotion, externalMotion, isDrivable, settleOnGround } from './vehicleDriving';
import { vehicleOccupancy } from './vehicleOccupancy';
import { signalsWorld } from './signalsWorld';
import { ambientAgent, finishedLane } from './trafficLifecycle';
import { activeCrossingPedestrians } from './streetNpcs';
import { extendTrafficCar, makeTrafficCar, routeJunctions, stepTraffic, trafficPose, trimTrafficCar, type TrafficCar, type TrafficObstacle } from './trafficCore';

/**
 * AI traffic in Wuse II and its loaded expansion tiles (the movement rules are in trafficCore.ts).
 *
 *  - Cars: the approved collection's cars whose licences are verified (assets/licences/vehicles.json), never
 *    the Century or Supra (unresolved), drawn at the collection's levels of detail with a seated driver nearby.
 *  - Spawn: on a lane of a through road (not a service lane or car park aisle), 70–230 m from the player and
 *    out of their sight when closer than 150 m, clear of every other car and the player; so a car is never
 *    seen to appear, and never in front of the player.
 *  - Route: a planned road route (right-hand lanes, leaving the way the car faces), extended before it ends.
 *  - Remove: out of sight and over 280 m away (or over 380 m in any case), or stuck out of sight: never seen
 *    to vanish nearby.
 *  - It is an obstacle for everything else (a moving-car collider): the player on foot, the player's car, Auto
 *    Drive and the ride-hailing car, which wait behind it and never pass it (gameplay/autoDrive.ts `soft`).
 *  - Density: a small number (6 on desktop, 4 on touch devices), lowered while the frame rate is poor and
 *    raised again when it recovers. Not saved: traffic is made afresh around the player.
 */
type XZ = [number, number];
const TYPES = ['w201_1982', 'gr_corolla_2023', 'm3_e36', 'firebird_1970'];
const SPAWN_MIN = 70, SPAWN_MAX = 230, HIDDEN_WITHIN = 150, DESPAWN = 280, HARD_DESPAWN = 380;
const CLEAR = 14; // metres from any other car or the player at spawn
const EXTEND_WHEN = 90; // metres of path left
const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const BASE_TARGET = touch ? 6 : 10;
const MIN_TARGET = 2;
const ESTATE_BASE_TARGET = touch ? 3 : 4;
const ESTATE_MIN_TARGET = 1;
const baseTargetFor = (loc = activeLocationId()) => (loc === 'abuja-estate' ? ESTATE_BASE_TARGET : BASE_TARGET);
const minTargetFor = (loc = activeLocationId()) => (loc === 'abuja-estate' ? ESTATE_MIN_TARGET : MIN_TARGET);

interface Live { car: TrafficCar; p: VehiclePlacement; type: string; pitch: number; retries: number; cooldown: number; off: () => void }
let live: Live[] = [];
/** The carriageway (asphalt) of the loaded area and tiles: where a traffic car may pull out to pass something. */
const carriageways = new Map<string, (x: number, z: number) => boolean>();
const onCarriageway = (x: number, z: number) => { for (const f of carriageways.values()) if (f(x, z)) return true; return false; };
let target = BASE_TARGET;
let customTarget: number | null = null;
let lastArea = '';
let enabled = true;
let frozen = false; // diagnostics: hold every car where it is
let seq = 0;
let version = 0;
const holders = new Map<string, Set<TrafficCar>>();
const listeners = new Set<() => void>();
const changed = () => { version++; listeners.forEach((l) => l()); };

// a fixed-seed generator: the same choices every run (reproducible tests and diagnostics)
let seed = 0x9e3779b9;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const _eye = new THREE.Vector3(), _dir = new THREE.Vector3();
/** Could the player see a car here (within 150 m, no building in between)? */
function inView(x: number, z: number, within = HIDDEN_WITHIN) {
  const me = localPlayerMotion.position;
  if (Math.hypot(x - me.x, z - me.z) > within) return false;
  _eye.set(me.x, me.y + 1.6, me.z);
  _dir.set(x - me.x, physicsWorld.getGroundHeight(x, z) + 1 - (me.y + 1.6), z - me.z);
  const L = _dir.length();
  return physicsWorld.raycast(_eye, _dir.normalize(), L) >= L - 0.5;
}

const isThrough = (e: { highway: string; widthM: number }) => e.widthM >= 4.5 && !['service', 'footway', 'path', 'pedestrian', 'track', 'steps', 'cycleway', 'living_street'].includes(e.highway);

/** A road route's lane from a point and heading to a destination in the loaded area's world coordinates. */
function laneFrom(x: number, z: number, yaw: number, tries = 6, near = 200): { lane: XZ[]; junctions: ReturnType<typeof routeJunctions> } | null {
  const net = abujaNet.get();
  if (!net) return null;
  const here = activeLocationId();
  if (here === 'abuja-estate') {
    const [ax, az] = toAbuja('abuja-estate', x, z);
    const aYaw = estateYawToAbuja(yaw);
    const streetEnd = estateStreetLine().at(-1)!;
    const linkEnd: XZ = [T[0] + dE[0] * 14, T[1] + dE[1] * 14];
    for (const [tx, tz] of [streetEnd, linkEnd]) {
      if (Math.hypot(tx - ax, tz - az) < 55) continue;
      const r = net.route(ax, az, tx, tz, 'drive', aYaw);
      if (!r || r.length < 55) continue;
      const abujaLane = net.lanePath(r);
      const lane = abujaLane.map(([X, Z]) => fromAbuja('abuja-estate', X, Z));
      if (lane.length < 2 || Math.hypot(lane[0][0] - x, lane[0][1] - z) > 5) continue;
      if (!lane.every(([lx, lz]) => isDrivable(lx, lz))) continue;
      return { lane, junctions: routeJunctions(net.graph, r, abujaLane) };
    }
    return null;
  }
  const nodes = net.graph.nodes;
  for (let k = 0; k < tries; k++) {
    const n = nodes[Math.floor(rand() * nodes.length)];
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < near || d > 900 || !n.edges.some((e) => isThrough(net.graph.edges[e]))) continue;
    if (!isDrivable(n.x, n.z)) continue; // a place in the loaded area
    const r = net.route(x, z, n.x, n.z, 'drive', yaw);
    if (!r || r.length < 120) continue;
    const lane = net.lanePath(r);
    if (lane.length < 2 || Math.hypot(lane[0][0] - x, lane[0][1] - z) > 5) continue;
    if (!lane.every(([lx, lz]) => isDrivable(lx, lz))) continue;
    return { lane, junctions: routeJunctions(net.graph, r, lane) };
  }
  return null;
}

/** Everything a traffic car must not drive into, other than traffic: the player on foot, and other cars. */
function obstacles(): TrafficObstacle[] {
  const out: TrafficObstacle[] = [];
  const occ = vehicleOccupancy.get().occupied;
  const me = localPlayerMotion.position;
  if (!occ) out.push({ id: 'player', x: me.x, z: me.z, yaw: 0, length: 0.8, width: 0.8, speed: Math.hypot(localPlayerMotion.velocity.x, localPlayerMotion.velocity.z) });
  const here = activeLocationId();
  for (const ped of activeCrossingPedestrians(here)) {
    out.push({ id: ped.id, x: ped.x, z: ped.z, yaw: 0, length: 0.9, width: 0.9, speed: ped.speed });
  }
  for (const p of dynamicPlacementList()) {
    if (!p.world || p.location !== here || p.key.startsWith('traffic_')) continue;
    if (p.key.startsWith('street-') && occ?.instanceId !== p.key) continue;
    const f = fleetSpecOf(p.type);
    if (!f) continue;
    out.push({ id: p.key, x: p.world.x, z: p.world.z, yaw: p.world.yaw, length: f.collision.length, width: f.collision.width, speed: Math.abs(carMotion(p.key)?.speed ?? 0) });
  }
  return out;
}

/** Is anything (traffic, a car, the player) within d of a point? */
function crowded(x: number, z: number, d: number) {
  const me = localPlayerMotion.position;
  if (Math.hypot(me.x - x, me.z - z) < d) return true;
  if (live.some((l) => Math.hypot(l.p.world!.x - x, l.p.world!.z - z) < d)) return true;
  const occId = vehicleOccupancy.get().occupied?.instanceId;
  return dynamicPlacementList().some((p) => p.world && (!p.key.startsWith('street-') || occId === p.key) && Math.hypot(p.world.x - x, p.world.z - z) < d);
}

/** Create a traffic car on a planned lane (spawnOne after its checks; tests directly). */
function create(lane: XZ[], junctions: ReturnType<typeof routeJunctions>, type: string, cruise: number, v: number): Live | null {
  const spec = fleetSpecOf(type);
  if (!spec) return null;
  const car = makeTrafficCar(`traffic_${++seq}`, { length: spec.collision.length, width: spec.collision.width, wheelBase: spec.wheelBase, maxSteer: spec.driving.maxSteer }, lane, junctions, cruise, v);
  const pose = trafficPose(car);
  const p: VehiclePlacement = { key: car.id, type, s: 0, u: 0, yaw: 0, kind: 'road', world: { x: pose.x, y: physicsWorld.getGroundHeight(pose.x, pose.z), z: pose.z, yaw: pose.yaw }, drivable: false, location: activeLocationId() };
  settleOnGround(p, spec, 0);
  const off = registerDynamicPlacement(p);
  const l: Live = { car, p, type, pitch: 0, retries: 0, cooldown: 0, off };
  live.push(l);
  return l;
}

function spawnOne(): boolean {
  const net = abujaNet.get();
  const here = activeLocationId();
  if (!net || !isConnectedArea(here)) return false;
  const isEstate = here === 'abuja-estate';
  const me = localPlayerMotion.position;
  const edges = isEstate
    ? net.graph.edges.filter((e) => e.osmId === ESTATE_STREET_ID || e.osmId === LINK_ROAD_ID)
    : net.graph.edges.filter(isThrough);
  if (!edges.length) return false;
  const minD = isEstate ? 45 : SPAWN_MIN;
  const maxD = isEstate ? 180 : SPAWN_MAX;
  const hideD = isEstate ? 55 : HIDDEN_WITHIN;
  for (let tries = 0; tries < 10; tries++) {
    const e = edges[Math.floor(rand() * edges.length)];
    const i = Math.floor(rand() * Math.max(1, e.points.length - 1));
    const aAbuja = e.points[i], bAbuja = e.points[Math.min(e.points.length - 1, i + 1)];
    const a = fromAbuja(here, aAbuja[0], aAbuja[1]), b = fromAbuja(here, bAbuja[0], bAbuja[1]);
    const f = rand();
    const cx = a[0] + (b[0] - a[0]) * f, cz = a[1] + (b[1] - a[1]) * f;
    const d = Math.hypot(cx - me.x, cz - me.z);
    if (d < minD || d > maxD) continue;
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    if (L < 1e-3) continue;
    dx /= L; dz /= L;
    if (!e.oneway && rand() < 0.5) { dx = -dx; dz = -dz; }
    const side = e.oneway ? 0 : e.widthM / 4;
    const x = cx - dz * side, z = cz + dx * side; // right of travel (x east, z south)
    if (!isDrivable(x, z) || crowded(x, z, CLEAR) || inView(x, z, hideD)) continue;
    const yaw = Math.atan2(dx, dz);
    const plan = laneFrom(x, z, yaw);
    if (!plan) continue;
    const [sx, sz] = plan.lane[0];
    if (!isDrivable(sx, sz) || crowded(sx, sz, CLEAR) || inView(sx, sz, hideD)) continue;
    if (!isEstate && !plan.lane.slice(0, 12).every(([lx, lz]) => Math.hypot(lx - me.x, lz - me.z) >= 68)) continue;
    const type = TYPES[Math.floor(rand() * TYPES.length)];
    const cruise = (isEstate ? 6.5 : 8) + rand() * (isEstate ? 2.0 : 2.5); // 23–31 km/h in estate, 29–38 km/h in Wuse II
    if (create(plan.lane, plan.junctions, type, cruise, cruise * 0.6)) return true;
  }
  return false;
}

/** Immediately seed initial moving AI traffic cars across nearby streets when an area first starts with 0 cars. */
function seedInitialTraffic(): boolean {
  const net = abujaNet.get();
  const here = activeLocationId();
  if (!net || !isConnectedArea(here)) return false;
  const isEstate = here === 'abuja-estate';
  const me = localPlayerMotion.position;
  const edges = isEstate
    ? net.graph.edges.filter((e) => e.osmId === ESTATE_STREET_ID || e.osmId === LINK_ROAD_ID)
    : net.graph.edges.filter(isThrough);
  if (!edges.length) return false;
  const want = Math.min(target, isEstate ? 2 : 4);
  const minD = isEstate ? 50 : 88;
  const maxD = isEstate ? 165 : 185;
  let added = 0;
  for (let tries = 0; tries < 45 && added < want; tries++) {
    const e = edges[Math.floor(rand() * edges.length)];
    const i = Math.floor(rand() * Math.max(1, e.points.length - 1));
    const aAbuja = e.points[i], bAbuja = e.points[Math.min(e.points.length - 1, i + 1)];
    const a = fromAbuja(here, aAbuja[0], aAbuja[1]), b = fromAbuja(here, bAbuja[0], bAbuja[1]);
    const f = rand();
    const cx = a[0] + (b[0] - a[0]) * f, cz = a[1] + (b[1] - a[1]) * f;
    const d = Math.hypot(cx - me.x, cz - me.z);
    if (d < minD || d > maxD) continue;
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    if (L < 1e-3) continue;
    dx /= L; dz /= L;
    if (!e.oneway && rand() < 0.5) { dx = -dx; dz = -dz; }
    const side = e.oneway ? 0 : e.widthM / 4;
    const x = cx - dz * side, z = cz + dx * side;
    if (!isDrivable(x, z) || crowded(x, z, CLEAR + 4)) continue;
    const yaw = Math.atan2(dx, dz);
    const plan = laneFrom(x, z, yaw);
    if (!plan) continue;
    const [sx, sz] = plan.lane[0];
    if (!isDrivable(sx, sz) || crowded(sx, sz, CLEAR + 4)) continue;
    // Keep seeded Wuse II cars >= 75m from spawn over their initial 25 lane points so they remain >= 60m when first sampled
    if (!isEstate && !plan.lane.slice(0, 25).every(([lx, lz]) => Math.hypot(lx - me.x, lz - me.z) >= 75)) continue;
    const type = TYPES[(added + Math.floor(rand() * TYPES.length)) % TYPES.length];
    const cruise = (isEstate ? 6.8 : 8.2) + rand() * (isEstate ? 1.8 : 2.2);
    if (create(plan.lane, plan.junctions, type, cruise, cruise * 0.85)) added++;
  }
  return added > 0;
}

function remove(l: Live) {
  l.off();
  physicsWorld.removeDynamic(`fleet_${l.p.key}`);
  externalMotion.delete(l.p.key);
  stopHorn(l.p.key);
  for (const j of l.car.holds) holders.get(j)?.delete(l.car);
}

let spawnT = 0, checkT = 0, emaDt = 1 / 60, rateT = 0;
export const traffic = {
  /** One frame (called by TrafficLayer in Wuse II and Abuja Estate). */
  step(dt: number) {
    const here = activeLocationId();
    if (here !== lastArea) {
      if (live.length) traffic.clear();
      lastArea = here;
      if (customTarget === null) target = baseTargetFor(here);
    }
    if (!enabled || !isConnectedArea(here) || activeLocation.get().phase !== 'ready' || !abujaNet.get()) { if (live.length) traffic.clear(); return; }
    const h = Math.min(dt, 0.1);
    // density follows the frame rate: fewer cars while it is poor (below ~30 fps), back up when it recovers
    emaDt += (dt - emaDt) * 0.03;
    if ((rateT += dt) > 3 && customTarget === null) {
      rateT = 0;
      const minT = minTargetFor(here), maxT = baseTargetFor(here);
      if (emaDt > 1 / 30 && target > minT) target--;
      else if (emaDt < 1 / 45 && target < maxT) target++;
    }
    if (live.length && !frozen) {
      stepTraffic(live.map((l) => l.car), h, { obstacles: obstacles(), drivable: onCarriageway, stopLine: (c, front, heading, range) => signalsWorld.stopLineAhead(front, heading, c.v, range) }, holders);
      for (const l of live) {
        const pose = trafficPose(l.car), w = l.p.world!;
        w.x = pose.x; w.z = pose.z; w.yaw = pose.yaw;
        const spec = fleetSpecOf(l.type);
        settleOnGround(l.p, spec, h);
        externalMotion.set(l.p.key, { speed: l.car.v, steer: pose.steer, maxSteer: l.car.spec.maxSteer });
        if (spec) physicsWorld.setDynamicPolygon(`fleet_${l.p.key}`, footprint(w.x, w.z, w.yaw, spec.collision.length, spec.collision.width), w.y - 1, w.y + spec.collision.height, l.car.reason === 'end' && l.car.v < 0.1 ? 'Car' : 'Traffic'); // stopped for good at its route's end: a parked car others may pass
        if (l.car.honk) startHorn(l.p.key, w.x, w.y + 0.8, w.z, { ai: true, pattern: [0.22, 0.12, 0.32], pitch: 0.92 + (Number(l.p.key.split('_')[1]) % 5) * 0.04 });
        // more road before this route ends
        const left = l.car.cum[l.car.cum.length - 1] - l.car.s;
        l.cooldown = Math.max(0,l.cooldown-h);
        if (left < EXTEND_WHEN && l.retries < 4 && !l.cooldown) {
          const end = l.car.path[l.car.path.length - 1], prev = l.car.path[Math.max(0, l.car.path.length - 4)];
          // a route on from where this one ends (tried hard: a car that runs out of route stops in its lane)
          const more = laneFrom(end[0], end[1], Math.atan2(end[0] - prev[0], end[1] - prev[1]), 24, 80);
          if (more && Math.hypot(more.lane[0][0]-end[0],more.lane[0][1]-end[1]) < 0.5) {
            extendTrafficCar(l.car, more.lane, more.junctions);
            trimTrafficCar(l.car);
            l.retries = 0;
          } else l.cooldown = 2 ** l.retries++;
        }
      }
    }
    // spawn and remove (a few times a second)
    if ((checkT += dt) > 0.5) {
      checkT = 0;
      const me = localPlayerMotion.position;
      const keep: Live[] = [];
      for (const l of live) {
        const w = l.p.world!, d = Math.hypot(w.x - me.x, w.z - me.z);
        const ambient = ambientAgent(l.p.key,l.p.kind,l.p.drivable,vehicleOccupancy.get().occupied?.instanceId);
        const ended = finishedLane(l.car) && l.retries >= 4 && !frozen;
        const hidden = !inView(w.x,w.z,DESPAWN);
        // Do not evict a queue for waiting at a light, junction or pickup.
        // An exhausted, empty ambient agent retires instead of parking in-lane.
        const gone = ambient && (d > HARD_DESPAWN || (hidden && d > DESPAWN)
          || (ended && (hidden || l.car.stoppedFor > 12)));
        if (gone) remove(l); else keep.push(l);
      }
      if (keep.length !== live.length) { live = keep; changed(); }
    }
    if (live.length === 0 && target > 0 && !frozen) {
      if (seedInitialTraffic()) changed();
    }
    if ((spawnT += dt) > 0.8 && live.length < target) {
      spawnT = 0;
      if (spawnOne()) changed();
    }
  },
  /** Register the carriageway of an area or tile (by source); returns the unregister function. */
  setCarriageway(source: string, fn: (x: number, z: number) => boolean) { carriageways.set(source, fn); return () => { if (carriageways.get(source) === fn) carriageways.delete(source); }; },
  /** All traffic gone (leaving the area, tests). */
  clear() { for (const l of live) remove(l); live = []; holders.clear(); changed(); },
  setEnabled(v: boolean) { enabled = v; if (!v) traffic.clear(); },
  /** Placements of the traffic cars now (drawn by world/vehicles/TrafficLayer.tsx). */
  placements: () => live.map((l) => l.p),
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  version: () => version,
  /** Diagnostics and tests. */
  state: () => ({ target, enabled, cars: live.map((l) => ({ id: l.p.key, type: l.type, x: l.p.world!.x, z: l.p.world!.z, yaw: l.p.world!.yaw, v: l.car.v, reason: l.car.reason, s: l.car.s, holds: [...l.car.holds] })) }),
  /**
   * TEST SETUP ONLY: a traffic car on the lane from (x, z) heading `yaw` (e.g. on a signal's approach),
   * without the out-of-sight and distance checks a normal spawn makes. Returns its id, or null.
   */
  spawnForTest(x: number, z: number, yaw: number, type = TYPES[0], speed = 6): string | null {
    for (const l of [...live]) {
      if (Math.hypot(l.p.world!.x - x, l.p.world!.z - z) < 55) {
        remove(l);
        live = live.filter((item) => item !== l);
      }
    }
    const plan = laneFrom(x, z, yaw);
    const l = plan && create(plan.lane, plan.junctions, type, 9, speed);
    if (l) changed();
    return l ? l.p.key : null;
  },
  /** Diagnostics only: hold the cars where they are (screenshots). */
  setFrozen(v: boolean) { frozen = v; },
  setTarget(n: number) { customTarget = target = Math.max(0, Math.min(10, Math.round(n))); },
};

if (import.meta.env?.DEV) (window as unknown as { __traffic: unknown }).__traffic = traffic;
