import { useSyncExternalStore } from 'react';
import { driveMinutes, taxiQuote, walkMinutes, type Destination } from '@naija-life/shared';
import { navigation } from '../world/navigation';
import { waypoint } from '../world/waypoint';
import { activeLocationId } from '../world/activeLocation';
import { physicsWorld } from '../engine/physics/collision';
import { playerPlacement } from '../engine/playerPlacement';
import { localPlayerMotion } from '../engine/playerMotion';
import { playerEvents } from '../engine/playerEvents';
import { abujaNet, areaAt, fromAbuja, isConnectedArea, playerAbuja, toAbuja, type AreaId } from '../world/link/networkStore';
import { estateSUToAbuja } from '../world/link/abujaNetwork';
import { abujaYawToEstate, estateYawToAbuja } from '../world/link/abujaLink';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { planAutoDrive, pullOver } from './autoDrivePlan';
import { ESTATE_ZEBRAS, crossingsWorld, endClearOfCrossings, type Crossing } from './crossingStops';
import { economy } from './demoEconomy';
import { quoteTrip, taxi, type TaxiTripState, type TaxiWallet } from './taxiTrip';
import { vehicleOwnership } from './vehicleOwnership';
import { autoDrive, carSpecOf, isDrivable } from './vehicleDriving';
import { vehicleOccupancy } from './vehicleOccupancy';
import { taxiDriver } from './taxiDriver';
import { autoWalk } from './autoWalk';
import { cameraMode } from '../engine/camera/cameraMode';
import { vehicleModels } from '../world/vehicles/vehicleAdapter';
import type { Availability } from './vehicleOwnershipCore';

type XZ = [number, number];
type RouteLike = { points: XZ[]; length: number; streets: (string | null)[]; edgeAt?: number[] };

/**
 * Local journeys on the connected Abuja road network (world/link/abujaNetwork.ts): Abuja Estate and
 * Wuse II are joined by the Estate Link, so a journey can start in one and end in the other. Walking
 * (route guidance), taxi (fare shown first, paid on boarding, refunded if the ride cannot finish)
 * and the player's own car. Routes and markers are in the shared Abuja frame. There is no fee for
 * moving between Abuja areas: a taxi fare pays for the ride.
 *
 * A ride is always a visible taxi (taxiDriver: the W201 with its driver): nothing is charged until the
 * player sits in it. If no taxi can come, the booking keeps looking for a while, then is cancelled for
 * free; there is no ride without a car. My Car
 * (drive yourself / auto drive) needs an owned car whose model is installed: until then it is shown
 * as unavailable, never simulated.
 */
export interface JourneyOptions {
  dest: Destination;
  /** Destination area and position in the Abuja frame. */
  to: { area: AreaId; x: number; z: number };
  walk: { ok: true; route: RouteLike; minutes: number } | { ok: false; reason: string };
  taxi: { ok: true; route: RouteLike; fare: number; minutes: number } | { ok: false; reason: string };
  car: Availability;
}

/** Journey options to a destination, or null with the reason it can't be planned. */
export function journeyOptions(dest: Destination): JourneyOptions | null {
  const here = activeLocationId();
  const net = abujaNet.get();
  const from = playerAbuja();
  if (!dest.target || dest.reach !== 'here' || !isConnectedArea(dest.target.districtId) || !isConnectedArea(here) || !net || !from) return null;
  const to = { area: dest.target.districtId as AreaId, x: dest.target.x, z: dest.target.z };
  const walk = net.route(from[0], from[1], to.x, to.z, 'walk', undefined, { b: to.area });
  const drive = net.route(from[0], from[1], to.x, to.z, 'drive', undefined, { b: to.area });
  const near = Math.hypot(to.x - from[0], to.z - from[1]) < 25;
  return {
    dest, to,
    walk: near ? { ok: false, reason: "You're already here." } : walk ? { ok: true, route: walk, minutes: walkMinutes(walk.length) } : { ok: false, reason: 'No walking route from here.' },
    taxi: near ? { ok: false, reason: "You're already here." } : drive ? { ok: true, route: drive, ...(({ fare, minutes }) => ({ fare, minutes }))(taxiQuote(drive.length)) } : { ok: false, reason: 'No road route for a taxi from here.' },
    car: vehicleOwnership.myCar(here),
  };
}
/** Load the road network (for the map's journey panel). */
export const loadJourneyNetwork = () => abujaNet.load();

