import { useSyncExternalStore } from 'react';
import { vehicleModels } from '../world/vehicles/vehicleAdapter';
import { vehicleOccupancy } from './vehicleOccupancy';
import { EMPTY_OWNERSHIP, isOwnershipState, myCar, vehicleAvailability, type OwnedVehicle, type OwnershipState } from './vehicleOwnershipCore';

/**
 * The player's owned vehicles (saved with the game). Empty until the player gets a car: purchases
 * and deliveries arrive with the new vehicle models. A car is drivable only when its model is
 * registered through the vehicle adapter (world/vehicles/vehicleAdapter.ts), so the old models are never used.
 */
let state: OwnershipState = EMPTY_OWNERSHIP;
const listeners = new Set<() => void>();
const commit = (s: OwnershipState) => { state = s; listeners.forEach((l) => l()); };

/** Model installed for play: only replacement models registered through the vehicle adapter (never the old models). */
export const modelReady = (typeId: string) => vehicleModels.isReady(typeId);

export const vehicleOwnership = {
  get: () => state,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  snapshot: (): OwnershipState => JSON.parse(JSON.stringify(state)),
  /** Restore from a save; anything invalid leaves no cars (never a guessed car). A car saved while driven is parked where it was. */
  hydrate(saved: unknown) {
    if (!isOwnershipState(saved)) { commit(EMPTY_OWNERSHIP); return; }
    const s: OwnershipState = JSON.parse(JSON.stringify(saved));
    for (const v of s.vehicles) if (v.status === 'in-use') v.status = 'parked';
    commit(s);
  },
  /** Where an owned car is now (area and world pose); kept while it is driven, so a save puts it back there. */
  setPose(id: string, parked: NonNullable<OwnedVehicle['parked']>) {
    const v = state.vehicles.find((x) => x.id === id);
    if (!v) return;
    const p = v.parked;
    if (p && p.districtId === parked.districtId && Math.abs(p.x - parked.x) < 0.05 && Math.abs(p.z - parked.z) < 0.05 && Math.abs(p.yaw - parked.yaw) < 0.01) return;
    commit({ ...state, vehicles: state.vehicles.map((x) => (x.id === id ? { ...x, parked } : x)) });
  },
  setStatus(id: string, status: OwnedVehicle['status']) {
    if (state.vehicles.find((x) => x.id === id)?.status === status) return;
    commit({ ...state, vehicles: state.vehicles.map((x) => (x.id === id ? { ...x, status } : x)) });
  },
  reset() { commit(EMPTY_OWNERSHIP); },
  myCar: (districtId: string) => myCar(state, { modelReady, districtId, occupiedByPlayer: vehicleOccupancy.get().occupied?.instanceId ?? null }),
  availability: (v: OwnedVehicle, districtId: string) => vehicleAvailability(v, { modelReady, districtId, occupiedByPlayer: vehicleOccupancy.get().occupied?.instanceId ?? null }),
  /** Choose which car "My Car" uses first. */
  setPreferred(id: string) {
    const v = state.vehicles.find((x) => x.id === id);
    if (v) commit({ ...state, vehicles: [v, ...state.vehicles.filter((x) => x.id !== id)] });
  },
  /** Add a car (gameplay: purchase or delivery). Development tools use it to test the gating. */
  add(v: OwnedVehicle) { commit({ ...state, vehicles: [...state.vehicles.filter((x) => x.id !== v.id), v] }); },
};
export const useOwnedVehicles = () => useSyncExternalStore(vehicleOwnership.subscribe, vehicleOwnership.get, vehicleOwnership.get);

if (import.meta.env?.DEV) (window as unknown as { __ownership: unknown }).__ownership = vehicleOwnership;
