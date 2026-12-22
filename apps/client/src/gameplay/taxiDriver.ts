import * as THREE from 'three';
import { physicsWorld } from '../engine/physics/collision';
import { localPlayerMotion } from '../engine/playerMotion';
import { activeLocationId } from '../world/activeLocation';
import { abujaNet, areaAt, fromAbuja, isConnectedArea, playerAbuja, toAbuja, type AreaId } from '../world/link/networkStore';
import { estateYawToAbuja } from '../world/link/abujaLink';
import { vehicleModels } from '../world/vehicles/vehicleAdapter';
import { placementById, type VehiclePlacement } from '../world/vehicles/vehiclePlacements';
import { kerbsideSpot } from './carDelivery';
import { accessPointsWorld, vehicleOccupancy } from './vehicleOccupancy';
import { aiDrive, carMotion, settleOnGround, vehicleDriving } from './vehicleDriving';
import { TAXI_KEY, taxiCar } from './taxiCar';
import { vehicleCarry } from './vehicleCarry';
import { activeLocation } from '../world/activeLocation';
import { boarding, BOARD_MS } from './boarding';

/** A road hand-over between the Abuja areas is under way: progress checks wait for it. */
const inTransit = () => !!vehicleCarry.peek() || activeLocation.get().phase !== 'ready';

type XZ = [number, number];

/**
 * The visible taxi (the approved collection's taxi model, the 1982 Mercedes-Benz W201): dispatched to a
 * kerbside pickup near the player along the road network, waits there, takes the player as a passenger
 * along the planned route (across the Estate Link if needed) and stops at the destination. The trip,
 * fare and refund rules stay in gameplay/taxiTrip.ts (localTransport.ts); this only drives the car.
 * If no taxi can reach the player (no clear spot, no road route), dispatch says so and returns false.
 *
 * The taxi is never seen to appear or vanish: it starts from a spot the player cannot see when there is
 * one, and once it is done it drives off along the road and is only removed out of sight (or far away).
 * Held up on the way (blocked, or pushed off its route), it tries a fresh route once before giving up.
 */
export type TaxiDriverState = 'none' | 'approaching' | 'waiting' | 'riding' | 'arrived' | 'failed';
let st: TaxiDriverState = 'none';
let pickup: { x: number; z: number } | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
let onRideEnd: ((ok: boolean) => void) | null = null;
const clearTimer = () => { if (timer) clearInterval(timer); timer = undefined; };
/** Why the last dispatch found (or did not find) a taxi: counts of rejected stops and sources (diagnostics). */
let lastDispatch: Record<string, number | string> = {};
const why = (k: string) => { lastDispatch[k] = ((lastDispatch[k] as number) ?? 0) + 1; };
/**
 * The stop search: kerbside stops tried (nearest first) and its time budget. One stop is often the only one a
 * taxi can reach facing the right way; when a car stands on it, the next ones must be tried too (a search of 6
 * stops found none at the Wuse II spawn: tests/perf/taxi-dispatch.spec.ts). A failed search is retried later
 * by the booking (localTransport), so the budget keeps a single search from stalling a frame for long. The first
 * search of a booking always tries DISPATCH_FIRST_STOPS stops (as many as before the budget existed: a taxi that
 * can come, comes at once); a resumed one at least one.
 */
export const DISPATCH_STOPS = 16, DISPATCH_BUDGET_MS = 120, DISPATCH_FIRST_STOPS = 6;
/** Stops a resumed search skips: tried this booking, no taxi could reach them (rounded positions). */
const triedStops = new Set<string>();
const stopKey = (sp: { x: number; z: number }) => `${Math.round(sp.x)},${Math.round(sp.z)}`;