/**
 * Roadside arrival point near a destination (Abuja frame), clear of colliders when the destination
 * is in the loaded area. In the other area the player is placed on the road and settles on arrival.
 */
function arrivalPoint(route: RouteLike, target: { x: number; z: number }): { x: number; z: number; yaw: number; checked: boolean } {
  const end = route.points[route.points.length - 1], prev = route.points[Math.max(0, route.points.length - 2)];
  const dx = end[0] - prev[0], dz = end[1] - prev[1], L = Math.hypot(dx, dz) || 1;
  const toward = Math.hypot(target.x - end[0], target.z - end[1]) || 1;
  const cands: XZ[] = [];
  for (const d of [4.5, 6, 3.5, 7.5]) cands.push([end[0] + ((target.x - end[0]) / toward) * d, end[1] + ((target.z - end[1]) / toward) * d]);
  for (const side of [1, -1]) for (const d of [5, 6.5]) cands.push([end[0] + (-dz / L) * d * side, end[1] + (dx / L) * d * side]);
  const here = activeLocationId();
  const yawTo = (x: number, z: number) => Math.atan2(target.x - x, target.z - z);
  if (isConnectedArea(here) && areaAt(target.x, target.z) === here) {
    for (const [X, Z] of cands) {
      const [x, z] = fromAbuja(here, X, Z);
      const y = physicsWorld.getGroundHeight(x, z);
      if (Number.isFinite(y) && physicsWorld.isSpaceFree(x, y, z, 0.4, 1.8)) return { x: X, z: Z, yaw: yawTo(X, Z), checked: true };
    }
  }
  return { x: cands[0][0], z: cands[0][1], yaw: yawTo(cands[0][0], cands[0][1]), checked: false };
}

/** Walk: marker plus route guidance on the minimap and the map (both areas). */
export function startWalk(o: JourneyOptions) {
  if (!o.walk.ok) return;
  const a = arrivalPoint(o.walk.route, o.to);
  waypoint.set({ districtId: o.to.area, x: a.x, z: a.z, label: o.dest.name });
  navigation.set({ districtId: o.to.area, mode: 'walk', label: o.dest.name, points: [...o.walk.route.points, [a.x, a.z]], length: o.walk.route.length, target: { x: a.x, z: a.z } });
}

/**
 * My Car: route guidance for driving yourself; auto drive follows the same route in the right-hand
 * lane, but only while the player is seated in their drivable car (otherwise it says so).
 */
