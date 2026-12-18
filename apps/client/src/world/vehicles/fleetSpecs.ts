import type { VehicleModelSpec, VehicleRole, WheelId } from './vehicleAdapter';
import { vehicleRigOf } from './vehicleRigs.ts';

/**
 * Specs for the approved vehicle collection (pure; tests/geo/fleet.test.ts): the measured part of each
 * spec comes from the build manifest (tools/asset-pipeline/build-fleet.mjs: size, wheel hubs and radii,
 * steering wheel, licence), the rest is game configuration below (class, seats, handling, roles).
 *
 * Every car is model-local: metres, nose +Z, left side +X, tyres on y = 0, centred on the wheels.
 * The original six have measured steering wheels. City imports use configured seat positions.
 */
export interface FleetManifestEntry {
  id: string;
  name: string;
  source: string;
  suppliedFrom: string;
  sha256: string;
  licence: string | null;
  author: string | null;
  sourceUrl: string | null;
  title?: string | null;
  near: { file: string; MB: number; triangles: number; sourceTriangles: number; primitives: number; materials: number; textures: number; partTriangles: Record<string, number> };
  mid: { file: string; MB: number; triangles: number; sourceTriangles: number; textures: number };
  far: { file: string; MB: number; triangles: number; sourceTriangles: number };
  /** Optimised levels 0–3 (tools/asset-pipeline/build-vehicle-lods.mjs, F08.2-A pilot). */
  lods?: { file: string; MB: number; triangles: number; budget: number; drawCalls: number; textures: number[] | 0; extentDeltaMetres: number }[];
  size: { length: number; width: number; height: number };
  wheels: { id: WheelId; hub: [number, number, number]; radius: number; width: number }[];
  wheelBase: number;
  track: number;
  steering: { centre: [number, number, number]; axis: [number, number, number]; radius: number } | null;
  drive: 'left-hand' | 'right-hand' | 'unknown';
  /** Seat height (m above the ground) where the build measured one (the uploaded SUVs); otherwise SEAT_Y. */
  seatY?: number;
}

function cityVehicle(vehicleClass: VehicleModelSpec['vehicleClass'], capacity: number) {
  const bike = vehicleClass === 'motorcycle', bus = vehicleClass === 'minibus';
  return {
    vehicleClass, capacity, doors: bike || vehicleClass === 'coupe' ? 2 as const : 4 as const,
    roles: ['owned'] as VehicleRole[],
    driving: {
      maxSpeed: bus ? 16 : bike ? 25 : vehicleClass === 'coupe' ? 31 : 24,
      maxReverse: bus ? 3 : bike ? 2 : 5, accel: bus ? 4 : bike ? 10 : 8.5,
      brake: bus ? 10 : 15, maxSteer: bike ? 0.44 : bus ? 0.66 : 0.58,
    },
  };
}

/** Game configuration per car. Handling is tuned for city streets, not taken from real specifications. */
const GAME: Record<string, { vehicleClass: VehicleModelSpec['vehicleClass']; doors: 2 | 4; capacity: number; roles: VehicleRole[]; driving: VehicleModelSpec['driving'] }> = {
  bike_city: cityVehicle('motorcycle', 1),
  bike_sport: cityVehicle('motorcycle', 1),
  city_car: cityVehicle('hatchback', 4),
  car_4k: cityVehicle('suv', 4),
  car_d: cityVehicle('suv', 4),
  car_two: cityVehicle('suv', 4),
  city_jeep: cityVehicle('suv', 4),
  sport_porsche: cityVehicle('coupe', 2),
  puch: cityVehicle('coupe', 2),
  sport_gt: cityVehicle('coupe', 2),
  star_limo: cityVehicle('suv', 4),
  police_one: cityVehicle('suv', 4),
  police_two: cityVehicle('suv', 4),
  patrol: cityVehicle('saloon', 4),
  bus_city: cityVehicle('minibus', 24),
  // the owner's uploads of 16 Dec 2026 (uploadedFleet.json)
  escalade_2021: cityVehicle('suv', 5),
  land_cruiser_2022: cityVehicle('suv', 5),
  bmw_7_e38: cityVehicle('saloon', 5),
  suburban: cityVehicle('suv', 5),
  maybach_vision6: cityVehicle('coupe', 2),
  cyber_car: cityVehicle('suv', 5),
  defender_130: cityVehicle('suv', 5),
  // the owner's uploads of 18 Dec 2026 (uploadedFleet.json; rigged in vehicleRigs.ts, VR03)
  eqs_580_2021: cityVehicle('saloon', 5),
  civic_type_r: { ...cityVehicle('hatchback', 5), driving: { maxSpeed: 30, maxReverse: 6.5, accel: 10.5, brake: 16, maxSteer: 0.62 } },
  cullinan: cityVehicle('suv', 5),
  dawn_2016: cityVehicle('coupe', 4),
  cybertruck: cityVehicle('suv', 5),
  w201_1982: { vehicleClass: 'saloon', doors: 4, capacity: 5, roles: ['owned', 'taxi'], driving: { maxSpeed: 24, maxReverse: 6, accel: 7.5, brake: 14, maxSteer: 0.6 } },
  century_1997: { vehicleClass: 'saloon', doors: 4, capacity: 5, roles: ['owned'], driving: { maxSpeed: 25, maxReverse: 6, accel: 8.0, brake: 14, maxSteer: 0.56 } },
  gr_corolla_2023: { vehicleClass: 'hatchback', doors: 4, capacity: 5, roles: ['owned'], driving: { maxSpeed: 28, maxReverse: 6.5, accel: 10.5, brake: 16, maxSteer: 0.62 } },
  supra_1987: { vehicleClass: 'coupe', doors: 2, capacity: 4, roles: ['owned'], driving: { maxSpeed: 28, maxReverse: 6.5, accel: 9.5, brake: 15.5, maxSteer: 0.6 } },
  m3_e36: { vehicleClass: 'coupe', doors: 2, capacity: 4, roles: ['owned'], driving: { maxSpeed: 28, maxReverse: 6.5, accel: 10.0, brake: 16, maxSteer: 0.62 } },
  firebird_1970: { vehicleClass: 'coupe', doors: 2, capacity: 4, roles: ['owned'], driving: { maxSpeed: 26, maxReverse: 6, accel: 8.8, brake: 14, maxSteer: 0.56 } },
};

