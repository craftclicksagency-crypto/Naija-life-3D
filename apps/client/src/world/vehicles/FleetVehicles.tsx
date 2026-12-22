import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { physicsWorld } from '../../engine/physics/collision';
import { registerInteractable } from '../../gameplay/interactions';
import { useOwnedVehicles, vehicleOwnership } from '../../gameplay/vehicleOwnership';
import { accessPointsWorld, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { drivingState, isDrivable, settleOnGround, vehicleDriving } from '../../gameplay/vehicleDriving';
import { vehicleCarry, type CarriedCar } from '../../gameplay/vehicleCarry';
import { activeLocation } from '../activeLocation';
import { inputManager } from '../../engine/input/InputManager';
import { localPlayerMotion } from '../../engine/playerMotion';
import { taxiService } from '../../gameplay/localTransport';
import { TAXI_KEY, taxiCar, useTaxiCar } from '../../gameplay/taxiCar';
import { fromAbuja, type AreaId } from '../link/networkStore';
import { abujaYawToEstate } from '../link/abujaLink';
import { streetPoint, streetYaw } from '../streetlife/layout';
import { fleetSpecOf } from './fleet';
import { footprint, footprintOnSurface } from './vehicleFootprint';
import { FleetCar } from './FleetCar';
import { registerDynamicPlacement, type VehiclePlacement } from './vehiclePlacements';
import { PILOT_KEY_PREFIX, PILOT_SPOT, pilotRequest } from '../../dev/vehiclePilot';

export interface StreetCarSeed {
  id: string;
  typeId: string;
  districtId: AreaId;
  x: number;
  z: number;
  yaw: number;
}

const estateSpot = (id: string, typeId: string, s: number, u: number, yawOffset = 0): StreetCarSeed => {
  const pt = streetPoint(s, u, 0);
  return { id, typeId, districtId: 'abuja-estate', x: +pt.x.toFixed(2), z: +pt.z.toFixed(2), yaw: +(streetYaw(s) + yawOffset).toFixed(3) };
};

/** Working, driveable street cars distributed across key streets in Abuja Estate and Wuse II. */
export const STREET_CAR_SEEDS: StreetCarSeed[] = [
  // Abuja Estate: near Starter Home, Mama Chidi's, Plaza Courier Desk, and upper avenue
  estateSpot('street-estate-1', 'w201_1982', 12.0, 10.6, 0),
  estateSpot('street-estate-2', 'm3_e36', -22.0, 10.6, Math.PI),
  estateSpot('street-estate-3', 'gr_corolla_2023', 40.0, 10.6, 0),
  estateSpot('street-estate-4', 'firebird_1970', 66.0, 10.6, 0),
  // Wuse II: Aminu Kano Crescent, Monrovia Street, Ajesa Street, and Dokolo Close
  { id: 'street-wuse-1', typeId: 'w201_1982', districtId: 'wuse-2', x: -1832.57, z: -1122.63, yaw: 2.172 },
  { id: 'street-wuse-2', typeId: 'm3_e36', districtId: 'wuse-2', x: -1570.31, z: -1119.81, yaw: 0.761 },
  { id: 'street-wuse-3', typeId: 'gr_corolla_2023', districtId: 'wuse-2', x: -1704.45, z: -1043.78, yaw: 2.312 },
  { id: 'street-wuse-4', typeId: 'firebird_1970', districtId: 'wuse-2', x: -1819.64, z: -1012.40, yaw: 2.281 },
];

/** Development only (VR01): `?vehiclePilot=<rigged type>` adds one pilot street car by the Estate spawn (dev/vehiclePilot.ts). */
const pilotType = pilotRequest(typeof window !== 'undefined' ? window.location.search : '', !!import.meta.env?.DEV);
const PILOT_SEEDS: StreetCarSeed[] = pilotType ? (() => {
  const pt = streetPoint(PILOT_SPOT.s, PILOT_SPOT.u, 0);
  return [{ id: PILOT_KEY_PREFIX + pilotType, typeId: pilotType, districtId: 'abuja-estate' as AreaId, x: +pt.x.toFixed(2), z: +pt.z.toFixed(2), yaw: PILOT_SPOT.yaw }];
})() : [];

const streetCarPoses = new Map<string, StreetCarSeed>([...STREET_CAR_SEEDS, ...PILOT_SEEDS].map((s) => [s.id, { ...s }]));
const drivenStreetCars = new Set<string>();

// Resolve authored street parking against the loaded district, including narrow posts.
function clearParkingSpot(p: VehiclePlacement) {
  const w = p.world, f = fleetSpecOf(p.type);
  if (!w || !f || drivenStreetCars.has(p.key) || !streetCarPoses.has(p.key)) return;
  const r = f.collision.width / 2, end = f.collision.length / 2 - r;
  const count = Math.max(2, Math.ceil(2 * end / r));
  const dx = Math.sin(w.yaw), dz = Math.cos(w.yaw);
  physicsWorld.withoutDynamic('fleet_' + p.key, () => {
    // Initial street cars can only shift to a clear bay or a flat piece of carriageway.
    // Abuja Estate's authored seeding uses the parking apron, whose curb is separate.
    const surfaces = p.location === 'wuse-2' ? [0,.55,-.55,1.1,-1.1,1.65,-1.65,2.2,-2.2,2.75,-2.75,3.3,-3.3] : [0];
    for (const side of surfaces) {
      for (let i = 0; i <= 32; i++) {
        const shift = Math.ceil(i / 2) * (i % 2 ? .5 : -.5);
        const x = w.x + dx * shift + dz * side;
        const z = w.z + dz * shift - dx * side;
        const y = physicsWorld.getGroundHeight(x,z);
        if (p.location === 'wuse-2' && !footprintOnSurface(x,z,w.yaw,f.collision.length,f.collision.width,isDrivable)) continue;
        let free = true;
        for (let j = 0; j <= count; j++) {
          const t = end * (1 - 2 * j / count);
          if (!physicsWorld.isSpaceFree(x + dx * t,y,z + dz * t,r + .1,1.5)) { free = false; break; }
        }
        if (free) { Object.assign(w,{x,y,z}); return; }
      }
    }
  });
}
export const isStreetCarKey = (key: string) => streetCarPoses.has(key);

/**
 * The approved collection's cars in one area (Abuja Estate or Wuse II): the player's owned cars parked
 * here, working street cars placed along streets, and the taxi when it is here. Each car is a dynamic
 * placement (moves when driven), a collider while it stands (not while you drive it), and an interaction
 * point at its driver's door. While a car is driven its pose is written back to ownership, so a save keeps
 * it where it was left. A car carried across the Estate Link (gameplay/vehicleCarry.ts) is re-created here
 * with the player in the same seat.
 */

/** Put the loaded cars' colliders where the cars are now (after a car is moved: recovery onto the road, test setup). */
const refreshers = new Set<() => void>();
export const refreshFleetColliders = () => refreshers.forEach((f) => f());

/**
 * A car's collider (a moving-car collider: it follows the car as it drives, gameplay/vehicleDriving.ts;
 * the car itself is skipped while it is being stepped, so it never collides with itself).
 */
export function setCollider(p: VehiclePlacement) {
  if (vehicleOccupancy.get().occupied?.instanceId === p.key) {
    physicsWorld.removeDynamic(`fleet_${p.key}`);
    return;
  }
  const s = fleetSpecOf(p.type);
  if (!s || !p.world) { physicsWorld.removeDynamic(`fleet_${p.key}`); return; }
  physicsWorld.setDynamicPolygon(`fleet_${p.key}`, footprint(p.world.x, p.world.z, p.world.yaw, s.collision.length, s.collision.width), p.world.y - 1, p.world.y + s.collision.height, 'Car');
}

/** Interactions for one car: enter at the driver's door (it moves with the car); exit while seated and slow. */
function carInteractions(p: VehiclePlacement, area: AreaId, kind: 'owned' | 'street' | 'taxi') {
  const offs: (() => void)[] = [];
  // a motorcycle is got on and off, not entered
  const bike = fleetSpecOf(p.type)?.vehicleClass === 'motorcycle';
  if (kind === 'owned' || kind === 'street') {
    offs.push(registerInteractable({
      id: `fleet_enter_${p.key}`,
      label: () => (kind === 'street' ? `${bike ? 'Ride' : 'Drive'} ${fleetSpecOf(p.type)?.name ?? 'car'}` : bike ? 'Get on bike' : 'Enter car'),
      icon: bike ? '🏍️' : '🚗',
      s: 0,
      u: 0,
      radius: 1.25,
      priority: kind === 'street' ? 6 : 7,
      location: area,
      at: () => { const a = accessPointsWorld(p.key).find((x) => x.seat === 'driver'); return a ? [a.world.x, a.world.z] : [p.world!.x, p.world!.z]; },
      available: () => !vehicleOccupancy.get().occupied,
      run: (x, z) => {
        if (kind === 'street') drivenStreetCars.add(p.key);
        const r = vehicleOccupancy.enter(p.key, x, z);
        return r.ok ? { toast: { ok: true, text: r.message } } : r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } };
      },
    }));
    offs.push(registerInteractable({
      id: `fleet_passenger_${p.key}`,
      label: () => `Sit in passenger seat (${fleetSpecOf(p.type)?.name ?? 'car'})`,
      icon: '💺',
      s: 0,
      u: 0,
      radius: 1.25,
      priority: 5,
      location: area,
      at: () => { const a = accessPointsWorld(p.key).find((x) => x.seat === 'front_passenger'); return a ? [a.world.x, a.world.z] : [p.world!.x, p.world!.z]; },
      available: () => !vehicleOccupancy.get().occupied && accessPointsWorld(p.key).some((x) => x.seat === 'front_passenger'),
      run: (x, z) => {
        const r = vehicleOccupancy.enter(p.key, x, z, performance.now(), ['front_passenger']);
        return r.ok ? { toast: { ok: true, text: r.message } } : r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } };
      },
    }));
  }
  // the ride-hailing car: get in at a passenger door once it waits for you (the panel's button does the same);
  // you never get the driver's seat of it
  if (kind === 'taxi') offs.push(registerInteractable({
    id: `fleet_board_${p.key}`, label: () => `Get in · pay ₦${(taxiService.get()?.trip.quote.fare ?? 0).toLocaleString()}`, icon: '🚗', s: 0, u: 0, radius: 1.4, priority: 8, location: area,
    at: () => { const me = localPlayerMotion.position; const d = accessPointsWorld(p.key).filter((a) => a.seat !== 'driver').sort((a, b) => Math.hypot(a.world.x - me.x, a.world.z - me.z) - Math.hypot(b.world.x - me.x, b.world.z - me.z))[0]; return d ? [d.world.x, d.world.z] : [p.world!.x, p.world!.z]; },
    available: () => !vehicleOccupancy.get().occupied && taxiService.taxiHere() && taxiService.atTaxiDoor(),
    run: () => { taxiService.board(); return {}; },
  }));
  offs.push(registerInteractable({
    id: `fleet_exit_${p.key}`, label: () => (kind === 'taxi' ? 'Get out' : bike ? 'Get off bike' : 'Exit car'), icon: '🚪', s: 0, u: 0, radius: 8, priority: 20, location: area,
    at: () => [p.world!.x, p.world!.z],
    // the taxi lets you out when it has stopped at the destination (gameplay/taxiDriver.ts)
    available: () => vehicleOccupancy.get().occupied?.instanceId === p.key && Math.abs(drivingState.speed) < 1.5 && (kind !== 'taxi' || taxiCar.exitAllowed()),
    run: () => { const r = vehicleOccupancy.exit(); return r.ok ? {} : r.reason === 'busy' ? {} : { toast: { ok: false, text: r.message } }; },
  }));
  return () => offs.forEach((o) => o());
}