export function startCarJourney(o: JourneyOptions, mode: 'self' | 'auto'): { ok: boolean; message: string } {
  // Within 25 m journeyOptions says "You're already here." (taxi.reason); say that, not "no road route".
  if (!o.car.ok || !o.taxi.ok) return { ok: false, message: o.car.ok ? (!o.taxi.ok && o.taxi.reason === "You're already here." ? o.taxi.reason : 'No road route from here.') : o.car.message };
  const route = o.taxi.route;
  const a = arrivalPoint(route, o.to);
  waypoint.set({ districtId: o.to.area, x: a.x, z: a.z, label: o.dest.name });
  navigation.set({ districtId: o.to.area, mode: 'drive', label: o.dest.name, points: route.points, length: route.length, target: { x: a.x, z: a.z } });
  if (mode === 'self') return { ok: true, message: `Route set to ${o.dest.name}. Get in your car and follow the blue line.` };
  const occ = vehicleOccupancy.get().occupied;
  const seated = occ?.instanceId === o.car.vehicle.id;
  const net = abujaNet.get();
  const here = activeLocationId();
  const car = seated ? placementById(occ!.instanceId)?.world : null;
  if (!seated || !net || !isConnectedArea(here) || !car) return { ok: false, message: 'Get in your car first, then choose Auto drive.' };
  // plan from the car as it stands: drive off if it faces the route, otherwise turn round legally (at a
  // junction or round a block), or in the road where it is wide and clear enough, or say what to do
  const end = route.points[route.points.length - 1];
  const plan = planFromCar(net, here, { ...car, key: occ!.instanceId }, end, carSpecOf(occ!.type));
  if (plan.kind === 'refuse') return { ok: false, message: plan.message };
  const replan = () => { const w = placementById(occ!.instanceId)?.world; if (!w) return null; const p = planFromCar(net, here, { ...w, key: occ!.instanceId }, end, carSpecOf(occ!.type)); return p.kind === 'drive' ? p.lane : null; };
  const started = autoDrive.start(plan.lane, 0, { turn: plan.kind === 'turn' ? { side: plan.side, targetYaw: plan.targetYaw } : undefined, replan, note: plan.note });
  if (import.meta.env?.DEV) (window as unknown as { __autoPlan: unknown }).__autoPlan = { kind: plan.kind, note: plan.note, car: [car.x, car.z, car.yaw], lane: plan.lane.slice(0, 6), length: plan.lane.length, started, refusal: autoDrive.refusal() };
  return started ? { ok: true, message: `Auto drive to ${o.dest.name}.${plan.note ? ` ${plan.note}` : ''} Steer or brake to take over.` } : { ok: false, message: autoDrive.refusal() || "Auto drive can't start here." };
}

/** The pedestrian crossings in the Abuja frame: Abuja Estate's two zebras and the OSM crossings of the loaded Wuse II areas. */
const ESTATE_ZEBRA_POINTS: Crossing[] = ESTATE_ZEBRAS.s.map((s) => { const [x, z] = estateSUToAbuja([s, ESTATE_ZEBRAS.u]); return { x, z, half: ESTATE_ZEBRAS.half }; });
const crossingsAbuja = (): Crossing[] => [...ESTATE_ZEBRA_POINTS, ...crossingsWorld.all()];

/**
 * Auto drive's plan from a car's pose (loaded area's coordinates) to an Abuja-frame point on the road:
 * planned in the Abuja frame, returned in the area's (the lane, the turn's heading). The lane ends pulled
 * over to the kerb where there is room.
 */
function planFromCar(net: NonNullable<ReturnType<typeof abujaNet.get>>, here: AreaId, car: { x: number; z: number; yaw: number; y: number; key?: string }, end: [number, number], spec: ReturnType<typeof carSpecOf>) {
  const toArea = (X: number, Z: number) => fromAbuja(here, X, Z);
  const yawA = here === 'abuja-estate' ? estateYawToAbuja(car.yaw) : car.yaw;
  const [X, Z] = toAbuja(here, car.x, car.z);
  const env = {
    onRoad: (x: number, z: number) => { const [ax, az] = toArea(x, z); return isDrivable(ax, az); },
    isFree: (x: number, z: number) => { const [ax, az] = toArea(x, z); return physicsWorld.withoutDynamic(car.key ? `fleet_${car.key}` : null, () => physicsWorld.isSpaceFree(ax, car.y, az, 0.2, 1.4)); },
  };
  const plan = planAutoDrive({
    car: { x: X, z: Z, yaw: yawA }, spec, env,
    route: (x, z, heading) => net.route(x, z, end[0], end[1], 'drive', heading),
    // pulled over at the end, except in a lane too narrow to leave room (a 4 m car-park aisle): there the
    // car stays on its line, so it can drive away again; it stops short of a pedestrian crossing, never on one
    lane: (r) => { const L = endClearOfCrossings(net.lanePath(r as Parameters<typeof net.lanePath>[0]), crossingsAbuja(), spec.length / 2); const last = net.graph.edges[(r as { edgeAt: number[] }).edgeAt.at(-1) ?? -1]; return last && last.widthM >= 6 ? pullOver(L, spec, env) : L; },
  });
  if (plan.kind === 'refuse') return plan;
  const lane = plan.lane.map(([x, z]) => toArea(x, z));
  if (plan.kind === 'turn') return { ...plan, lane, targetYaw: here === 'abuja-estate' ? abujaYawToEstate(plan.targetYaw) : plan.targetYaw };
  return { ...plan, lane };
}