/** "CC-BY-4.0 (http://…)" → "CC-BY-4.0". */
const licenceId = (s: string | null) => (s ?? '').split(/\s+/)[0] ?? '';

/** Seat height above the floor pan and the eye above the seat (first person in the driver's seat). */
const SEAT_Y = 0.45, EYE_ABOVE_SEAT = 0.7;

export function fleetSpec(m: FleetManifestEntry, game = GAME[m.id]): VehicleModelSpec | null {
  if (!game) return null;
  const { length, width, height } = m.size;
  // a rigged car (vehicleRigs.ts, VR01) uses its measured cabin centre and steering position
  const rig = vehicleRigOf(m.id);
  // the driver sits behind the measured steering wheel; without one, at a typical left-hand-drive spot
  const sw = m.steering?.centre ?? rig?.steering.centre ?? [0.36, 0.8, length * 0.08];
  // seats sit either side of the cabin's centre line (the wheel track's centre unless measured otherwise)
  const cx = rig?.cabinCentreX ?? 0;
  const side = Math.sign(sw[0] - cx) || 1; // +1: left-hand drive (driver on +X)
  const seatZ = sw[2] - 0.62, rearZ = seatZ - 0.9;
  const sx = Math.abs(sw[0] - cx);
  const seatY = m.seatY ?? SEAT_Y;
  const seats: VehicleModelSpec['seats'] = [
    { id: 'driver', local: [cx + side * sx, seatY, seatZ] },
    { id: 'front_passenger', local: [cx - side * sx, seatY, seatZ] },
  ];
  if (game.capacity > 2) seats.push({ id: 'rear_left', local: [cx + 0.36, seatY, rearZ] }, { id: 'rear_right', local: [cx - 0.36, seatY, rearZ] });
  const bike = game.vehicleClass === 'motorcycle';
  const bus = game.vehicleClass === 'minibus';
  // a rig with measured occupants (vehicleRigs.ts, VR02) replaces every estimate above and the class overrides below
  const occ = rig?.occupants;
  if (occ) seats.splice(0, seats.length, ...occ.seats.slice(0, game.capacity).map((x) => ({ id: x.id, local: [...x.local] as [number, number, number] })));
  else if (bike) seats.splice(0, seats.length, { id: 'driver', local: [0, height * 0.60, -0.36] });
  if (bus && !occ) {
    seats[0].local = [0.62, 1, length * 0.39];
    seats[1].local = [-0.55, 1, length * 0.2];
    seats[2].local = [0.55, 1, -1];
    seats[3].local = [-0.55, 1, -1];
  }
  const out = width / 2 + 0.5;
  // boarding points beside the seats (or at a rig's measured doors): the front pair and the rear pair
  const seatAt = (id: string) => seats.find((x) => x.id === id)?.local[2];
  const frontZ = occ ? occ.doorZ?.front ?? (seatAt('driver') ?? seatZ) + 0.15 : seatZ + 0.15;
  const rearDoorZ = occ ? occ.doorZ?.rear ?? (seatAt('rear_left') ?? (seatAt('driver') ?? seatZ) - 0.9) + 0.1 : rearZ + 0.1;
  const access: VehicleModelSpec['access'] = [
    { id: 'driver_door', local: [side * out, 0, frontZ], reach: 1.25, seat: 'driver' },
    { id: 'passenger_door', local: [-side * out, 0, occ ? occ.doorZ?.front ?? (seatAt('front_passenger') ?? seatZ) + 0.15 : frontZ], reach: 1.25, seat: 'front_passenger' },
  ];
  if (game.doors === 4) access.push({ id: 'rear_left_door', local: [out, 0, rearDoorZ], reach: 1.25, seat: 'rear_left' }, { id: 'rear_right_door', local: [-out, 0, rearDoorZ], reach: 1.25, seat: 'rear_right' });
  if (bike) access.splice(1);
  if (bus && !occ) {
    access[0].local = [out, 0, length * 0.39];
    access[1].local = [-out, 0, length * 0.39];
  }
  // only seats the car has get a boarding point
  for (let i = access.length - 1; i >= 0; i--) if (!seats.some((x) => x.id === access[i].seat)) access.splice(i, 1);
  const exitFrontZ = frontZ, exitRearZ = occ ? rearDoorZ - (occ.doorZ ? 0 : 0.1) : rearZ;
  const driverSeat = seats[0].local;
  const exitSide = width / 2 + 0.65, end = length / 2 + 0.72;
  return {
    typeId: m.id,
    name: m.name,
    vehicleClass: game.vehicleClass,
    files: {
      near: m.near.file, mid: m.mid?.file ?? null,
      // This exterior preserves the Corolla's window frames, trim and separate wheels.
      far: m.id === 'gr_corolla_2023' ? m.mid?.file ?? m.far.file : m.far.file,
      ...(m.lods?.length === 4 ? { lods: m.lods.map((l) => l.file) } : {}),
    },
    licence: { id: licenceId(m.licence), author: m.author ?? '', source: m.sourceUrl ?? '' },
    size: { length, width, height },
    wheelBase: m.wheelBase,
    seats,
    access,
    camera: { height: bus ? 2.2 : 1.0, distance: Math.max(6, length * 1.45) },
    roles: game.roles,
    wheels: m.wheels.map((w) => ({ id: w.id, hub: w.hub, radius: w.radius })),
    steeringWheel: m.steering ? { centre: m.steering.centre, axis: m.steering.axis } : null,
    driving: game.driving,
    collision: { length, width, height },
    capacity: game.capacity,
    exits: [
      { id: 'driver_door', label: "driver's side", local: [side * exitSide, exitFrontZ] },
      { id: 'driver_rear', label: "driver's side (rear)", local: [side * exitSide, exitRearZ] },
      { id: 'passenger_door', label: 'passenger side', local: bus ? [-3.8, 4] : [-side * exitSide, exitFrontZ] },
      { id: 'passenger_rear', label: 'passenger side (rear)', local: [-side * exitSide, exitRearZ] },
      { id: 'behind', label: 'behind the car', local: [0, -end] },
      { id: 'front', label: 'in front of the car', local: [0, end] },
    ],
    eye: occ
      ? [driverSeat[0], Math.min(Math.min(occ.roof, height) - 0.12, driverSeat[1] + EYE_ABOVE_SEAT), driverSeat[2] + 0.05]
      : [cx + side * sx, Math.min(height - 0.12, seatY + EYE_ABOVE_SEAT), seatZ + 0.05],
  };
}

/** Game info shown by the dealership (configuration, not a real-world claim). */
export const fleetGameInfo = (id: string) => GAME[id] ?? null;

/** Seated eye (model-local) for a seat: the measured driver's eye, or above any other seat. */
export function seatEyeLocal(f: VehicleModelSpec | null | undefined, seat: string): [number, number, number] | null {
  if (!f) return null;
  if (f.licence.id === 'user-supplied') return null;
  if (seat === 'driver') return f.eye;
  const s = f.seats.find((x) => x.id === seat);
  if (!s) return f.eye;
  const isRear = seat.startsWith('rear');
  // Rear passenger seats: sit slightly inward from the C-pillar and +0.22 m forward of the rear
  // seat backrest/headrest so the 1st-person camera sits cleanly forward of the headrest without clipping.
  const x = isRear ? s.local[0] * 0.88 : s.local[0];
  const y = isRear ? Math.min(f.size.height - 0.16, s.local[1] + 0.64) : Math.min(f.size.height - 0.12, s.local[1] + 0.7);
  const z = isRear ? s.local[2] + 0.22 : s.local[2] + 0.08;
  return [x, y, z];
}