/** Lane path (loaded area's world coordinates) of a drive route between two Abuja-frame points (leaving the way `heading` faces, if given). */
function lane(from: XZ, to: XZ, heading?: number): XZ[] | null {
  const net = abujaNet.get();
  const here = activeLocationId();
  if (!net || !isConnectedArea(here)) return null;
  const r = net.route(from[0], from[1], to[0], to[1], 'drive', heading);
  if (!r || r.points.length < 2) return null;
  return net.lanePath(r).map(([X, Z]) => fromAbuja(here, X, Z));
}
/** How far (radians) a heading is from the direction a path starts in. */
function headingErr(pth: XZ[], yaw: number) {
  const k = Math.min(3, pth.length - 1), dx = pth[k][0] - pth[0][0], dz = pth[k][1] - pth[0][1];
  return Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - yaw), Math.cos(Math.atan2(dx, dz) - yaw)));
}
const taxiAbuja = (p: VehiclePlacement): XZ => toAbuja(p.location as AreaId, p.world!.x, p.world!.z);
const taxiYaw = (p: VehiclePlacement) => (p.location === 'abuja-estate' ? estateYawToAbuja(p.world!.yaw) : p.world!.yaw);

const _eye = new THREE.Vector3(), _dir = new THREE.Vector3();
/** Could the player see a car here (within 90 m, no building in between)? */
function inView(x: number, z: number) {
  const me = localPlayerMotion.position;
  const d = Math.hypot(x - me.x, z - me.z);
  if (d > 90) return false;
  _eye.set(me.x, me.y + 1.6, me.z);
  _dir.set(x - me.x, physicsWorld.getGroundHeight(x, z) + 1 - (me.y + 1.6), z - me.z);
  const L = _dir.length();
  return physicsWorld.raycast(_eye, _dir.normalize(), L) >= L - 0.5;
}
/** A fresh route for the taxi from where it is now (leaving the way it faces). */
function rerouteTo(to: XZ): boolean {
  const p = taxiCar.get();
  if (!p?.world) return false;
  const path = lane(taxiAbuja(p), to, taxiYaw(p));
  return !!path && aiDrive.start(TAXI_KEY, path);
}
let retried = false;
let departTimer: ReturnType<typeof setTimeout> | undefined;
/** Watch the ride to its end: arrived, let out near the destination when held up there, or failed. */
function watchRide(to: XZ) {
  clearTimer();
  timer = setInterval(() => {
    if (st !== 'riding' || inTransit()) return;
    const a = aiDrive.status(TAXI_KEY), m = carMotion(TAXI_KEY);
    if (!a) return;
    const atEnd = a.length - a.s < 3 && Math.abs(m?.speed ?? 0) < 0.4;
    if (a.status === 'arrived' || atEnd) { st = 'arrived'; aiDrive.stop(TAXI_KEY); taxiCar.setExitAllowed(true); clearTimer(); onRideEnd?.(true); onRideEnd = null; }
    // held up close to the destination (a parked car at the kerb there): the passenger gets out here
    else if ((a.status === 'blocked' || a.status === 'off-route') && Math.abs(m?.speed ?? 0) < 0.3 && nearTo(to, 40)) { st = 'arrived'; aiDrive.stop(TAXI_KEY); taxiCar.setExitAllowed(true); clearTimer(); onRideEnd?.(true); onRideEnd = null; }
    else if ((a.status === 'blocked' || a.status === 'off-route') && Math.abs(m?.speed ?? 0) < 0.3 && !retried) { retried = true; rerouteTo(to); }
    else if ((a.status === 'blocked' || a.status === 'off-route') && Math.abs(m?.speed ?? 0) < 0.3) { st = 'failed'; taxiCar.setExitAllowed(true); clearTimer(); onRideEnd?.(false); onRideEnd = null; }
  }, 200);
}
/** Is the taxi within d metres of an Abuja-frame point? */
const nearTo = (to: XZ, d: number) => { const p = taxiCar.get(); if (!p?.world) return false; const [X, Z] = taxiAbuja(p); return Math.hypot(X - to[0], Z - to[1]) < d; };

function despawn() {
  clearTimer();
  clearTimeout(departTimer);
  if (vehicleOccupancy.get().occupied?.instanceId === TAXI_KEY) return; // never pull the car from under a passenger
  vehicleDriving.forget(TAXI_KEY);
  physicsWorld.removeDynamic(`fleet_${TAXI_KEY}`);
  taxiCar.set(null);
  st = 'none';
  pickup = null;
}