// ---------------------------------------------------------------------------------------------
// Arrival in the other area (Abuja Estate ↔ Wuse II): the app switches areas by road
// ---------------------------------------------------------------------------------------------
export interface AreaArrival { to: AreaId; x: number; y: number | null; z: number; yaw: number }
let areaTravel: ((a: AreaArrival) => void) | null = null;
export const journeyTravel = { setHandler(h: ((a: AreaArrival) => void) | null) { areaTravel = h; } };

/** Put the player at an Abuja-frame point: in the loaded area directly, otherwise via the app's road arrival. */
function arriveAt(X: number, Z: number, yawAbuja: number) {
  const area = areaAt(X, Z) ?? 'wuse-2';
  const here = activeLocationId();
  const [x, z] = fromAbuja(area, X, Z);
  const yaw = area === 'abuja-estate' ? abujaYawToEstate(yawAbuja) : yawAbuja;
  if (area === here) playerPlacement.request({ x, y: physicsWorld.getGroundHeight(x, z), z, yaw });
  else areaTravel?.({ to: area, x, y: null, z, yaw });
}

// ---------------------------------------------------------------------------------------------
// Taxi
// ---------------------------------------------------------------------------------------------
const wallet: TaxiWallet = {
  balance: () => economy.get().balance,
  chargeOnce: (key, amount, description) => { const r = economy.chargeOnce(key, 'taxi', 'Taxi', description, amount); return r.ok ? { ok: true } : { ok: false, message: r.message }; },
  refund: (key, amount, description) => { economy.refundOnce(key, 'taxi', 'Taxi', description, amount); },
};

export interface TaxiSession {
  trip: TaxiTripState;
  route: RouteLike;
  startedAt: number;
  /** The ride is under way in the taxi (taxiDriver drives it). */
  driven: boolean;
  /** A visible taxi was dispatched to the pickup (false while a driver is still being found). */
  vehicle: boolean;
  /** The assigned car and its driver (fictional in-game identity; rideIdentity). */
  ride: RideIdentity | null;
}

/**
 * Who is coming: the car model, an in-game plate and a fictional driver's first name and initial. Generated for
 * the game, never a real person or a real registration; the service is the game's own ("Ride"), not a real
 * ride-hailing company.
 */
export interface RideIdentity { driver: string; plate: string; model: string }
// Men's names only: every ride-hailing car shows the same male Driver model at the wheel (owner upload, 15 Dec 2026).
// None is the name of a street resident, a look or a mission character (Ibrahim, Yusuf and Musa walk in Wuse II).
const DRIVER_NAMES = ['Abdullahi', 'Chukwudi', 'Gbenga', 'Idris', 'Segun', 'Tope', 'Ikenna', 'Obinna', 'Sani', 'Femi', 'Danjuma', 'Haruna'];
export function rideIdentity(seed: number, model: string): RideIdentity {
  const r = (k: number) => Math.abs(Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453) % 1;
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const name = DRIVER_NAMES[Math.floor(r(1) * DRIVER_NAMES.length)];
  return { driver: `${name} ${L[Math.floor(r(2) * L.length)]}.`, plate: `GME ${100 + Math.floor(r(3) * 900)} ${L[Math.floor(r(4) * L.length)]}${L[Math.floor(r(5) * L.length)]}`, model };
}
let session: TaxiSession | null = null;
const listeners = new Set<() => void>();
const set = (s: TaxiSession | null) => { session = s; listeners.forEach((l) => l()); };
let seq = 0;
let walking = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const clear = () => { if (timer) clearTimeout(timer); timer = undefined; };

