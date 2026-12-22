import { useSyncExternalStore } from 'react';

/**
 * The top bar's area name while the player is somewhere the loaded area's own name would be wrong: FCT road-only ground
 * (Abuja build plan stage A1), named by its real OSM district ("Garki I · roads only"). Null everywhere else, where the
 * top bar keeps its usual label. Set by the Wuse II world's district HUD.
 */
let label: string | null = null;
const listeners = new Set<() => void>();
export const hudArea = {
  get: () => label,
  set(v: string | null) { if (v === label) return; label = v; listeners.forEach((l) => l()); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useHudArea = () => useSyncExternalStore(hudArea.subscribe, hudArea.get, hudArea.get);
