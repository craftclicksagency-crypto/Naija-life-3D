import { useSyncExternalStore } from 'react';
import type { VehiclePlacement } from '../world/vehicles/vehiclePlacements';

/**
 * The taxi currently in the world (one at a time): its placement, owned by the taxi provider
 * (gameplay/taxiDriver.ts) and drawn by the area it is in (world/vehicles/FleetVehicles.tsx).
 */
let current: VehiclePlacement | null = null;
let exit = false;
const listeners = new Set<() => void>();
export const TAXI_KEY = 'taxi';
export const taxiCar = {
  get: () => current,
  set(p: VehiclePlacement | null) { current = p; if (!p) exit = false; listeners.forEach((l) => l()); },
  /** The passenger may get out (the taxi has stopped at the destination, or before it leaves the pickup). */
  exitAllowed: () => exit,
  setExitAllowed(v: boolean) { exit = v; },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useTaxiCar = () => useSyncExternalStore(taxiCar.subscribe, taxiCar.get, taxiCar.get);