/**
 * Finding a driver: when no taxi can be sent at once (a car standing on the only reachable stop, the search's
 * time budget), it is tried again every DISPATCH_RETRY_MS; after DISPATCH_GIVE_UP_MS the booking is cancelled,
 * free of charge.
 */
export const DISPATCH_RETRY_MS = 2000, DISPATCH_GIVE_UP_MS = 30_000;
export const NO_DRIVER_MESSAGE = 'No driver is free nearby right now. You were not charged. Try again in a moment.';
const identity = () => rideIdentity(seq + Date.now() % 997, vehicleModels.taxiModel()?.name ?? 'car');
/** Keep looking for a taxi for the current booking (see DISPATCH_RETRY_MS). */
function findDriver(dest: { x: number; z: number }, area: string) {
  timer = setTimeout(() => {
    timer = undefined;
    if (!session || session.trip.phase !== 'requested' || session.vehicle) return;
    const giveUp = (message: string) => { set({ ...session!, trip: { ...taxi.cancel(session!.trip), message } }); playerEvents.emit({ type: 'notice', text: message }); };
    if (activeLocationId() !== area) { giveUp('You left the area, so the ride was cancelled. You were not charged.'); return; }
    if (taxiDriver.dispatch([dest.x, dest.z], true)) { set({ ...session, vehicle: true, ride: identity() }); return; }
    if (Date.now() - session.startedAt >= DISPATCH_GIVE_UP_MS) { giveUp(NO_DRIVER_MESSAGE); return; }
    findDriver(dest, area);
  }, DISPATCH_RETRY_MS);
}

function finishRide(arrived: boolean) {
  if (!session || session.trip.phase !== 'riding') return;
  if (!arrived) {
    set({ ...session, trip: taxi.abort(session.trip, wallet, "The ride couldn't be completed.") });
    if (session.driven) taxiDriver.release(); // the passenger can get out where the taxi stopped
    return;
  }
  const a = arrivalPoint(session.route, session.trip.destination);
  waypoint.set(null);
  navigation.set(null);
  const done = taxi.arrive(session.trip);
  set({ ...session, trip: done });
  playerEvents.emit({ type: 'notice', text: session.driven ? `${done.message} Tap Get out to leave the taxi.` : done.message });
  if (session.driven) { taxiDriver.release(); return; } // the taxi has stopped there: the player gets out
  arriveAt(a.x, a.z, a.yaw); // after the trip is complete (a change of area never refunds a finished ride)
}