export const FleetVehicles: React.FC<{ area: AreaId; groundY: (x: number, z: number) => number; proxiesOnly?: boolean }> = ({ area, groundY, proxiesOnly }) => {
  const owned = useOwnedVehicles();
  const taxi = useTaxiCar();
  // placements are stable objects per car while this area is loaded (their pose is the live truth)
  const live = useRef(new Map<string, { p: VehiclePlacement; off: () => void }>());
  const [cars, setCars] = useState<VehiclePlacement[]>([]);
  const [streetCarryVersion, setStreetCarryVersion] = useState(0);
  useEffect(() => {
    const ownedHere = owned.vehicles
      .filter((v) => v.parked?.districtId === area && fleetSpecOf(v.typeId))
      .map((v) => ({ id: v.id, typeId: v.typeId, x: v.parked!.x, z: v.parked!.z, yaw: v.parked!.yaw, kind: 'owned' as const }));
    const streetHere = [...streetCarPoses.values()]
      .filter((s) => s.districtId === area && fleetSpecOf(s.typeId))
      .map((s) => ({ id: s.id, typeId: s.typeId, x: s.x, z: s.z, yaw: s.yaw, kind: 'street' as const }));
    const want = [...ownedHere, ...streetHere];
    let changed = false;
    for (const v of want) {
      if (live.current.has(v.id)) continue;
      const physY = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(v.x, v.z) : NaN;
      const p: VehiclePlacement = { key: v.id, type: v.typeId, s: 0, u: 0, yaw: 0, kind: 'road', world: { x: v.x, y: Number.isFinite(physY) ? physY : groundY(v.x, v.z), z: v.z, yaw: v.yaw }, drivable: true, location: area };
      clearParkingSpot(p);
      settleOnGround(p, fleetSpecOf(v.typeId), 0);
      const offPlacement = registerDynamicPlacement(p);
      setCollider(p);
      const offI = carInteractions(p, area, v.kind);
      live.current.set(v.id, { p, off: () => { offPlacement(); offI(); physicsWorld.removeDynamic(`fleet_${p.key}`); vehicleDriving.forget(p.key); } });
      changed = true;
    }
    for (const [id, c] of live.current) {
      if (want.some((v) => v.id === id)) continue;
      // a car leaves this area only by road while you drive it: keep the one you sit in
      if (vehicleOccupancy.get().occupied?.instanceId === id) continue;
      c.off();
      live.current.delete(id);
      changed = true;
    }
    if (changed) setCars([...live.current.values()].map((c) => c.p));
  }, [owned, area, groundY, streetCarryVersion]);
  useEffect(() => () => { for (const c of live.current.values()) c.off(); live.current.clear(); }, []);

  // the taxi, when it is in this area
  const taxiHere = taxi && taxi.location === area ? taxi : null;
  useEffect(() => {
    if (!taxiHere) return;
    const offP = registerDynamicPlacement(taxiHere);
    setCollider(taxiHere);
    const offI = carInteractions(taxiHere, area, 'taxi');
    return () => { offP(); offI(); physicsWorld.removeDynamic(`fleet_${taxiHere.key}`); };
  }, [taxiHere, area]);

  // a car carried across the Estate Link: re-created here at once; the player is put back in the seat
  // once the area is ready and the arrival reset has been applied (it would otherwise clear the seat)
  const carried = useRef<{ c: CarriedCar; world: { x: number; y: number; z: number; yaw: number }; frames: number } | null>(null);
  useEffect(() => {
    const c = vehicleCarry.take(area);
    if (!c) return;
    const [x, z] = fromAbuja(area, c.X, c.Z);
    const yaw = area === 'abuja-estate' ? abujaYawToEstate(c.yaw) : c.yaw;
    const physY = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(x, z) : NaN;
    const world = { x, y: Number.isFinite(physY) ? physY : groundY(x, z), z, yaw };
    if (c.kind === 'owned') {
      if (isStreetCarKey(c.key)) {
        const s = streetCarPoses.get(c.key)!;
        drivenStreetCars.add(c.key);
        streetCarPoses.set(c.key, { ...s, districtId: area, x, z, yaw });
        setStreetCarryVersion((v) => v + 1);
      } else {
        vehicleOwnership.setPose(c.key, { districtId: area, x, z, yaw });
      }
    } else { const t = taxiCar.get(); if (t?.key === c.key) { t.world = world; t.location = area; taxiCar.set({ ...t }); } }
    carried.current = { c, world, frames: 0 };
  }, [area, groundY]);
  const seatCarried = () => {
    const k = carried.current;
    if (!k || activeLocation.get().phase !== 'ready' || inputManager.resetRequested) return;
    const entry = live.current.get(k.c.key)?.p ?? (taxiCar.get()?.key === k.c.key ? taxiCar.get() : null);
    if (!entry) return;
    carried.current = null;
    const { c, world } = k;
    const path = c.pathAbuja ? c.pathAbuja.map(([X, Z]) => fromAbuja(area, X, Z)) : null;
    if (entry.world) { Object.assign(entry.world, world); settleOnGround(entry, fleetSpecOf(entry.type), 0); }
    vehicleOccupancy.board(c.key, c.seat, performance.now(), false); // keeps the seat, speed, input, and camera across the link
    if (c.motion) vehicleDriving.restore(c.key, c.motion, path);
  };

  useEffect(() => { const f = () => { for (const c of live.current.values()) setCollider(c.p); }; refreshers.add(f); return () => { refreshers.delete(f); }; }, []);
  // colliders follow occupancy (removed while you sit in a car, back where it stops)
  useEffect(() => vehicleOccupancy.subscribe(() => {
    const occ = vehicleOccupancy.get().occupied;
    for (const c of live.current.values()) {
      setCollider(c.p);
      if (c.p.world) {
        if (isStreetCarKey(c.p.key)) {
          const s = streetCarPoses.get(c.p.key)!;
          streetCarPoses.set(c.p.key, { ...s, districtId: area, x: c.p.world.x, z: c.p.world.z, yaw: c.p.world.yaw });
        } else {
          vehicleOwnership.setPose(c.p.key, { districtId: area, x: c.p.world.x, z: c.p.world.z, yaw: c.p.world.yaw });
        }
      }
    }
    for (const v of vehicleOwnership.get().vehicles) vehicleOwnership.setStatus(v.id, occ?.instanceId === v.id ? 'in-use' : 'parked');
  }), [area]);

  // self-driving cars (the taxi) step here; the car you drive saves its pose about once a second
  const saveT = useRef(0);
  const gen = useRef(physicsWorld.generation);
  useFrame((state, dt) => {
    seatCarried();
    vehicleDriving.stepAI(dt, false);
    // the area (re)registered its physics after the cars were placed: re-settle wheels on the authoritative surface and put colliders back
    if (gen.current !== physicsWorld.generation) {
      gen.current = physicsWorld.generation;
      for (const c of live.current.values()) {
        clearParkingSpot(c.p);
        if (physicsWorld.groundSampler) settleOnGround(c.p, fleetSpecOf(c.p.type), 0);
        setCollider(c.p);
      }
      const t = taxiCar.get();
      if (t && t.location === area) {
        if (physicsWorld.groundSampler) settleOnGround(t, fleetSpecOf(t.type), 0);
        setCollider(t);
      }
    }
    if (state.clock.elapsedTime - saveT.current < 1) return;
    saveT.current = state.clock.elapsedTime;
    const occ = vehicleOccupancy.get().occupied;
    const c = occ && live.current.get(occ.instanceId);
    if (c?.p.world) {
      if (isStreetCarKey(c.p.key)) {
        const s = streetCarPoses.get(c.p.key)!;
        streetCarPoses.set(c.p.key, { ...s, districtId: area, x: c.p.world.x, z: c.p.world.z, yaw: c.p.world.yaw });
      } else {
        vehicleOwnership.setPose(c.p.key, { districtId: area, x: c.p.world.x, z: c.p.world.z, yaw: c.p.world.yaw });
      }
    }
  });

  return (
    <group name="fleet-vehicles">
      {cars.map((p) => <FleetCar key={p.key} p={p} proxiesOnly={proxiesOnly} />)}
      {taxiHere && <FleetCar key={TAXI_KEY} p={taxiHere} npcDriver proxiesOnly={proxiesOnly} />}
    </group>
  );
};
