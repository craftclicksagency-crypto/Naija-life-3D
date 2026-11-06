import { useSyncExternalStore } from 'react';
import { DEFAULT_DISTRICT, districtById, type DistrictDef } from '@naija-life/shared';

/**
 * The location (district) the player is in. One location is mounted at a time; gameplay stores
 * that are location-specific (interactables, vehicles, physics) read it. Abuja Estate is the
 * default; nothing changes for it unless the player travels.
 */
interface State { id: string; phase: 'ready' | 'loading' }
let state: State = { id: DEFAULT_DISTRICT, phase: 'ready' };
const listeners = new Set<() => void>();

export const activeLocation = {
  get: () => state,
  district: (): DistrictDef => districtById(state.id) ?? districtById(DEFAULT_DISTRICT)!,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  set(next: Partial<State>) {
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  },
};

export const activeLocationId = () => state.id;
export function useActiveLocation() {
  return useSyncExternalStore(activeLocation.subscribe, () => state, () => state);
}