export const taxiService = {
  get: () => session,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  /** Request a taxi for a quoted journey (no charge yet). A visible taxi is sent when one can reach you (findDriver). */
  request(o: JourneyOptions) {
    if (session && !['arrived', 'cancelled', 'failed', 'refunded'].includes(session.trip.phase)) return;
    if (!o.taxi.ok) return;
    let trip = quoteTrip(`tx_taxi_${Date.now().toString(36)}_${++seq}`, o.taxi.route.length, taxiQuote(o.taxi.route.length), { label: o.dest.name, x: o.to.x, z: o.to.z, districtId: o.to.area });
    trip = taxi.request(trip, wallet);
    const dest = arrivalPoint(o.taxi.route, o.to);
    const vehicle = trip.phase === 'requested' && taxiDriver.dispatch([dest.x, dest.z]);
    clear();
    set({ trip, route: o.taxi.route, startedAt: Date.now(), driven: false, vehicle, ride: vehicle ? identity() : null });
    if (trip.phase === 'requested' && !vehicle) findDriver(dest, activeLocationId());
  },
  /** The taxi has stopped by the player at the pickup. */
  taxiHere: () => !!session && session.trip.phase === 'requested' && session.vehicle && taxiDriver.atPickup(),
  /** A visible taxi: the player stands at one of its passenger doors. */
  atTaxiDoor: () => !!session?.vehicle && taxiDriver.nearDoor(),
  /** Get in: pays the fare (once) and starts the ride. Only at the door of the taxi that came (never without one). */
  board() {
    if (!session || !session.vehicle || !taxiService.taxiHere()) return;
    if (!taxiDriver.nearDoor()) { playerEvents.emit({ type: 'notice', text: 'Walk to the taxi to get in.' }); return; }
    const trip = taxi.board(session.trip, wallet);
    if (trip.phase !== 'boarded') { set({ ...session, trip }); return; }
    const riding = taxi.depart(trip);
    clear();
    const dest = arrivalPoint(session.route, session.trip.destination);
    const seated = taxiDriver.board();
    const driven = seated && taxiDriver.ride([dest.x, dest.z], (ok) => finishRide(ok));
    set({ ...session, trip: riding, startedAt: Date.now(), driven });
    if (driven) return;
    // it couldn't drive off (no route from where it stopped): the paid ride can't happen, refunded
    if (seated) vehicleOccupancy.exit();
    set({ ...session, trip: taxi.abort(riding, wallet, "The taxi couldn't find a route.") });
    taxiDriver.release();
  },
  /**
   * One tap when the taxi is here: the character walks to its passenger door (really walking: autoWalk), then
   * gets in, paying the fare once as they sit down (board). If something is in the way, or the player takes
   * over the controls, it stops there: walk the rest and tap Get in.
   */
  walkAndBoard() {
    if (!session || !session.vehicle || !taxiService.taxiHere()) return;
    cameraMode.set('third');
    if (taxiDriver.nearDoor()) { taxiService.board(); return; }
    const door = taxiDriver.passengerDoor();
    if (!door) return;
    const trip = session.trip.id;
    walking = true; listeners.forEach((l) => l());
    const done = () => { walking = false; listeners.forEach((l) => l()); };
    // (the access point is beside the door; nearDoor accepts 3 m: stop a little inside that;
    // avoidBox routes around the taxi's corners if the player starts on the opposite side or front/rear)
    autoWalk.start(door, 1.2, () => {
      done();
      if (session?.trip.id === trip && taxiService.taxiHere() && taxiDriver.nearDoor()) taxiService.board();
    }, () => {
      done();
      if (session?.trip.id === trip && session.trip.phase === 'requested') playerEvents.emit({ type: 'notice', text: 'Something is in the way. Walk the rest of the way to the car, then tap Get in.' });
    }, performance.now(), { avoidBox: taxiDriver.taxiBox() ?? undefined });
  },
  /** Walking to the taxi's door (walkAndBoard) right now. */
  walkingToTaxi: () => walking && autoWalk.active(),
  /** Cancel before getting in (free). */
  cancel() {
    if (!session) return;
    if (walking) { autoWalk.cancel(); walking = false; }
    const trip = taxi.cancel(session.trip);
    if (trip !== session.trip) { clear(); set({ ...session, trip }); if (session.vehicle) taxiDriver.dismiss(); }
  },
  /** The area is being left mid-ride: refund. */
  abort(reason: string) {
    if (!session) return;
    clear();
    set({ ...session, trip: taxi.abort(session.trip, wallet, reason) });
    if (session.vehicle) taxiDriver.release();
  },
  dismiss() { if (session && ['arrived', 'cancelled', 'failed', 'refunded'].includes(session.trip.phase)) { clear(); set(null); } },
};
void localPlayerMotion;
export const useTaxi = () => useSyncExternalStore(taxiService.subscribe, taxiService.get, taxiService.get);

/** Driving minutes for display (own car). */
export const carMinutes = driveMinutes;

if (import.meta.env?.DEV) (window as unknown as { __taxi: unknown }).__taxi = { ...taxiService, journeyOptions };
