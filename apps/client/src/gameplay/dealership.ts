import { economy } from './demoEconomy';
import { vehicleOwnership } from './vehicleOwnership';
import { buyCar, type PurchaseResult } from './dealershipCore';
import { CAR_PRICES, newPlate } from './vehicleEconomy';
import { kerbsideSpot } from './carDelivery';
import { fleetSpecOf } from '../world/vehicles/fleet';

/**
 * The car dealership (phone app): prices from the game economy (gameplay/vehicleEconomy.ts), the wallet,
 * ownership (saved with the game) and delivery by the road near the player. One purchase id per confirm.
 */
let seq = 0;
export const newPurchaseId = () => `${Date.now().toString(36)}_${(++seq).toString(36)}`;

export const dealership = {
  price: (typeId: string) => CAR_PRICES[typeId] ?? null,
  buy(typeId: string, purchaseId: string): PurchaseResult {
    const result = buyCar({
      price: (t) => CAR_PRICES[t] ?? null,
      name: (t) => fleetSpecOf(t)?.name ?? null,
      available: (t) => !!fleetSpecOf(t)?.roles.includes('owned'),
      owned: () => vehicleOwnership.get().vehicles,
      add: (v) => vehicleOwnership.add(v),
      chargeOnce: (key, amount, description) => { const r = economy.chargeOnce(key, 'car_dealership', 'Car dealership', description, amount); return r.ok ? { ok: true } : { ok: false, message: r.message }; },
      deliverySpot: (t) => kerbsideSpot(t, { minDist: 5, maxDist: 70 }),
      plate: newPlate,
    }, typeId, purchaseId);
    if (result.ok) {
      const carName = fleetSpecOf(typeId)?.name ?? typeId;
      economy.addClout(50, `Bought ${carName}`);
      economy.postGist({
        tag: 'WHIP',
        headline: `New ${carName} Spotted in Abuja! 🏎️`,
        body: `Fresh off the lot with plate ${result.vehicle.plate} — street clout +50 ⭐!`,
        cloutDelta: 50,
      });
    }
    return result;
  },
};

if (import.meta.env?.DEV) (window as unknown as { __dealership: unknown }).__dealership = { ...dealership, newPurchaseId };