/**
 * The taxi is done: out of sight it is removed at once; in view it drives off along the road the way it
 * faces and is removed once out of sight, far away, or after a minute.
 */
function leave() {
  clearTimer();
  const p = taxiCar.get();
  if (vehicleOccupancy.get().occupied?.instanceId === TAXI_KEY) return;
  if (!p?.world || !inView(p.world.x, p.world.z)) { despawn(); return; }
  st = 'none';
  pickup = null;
  // somewhere ahead along the roads, out of the player's way
  const spot = kerbsideSpot(p.type, { near: taxiAbuja(p), minDist: 120, maxDist: 260, ignore: [TAXI_KEY] });
  const path = spot ? lane(taxiAbuja(p), toAbuja(spot.districtId as AreaId, spot.x, spot.z), taxiYaw(p)) : null;
  if (path) aiDrive.start(TAXI_KEY, path);
  const t0 = performance.now();
  timer = setInterval(() => {
    const q = taxiCar.get();
    if (!q?.world) { clearTimer(); return; }
    if (vehicleOccupancy.get().occupied?.instanceId === TAXI_KEY) return;
    const me = localPlayerMotion.position;
    if (!inView(q.world.x, q.world.z) || Math.hypot(q.world.x - me.x, q.world.z - me.z) > 120 || performance.now() - t0 > 60_000) despawn();
  }, 500);
}

