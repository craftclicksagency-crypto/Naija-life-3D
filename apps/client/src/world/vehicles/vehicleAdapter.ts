/**
 * Integration adapter for the replacement vehicle models (docs/abuja/vehicle-import-pipeline.md).
 *
 * A new model is described once here — files, licence, size, seats, door access points, camera and
 * the roles it can play — and becomes usable by the systems that are already built and tested:
 * ownership ("My Car", the My Cars app), driving (carPhysics / vehicleDriving), auto drive
 * (autoDrive), and the taxi (gameplay/taxiDriver.ts). Only models registered here
 * count as installed: the old models in vehicleRegistry.ts are never used again.
 *
 * Pure (tests/geo/vehicle-adapter.test.ts). The approved collection registers itself in fleet.ts; a model
 * is refused unless its files, licence, measured parts (four wheels) and driving setup are complete.
 */
export type VehicleRole = 'owned' | 'taxi';
export type WheelId = 'FL' | 'FR' | 'RL' | 'RR';
export interface VehicleModelSpec {
  typeId: string;
  name: string;
  vehicleClass: 'saloon' | 'coupe' | 'hatchback' | 'suv' | 'van' | 'minibus' | 'tricycle' | 'motorcycle';
  /** Served model files (near = detailed with interior; mid = exterior, moving wheels; far = one draw call). */
  files: { near: string; mid?: string | null; far: string | null; /** Optimised levels 0–3 by distance (F08.2-A pilot); absent: near/far only. */ lods?: string[] };
  /** Required: who made it and under which licence (CC0, CC-BY or a stored commercial licence; never NC/ND). */
  licence: { id: string; author: string; source: string };
  /** Metres. */
  size: { length: number; width: number; height: number };
  wheelBase: number;
  /** Seats (driver first), model-local positions (metres; +z forward, y up). */
  seats: { id: string; local: [number, number, number] }[];
  /** Door access points (model-local) and the distance a player can use them from. */
  access: { id: string; local: [number, number, number]; reach: number; seat: string }[];
  camera: { height: number; distance: number };
  roles: VehicleRole[];
  /** Wheel nodes (`wheel_<id>` in the near model, pivot at the hub), model-local, measured from the model. */
  wheels: { id: WheelId; hub: [number, number, number]; radius: number }[];
  /** Steering-wheel node (`steering_wheel`, pivot on its column) and its turning axis, if the model has one. */
  steeringWheel: { centre: [number, number, number]; axis: [number, number, number] } | null;
  /** Car handling (game tuning: m/s, m/s², radians). */
  driving: { maxSpeed: number; maxReverse: number; accel: number; brake: number; maxSteer: number };
  /** Collision box (metres). */
  collision: { length: number; width: number; height: number };
  /** Passenger capacity including the driver (game configuration). */
  capacity: number;
  /** Where the player steps out (model-local x, z), tried in order. */
  exits: { id: string; label: string; local: [number, number] }[];
  /** First-person eye in the driver's seat (model-local). */
  eye: [number, number, number];
}

const ACCEPTED_LICENCES = /^(CC0|CC-BY-4\.0|CC-BY-3\.0|commercial:.+)$/;

/** Problems with a spec (empty = acceptable). */
export function validateVehicleSpec(s: VehicleModelSpec): string[] {
  const e: string[] = [];
  if (!s.typeId || !/^[a-z0-9_]+$/.test(s.typeId)) e.push('typeId: lower-case letters, digits and _');
  if (!s.files?.near) e.push('files.near missing');
  // the owner's uploads: the source is either in public/models/vehicles (the city fleet) or kept out of the game
  // files in assets/source/vehicles (the uploads of 16 Dec 2026); release-blocked until their licences are recorded
  const uploaded = s.licence?.id === 'user-supplied' &&
    (s.licence.source?.startsWith('/models/vehicles/') || s.licence.source?.startsWith('assets/source/vehicles/')) &&
    s.files?.near?.startsWith('/models/vehicles/collection/');
  if (!uploaded && (!s.licence?.id || !ACCEPTED_LICENCES.test(s.licence.id))) e.push(`licence "${s.licence?.id}" not accepted (CC0, CC-BY, or commercial:<ref>)`);
  if (!s.licence?.author || !s.licence?.source) e.push('licence author and source required');
  const { length, width, height } = s.size ?? {};
  if (!(length > 1 && length < 20 && width > 0.5 && width < 3.5 && height > 0.8 && height < 5)) e.push('size out of range (metres)');
  if (!(s.wheelBase > 0.5 && s.wheelBase < (length ?? 0))) e.push('wheelBase must be shorter than the length');
  if (!s.seats?.length) e.push('at least one seat (the driver)');
  if (!s.access?.length) e.push('at least one door access point');
  for (const a of s.access ?? []) if (!s.seats?.some((x) => x.id === a.seat)) e.push(`access ${a.id}: unknown seat ${a.seat}`);
  if (!s.roles?.length) e.push('at least one role');
  // Bikes have centreline contacts. Other vehicles use the four corner contacts.
  const ids = new Set((s.wheels ?? []).map((w) => w.id));
  if (s.vehicleClass === 'motorcycle') {
    if (s.wheels?.length !== 2 || !ids.has('FL') || !ids.has('RL')) e.push('front and rear wheel required');
  } else if (s.wheels?.length !== 4 || !['FL', 'FR', 'RL', 'RR'].every((i) => ids.has(i as WheelId))) e.push('four wheels (FL, FR, RL, RR) required');
  for (const w of s.wheels ?? []) if (!(w.radius > 0.15 && w.radius < 0.6) || Math.abs(w.hub[2]) > (length ?? 0) / 2 || Math.abs(w.hub[0]) > (width ?? 0) / 2) e.push('wheel ' + w.id + ': hub or radius out of range');
  const d = s.driving;
  if (!d || !(d.maxSpeed > 3 && d.maxSpeed < 45 && d.maxReverse > 0 && d.accel > 0.5 && d.brake > d.accel && d.maxSteer > 0.2 && d.maxSteer < 0.9)) e.push('driving setup incomplete or implausible');
  if (!s.collision || !(s.collision.length > 1 && s.collision.width > 0.5 && s.collision.height > 0.5)) e.push('collision box required');
  if (!(s.capacity >= (s.seats?.length ?? 1))) e.push('capacity must cover the seats');
  if (!s.exits?.length) e.push('at least one exit');
  if (!s.eye || s.eye[1] <= 0 || s.eye[1] >= (height ?? 0)) e.push('first-person eye must be inside the cabin height');
  return e;
}

const models = new Map<string, VehicleModelSpec>();
export const vehicleModels = {
  /** Register a supplied model (refused with the reasons if the spec is incomplete). */
  register(spec: VehicleModelSpec): { ok: true } | { ok: false; errors: string[] } {
    const errors = validateVehicleSpec(spec);
    if (errors.length) return { ok: false, errors };
    models.set(spec.typeId, spec);
    return { ok: true };
  },
  get: (typeId: string) => models.get(typeId) ?? null,
  list: () => [...models.values()],
  /** Installed and usable: only models registered through this adapter. */
  isReady: (typeId: string) => models.has(typeId),
  /** A registered model that can serve as a taxi, if any. */
  taxiModel: () => [...models.values()].find((m) => m.roles.includes('taxi')) ?? null,
  /** Tests only. */
  _clear: () => models.clear(),
};
