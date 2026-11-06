import type { OwnedVehicle } from './vehicleOwnershipCore';

/**
 * Buying a car (pure; tests/geo/fleet.test.ts). The purchase id is fixed when the player confirms: it is
 * both the wallet charge key and the new car's id, so a repeated confirm (double tap, retry) can never
 * charge twice or create a second car. The car must have somewhere to be delivered (a clear kerbside spot
 * in the area) before anything is charged; without one the purchase is refused and nothing changes.
 */
export interface DealershipEnv {
  /** Price in naira, or null if the car is not for sale. */
  price(typeId: string): number | null;
  name(typeId: string): string | null;
  /** Installed and enabled (registered through the vehicle adapter). */
  available(typeId: string): boolean;
  owned(): OwnedVehicle[];
  add(v: OwnedVehicle): void;
  /** Charge once per key. */
  chargeOnce(key: string, amount: number, description: string): { ok: true } | { ok: false; message: string };
  /** A clear kerbside spot for delivery in the player's area, or null. */
  deliverySpot(typeId: string): OwnedVehicle['parked'];
  plate(seq: number): string;
}

export type PurchaseResult = { ok: true; vehicle: OwnedVehicle; message: string; repeated: boolean } | { ok: false; message: string };

export function buyCar(env: DealershipEnv, typeId: string, purchaseId: string): PurchaseResult {
  const id = `car_${purchaseId}`;
  const existing = env.owned().find((v) => v.id === id);
  if (existing) return { ok: true, vehicle: existing, message: `${existing.name} is already yours.`, repeated: true };
  const price = env.price(typeId), name = env.name(typeId);
  if (price == null || !name || !env.available(typeId)) return { ok: false, message: 'This car is not available.' };
  const spot = env.deliverySpot(typeId);
  if (!spot) return { ok: false, message: 'There is no clear space by the road here for delivery. Stand near a street and try again. You were not charged.' };
  const r = env.chargeOnce(`car:${purchaseId}`, price, `Car purchase: ${name}`);
  if (!r.ok) return { ok: false, message: r.message };
  const vehicle: OwnedVehicle = { id, typeId, name, plate: env.plate(env.owned().length + 1), parked: spot, status: 'parked' };
  env.add(vehicle);
  return { ok: true, vehicle, message: `You bought the ${name} for ₦${price.toLocaleString()}. It is parked by the road nearby.`, repeated: false };
}