/** Metres before the drop-off that a skipped ride is put down, to arrive at the kerb in the usual way. */
const SKIP_LEFT_M = 30;
let skipping = false;
export const taxiDriver = {
  state: () => st,
  /** Skipping ahead now (the ride card hides; the screen fades). */
  skipping: () => skipping,
  /**
   * Skip the drive (owner, 22 Dec 2026: "when book a taxi make it i can skip, just to see me in the destination"): the car,
   * with the passenger aboard, is put down on its route just before the drop-off, waits there until the ground around is
   * loaded, then drives the last metres and arrives the usual way (the passenger gets out onto the pavement). The fare was
   * paid once on boarding; skipping charges nothing more. Only within the area the car is in (a ride into the other area
   * crosses the estate's entrance by road).
   */
  canSkip(): boolean {
    if (st !== 'riding' || skipping || inTransit() || vehicleOccupancy.get().occupied?.instanceId !== TAXI_KEY) return false;
    const a = aiDrive.status(TAXI_KEY), path = aiDrive.path(TAXI_KEY);
    return !!a && !!path && a.status === 'driving' && a.length - a.s > SKIP_LEFT_M + 40;
  },
  skip(): boolean {
    if (!taxiDriver.canSkip()) return false;
    const path = aiDrive.path(TAXI_KEY)!;
    // the point SKIP_LEFT_M before the end, and the rest of the path from there
    let left = SKIP_LEFT_M, i = path.length - 1;
    while (i > 0) { const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L >= left) break; left -= L; i--; }
    if (i <= 0) return false;
    const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = 1 - left / L;
    const at: XZ = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const rest: XZ[] = [at, ...path.slice(i)];
    skipping = true;
    aiDrive.stop(TAXI_KEY);
    vehicleDriving.place(TAXI_KEY, at[0], at[1], yaw);
    // the streets there stream in around the passenger (who sits in the car): put the car down again on the loaded ground
    const t0 = performance.now();
    const wait = setInterval(() => {
      const loaded = physicsWorld.isInsideBounds(at[0], at[1], 4);
      if (!loaded && performance.now() - t0 < 8000) return;
      clearInterval(wait);
      vehicleDriving.place(TAXI_KEY, at[0], at[1], yaw);
      aiDrive.start(TAXI_KEY, rest);
      setTimeout(() => { skipping = false; }, 600);
    }, 250);
    return true;
  },
  /** Distance (m) from the taxi to its pickup while it approaches; null otherwise. */
  distanceToPickup(): number | null {
    const p = taxiCar.get();
    if (!p?.world || !pickup || st !== 'approaching') return null;
    return Math.round(Math.hypot(p.world.x - pickup.x, p.world.z - pickup.z));
  },
  /**
   * Send a taxi to the player. False if none can come now (no taxi model, no clear spot, no road route, or
   * the search's time budget ran out). `resume`: carry on a booking's search, skipping the stops already
   * found unreachable (the booking retries every few seconds; localTransport).
   */
  dispatch(dest?: XZ, resume = false): boolean {
    if (!resume) triedStops.clear();
    despawn();
    lastDispatch = {};
    const t0 = performance.now();
    const minStops = resume ? 1 : DISPATCH_FIRST_STOPS;
    const overBudget = () => performance.now() - t0 > DISPATCH_BUDGET_MS && stopTries >= minStops;
    const model = vehicleModels.taxiModel();
    const here = activeLocationId();
    const me = playerAbuja();
    if (!model || !isConnectedArea(here) || !me) { lastDispatch.result = !model ? 'no-model' : !me ? 'no-player' : 'area'; return false; }
    const yawA = (y: number) => (here === 'abuja-estate' ? estateYawToAbuja(y) : y);
    // where it comes from, for a given stop: a kerbside spot further along the roads, out of the player's
    // sight if possible (it is never seen to appear); its route leaves the way it faces (turning round
    // legally if need be) and arrives facing the stop's heading (the ride leaves from there)
    const findFrom = (stop: { x: number; z: number; yaw: number }) => {
      const stopAbuja = toAbuja(here, stop.x, stop.z);
      type Found = { from: { x: number; z: number; yaw: number }; path: XZ[] };
      let hidden: Found | null = null, seen: Found | null = null, tries = 0;
      // one pass, nearest first: the first spot out of sight wins; the first in sight (within 130 m) is kept as a fallback
      kerbsideSpot(model.typeId, {
        minDist: 35, maxDist: 170,
        accept: (sp) => {
          if (++tries > 40) { why('src:tries'); return true; } // enough tried: stop the search
          const pth = lane(toAbuja(here, sp.x, sp.z), stopAbuja, yawA(sp.yaw));
          if (!pth || pth.length < 2 || headingErr(pth, sp.yaw) > 0.6) { why(pth ? 'src:heading' : 'src:no-route'); return false; }
          const L = pth.reduce((d, q, i) => (i ? d + Math.hypot(q[0] - pth[i - 1][0], q[1] - pth[i - 1][1]) : 0), 0);
          if (L < 25 || L > 500) { why('src:length'); return false; }
          // its way to the stop must not run through where the player stands (it would wait for them, blocked)
          const me = localPlayerMotion.position;
          // (the same reach as its sensor: half its width and 0.6 m; the stop itself is 6 m or more from them)
          if (pth.some(([x, z]) => Math.hypot(x - me.x, z - me.z) < model.size.width / 2 + 0.65)) { why('src:through-player'); return false; }
          const n = pth.length - 1, m = Math.max(0, n - 3);
          const endYaw = Math.atan2(pth[n][0] - pth[m][0], pth[n][1] - pth[m][1]);
          if (Math.abs(Math.atan2(Math.sin(endYaw - stop.yaw), Math.cos(endYaw - stop.yaw))) > 0.8) { why('src:end-heading'); return false; }
          if (!inView(sp.x, sp.z)) { hidden = { from: sp, path: pth }; return true; }
          if (!seen && Math.hypot(sp.x - me.x, sp.z - me.z) <= 130) seen = { from: sp, path: pth }; else why('src:in-view');
          return false;
        },
      });
      return (hidden ?? seen) as Found | null;
    };
    // where it stops: a clear kerbside spot close to the player from which the ride can leave the way the
    // taxi faces; the nearest such stop a taxi can reach wins (DISPATCH_STOPS at most, within DISPATCH_BUDGET_MS)
    let found: { from: { x: number; z: number; yaw: number }; path: XZ[] } | null = null, rideTries = 0, stopTries = 0;
    // (on a through road up to 90 m away, the way a taxi waits in front of a car park, else a lane within 40 m)
    const stop = kerbsideSpot(model.typeId, {
      // never on top of the player: the car stops a few metres from where they stand
      minDist: 6, maxDist: 40, throughMaxDist: 90,
      accept: (sp) => {
        if (overBudget()) { lastDispatch.budget = 'out'; return null; }
        // in this area, clear of the hand-over to the other one: walking to its door must never take the player
        // across the Estate Link's gate (that changes area, which ends the booking)
        const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw), L = model.size.length / 2 + 4, W = model.size.width / 2 + 1.5;
        if (![[0, 0], [L, 0], [-L, 0], [0, W], [0, -W]].every(([a, b]) => { const [X, Z] = toAbuja(here, sp.x + fx * a + fz * b, sp.z + fz * a - fx * b); const ar = areaAt(X, Z); return ar === null || ar === here; })) { why('stop:gate'); return false; } // (null: an expansion tile, not the other area)
        // the ride must leave the way the taxi faces (a stop facing a dead end is no use); cheap, so many are tried
        if (triedStops.has(stopKey(sp))) { why('stop:tried-before'); return false; }
        if (dest) { if (++rideTries > DISPATCH_STOPS * 4) { lastDispatch.budget = 'out'; return null; } const pth = lane(toAbuja(here, sp.x, sp.z), dest, yawA(sp.yaw)); if (!pth || pth.length < 2) { why('stop:no-ride-route'); triedStops.add(stopKey(sp)); return false; } }
        if (stopTries >= DISPATCH_STOPS || overBudget()) { lastDispatch.budget = 'out'; return null; }
        stopTries++;
        found = findFrom(sp);
        if (!found) { why('stop:no-source'); triedStops.add(stopKey(sp)); }
        return !!found;
      },
    });
    lastDispatch.ms = Math.round(performance.now() - t0);
    lastDispatch.stops = stopTries;
    // every stop in range tried without the budget running out: start afresh next time (traffic and the player move)
    if (!stop && lastDispatch.budget !== 'out') triedStops.clear();
    if (!stop || !found) { lastDispatch.result = !stop ? 'no-stop' : 'no-source'; return false; }
    lastDispatch.result = 'ok';
    const { from, path } = found as { from: { x: number; z: number; yaw: number }; path: XZ[] };
    const stopAbuja = toAbuja(here, stop.x, stop.z);
    retried = false;
    const p: VehiclePlacement = { key: TAXI_KEY, type: model.typeId, s: 0, u: 0, yaw: 0, kind: 'road', world: { x: from.x, y: physicsWorld.getGroundHeight(from.x, from.z), z: from.z, yaw: from.yaw }, drivable: true, location: here };
    settleOnGround(p, model, 0);
    taxiCar.set(p);
    taxiCar.setExitAllowed(false);
    pickup = { x: stop.x, z: stop.z };
    st = 'approaching';
    // the area registers the placement, usually this frame; then the car drives itself. It can take longer, and
    // the car of the ride before can still be registered: the order is given until this car has it (below)
    const go = path as XZ[];
    const setOff = () => { if (taxiCar.get() === p && placementById(TAXI_KEY) === p) aiDrive.start(TAXI_KEY, go); };
    requestAnimationFrame(setOff);
    clearTimer();
    timer = setInterval(() => {
      if (st !== 'approaching' || inTransit()) return;
      const a = aiDrive.status(TAXI_KEY), m = carMotion(TAXI_KEY);
      if (!a) { setOff(); return; }
      const atEnd = a.length - a.s < 3 && Math.abs(m?.speed ?? 0) < 0.4;
      if (a.status === 'arrived' || atEnd) { st = 'waiting'; aiDrive.stop(TAXI_KEY); }
      else if ((a.status === 'blocked' || a.status === 'off-route') && !retried && Math.abs(m?.speed ?? 0) < 0.3) {
        retried = true;
        rerouteTo(stopAbuja); // one fresh route from where it stands
      } else if (a.status === 'blocked' || a.status === 'off-route') {
        // stopped short: close enough to walk to, it waits there; otherwise it gives up
        const t = taxiCar.get()?.world, me2 = localPlayerMotion.position;
        if (t && Math.hypot(t.x - me2.x, t.z - me2.z) < 40) { st = 'waiting'; pickup = { x: t.x, z: t.z }; }
        else { st = 'failed'; leave(); st = 'failed'; }
      }
    }, 200);
    return true;
  },
  /** The taxi is stopped at the pickup, waiting for the player. */
  atPickup: () => st === 'waiting',
  /** The player stands by one of its passenger doors. */
  nearDoor(): boolean {
    const me = localPlayerMotion.position;
    return accessPointsWorld(TAXI_KEY).some((a) => a.seat !== 'driver' && Math.hypot(a.world.x - me.x, a.world.z - me.z) <= 3);
  },
  /** The passenger door the player will use (nearest accessible rear door, else the nearest passenger door): where to walk to. */
  passengerDoor(): { seat: string; x: number; z: number } | null {
    const me = localPlayerMotion.position;
    const isFree = (x: number, z: number) => {
      const y = physicsWorld.getGroundHeight(x, z);
      return Number.isFinite(y) && physicsWorld.withoutDynamic(`fleet_${TAXI_KEY}`, () => physicsWorld.isSpaceFree(x, y, z, 0.35, 1.8));
    };
    const doors = accessPointsWorld(TAXI_KEY)
      .filter((a) => a.seat !== 'driver')
      .sort((a, b) => {
        const ra = a.seat.startsWith('rear') ? 0 : 1, rb = b.seat.startsWith('rear') ? 0 : 1;
        if (ra !== rb) return ra - rb;
        const fa = isFree(a.world.x, a.world.z) ? 0 : 1, fb = isFree(b.world.x, b.world.z) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        return Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z);
      });
    const d = doors[0];
    return d ? { seat: d.seat, x: d.world.x, z: d.world.z } : null;
  },
  /** Bounding footprint of the stopped taxi for walking around it to the passenger door. */
  taxiBox(): { x: number; z: number; yaw: number; length: number; width: number } | null {
    const p = taxiCar.get(), m = vehicleModels.taxiModel();
    if (!p?.world || !m) return null;
    return { x: p.world.x, z: p.world.z, yaw: p.world.yaw, length: m.collision.length, width: m.collision.width };
  },
  /** Seat the player in the back (the kerb side when it is free to reach). */
  board(): boolean {
    if (st !== 'waiting') return false;
    const seat = taxiDriver.passengerDoor()?.seat;
    if (!seat) return false;
    return vehicleOccupancy.board(TAXI_KEY, seat).ok;
  },
  /** Drive the passenger to an Abuja-frame point; done(true) on arrival, done(false) if it can't finish. */
  ride(to: XZ, done: (ok: boolean) => void): boolean {
    const p = taxiCar.get();
    if (!p?.world) return false;
    const path = lane(taxiAbuja(p), to, taxiYaw(p));
    if (!path) return false;
    st = 'riding';
    onRideEnd = done;
    retried = false;
    clearTimer();
    // the car moves off only once the passenger is seated (the boarding transition is over)
    const go = () => {
      if (st !== 'riding') return;
      if (boarding.entering()) { departTimer = setTimeout(go, 100); return; }
      aiDrive.start(TAXI_KEY, path);
      watchRide(to);
    };
    clearTimeout(departTimer);
    departTimer = setTimeout(go, BOARD_MS);
    return true;
  },
  /** The trip is over or cancelled: once nobody is inside, the taxi leaves. */
  release() {
    taxiCar.setExitAllowed(true);
    clearTimer();
    timer = setInterval(() => {
      if (vehicleOccupancy.get().occupied?.instanceId === TAXI_KEY) return;
      leave();
    }, 1500);
  },
  /** Cancelled before boarding: it drives off (removed out of sight). */
  dismiss: () => leave(),
  /** Gone at once (leaving the area: nobody is there to see it). */
  remove: () => despawn(),
};

/** Heading of the taxi in the Abuja frame (tests). */
export const taxiYawAbuja = () => { const p = taxiCar.get(); return p?.world ? (p.location === 'abuja-estate' ? estateYawToAbuja(p.world.yaw) : p.world.yaw) : null; };

if (import.meta.env?.DEV) (window as unknown as { __taxiDriver: unknown }).__taxiDriver = { ...taxiDriver, pickup: () => pickup, taxiYawAbuja, lastDispatch: () => lastDispatch };
