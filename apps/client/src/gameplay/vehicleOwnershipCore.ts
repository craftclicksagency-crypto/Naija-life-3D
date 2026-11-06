/**
 * Vehicle ownership (pure core; tests/geo/vehicle-ownership.test.ts). An owned vehicle refers to a
 * vehicle type by id; it is usable only when that type's model is installed and enabled, it is
 * parked in the area the player is in, and it is not in use or locked away. No vehicle is owned
 * by default, and none is granted here: buying or being given a car is a gameplay action that
 * comes with the vehicle models.
 */
export interface OwnedVehicle {
  id: string;
  typeId: string;
  /** Player-facing name, e.g. "My Corolla". */
  name: string;
  plate: string | null;
  /** Where it is parked (district registry id and world position), or null if not placed yet. */
  parked: { districtId: string; x: number; z: number; yaw: number } | null;
  status: 'parked' | 'in-use' | 'unavailable';
}
export interface OwnershipState { version: 1; vehicles: OwnedVehicle[] }
export const EMPTY_OWNERSHIP: OwnershipState = { version: 1, vehicles: [] };

export type Availability =
  | { ok: true; vehicle: OwnedVehicle }
  | { ok: false; reason: 'none-owned' | 'model-missing' | 'elsewhere' | 'not-parked' | 'in-use' | 'unavailable'; message: string; vehicle?: OwnedVehicle };

export interface OwnershipEnv {
  /** Is this vehicle type's model installed and enabled for play? */
  modelReady: (typeId: string) => boolean;
  districtId: string;
  /** The car the player is sitting in now: "in use" by the player is not "in use" for them (My Car, auto drive). */
  occupiedByPlayer?: string | null;
}

export function vehicleAvailability(v: OwnedVehicle, env: OwnershipEnv): Availability {
  if (!env.modelReady(v.typeId)) return { ok: false, reason: 'model-missing', message: `${v.name} isn't available to drive yet.`, vehicle: v };
  if (v.status === 'in-use' && v.id !== env.occupiedByPlayer) return { ok: false, reason: 'in-use', message: `${v.name} is already in use.`, vehicle: v };
  if (v.status === 'unavailable') return { ok: false, reason: 'unavailable', message: `${v.name} is unavailable.`, vehicle: v };
  if (!v.parked) return { ok: false, reason: 'not-parked', message: `${v.name} hasn't been delivered yet.`, vehicle: v };
  if (v.parked.districtId !== env.districtId) return { ok: false, reason: 'elsewhere', message: `${v.name} is parked in another area.`, vehicle: v };
  return { ok: true, vehicle: v };
}

/** "My Car" for a journey: the first usable car, or why none can be used. */
export function myCar(s: OwnershipState, env: OwnershipEnv): Availability {
  if (!s.vehicles.length) return { ok: false, reason: 'none-owned', message: "You don't own a car yet." };
  const all = s.vehicles.map((v) => vehicleAvailability(v, env));
  // the car the player sits in comes first
  return all.find((a) => a.ok && a.vehicle?.id === env.occupiedByPlayer) ?? all.find((a) => a.ok) ?? all[0];
}

export function isOwnershipState(x: unknown): x is OwnershipState {
  if (!x || typeof x !== 'object') return false;
  const s = x as OwnershipState;
  return s.version === 1 && Array.isArray(s.vehicles) && s.vehicles.every((v) => v && typeof v.id === 'string' && typeof v.typeId === 'string' && typeof v.name === 'string' && ['parked', 'in-use', 'unavailable'].includes(v.status));
}
