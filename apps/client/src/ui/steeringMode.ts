import { useSyncExternalStore } from 'react';

/** How the on-screen driving controls steer: a wheel to turn, or left / right arrows. Remembered on this device. */
export type SteeringMode = 'wheel' | 'arrows';
const KEY = 'naija-life-3d.steeringMode';
let mode: SteeringMode = (() => { try { return localStorage.getItem(KEY) === 'arrows' ? 'arrows' : 'wheel'; } catch { return 'wheel'; } })();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function toggleSteeringMode() {
  mode = mode === 'wheel' ? 'arrows' : 'wheel';
  try { localStorage.setItem(KEY, mode); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}
export const useSteeringMode = () => useSyncExternalStore(subscribe, () => mode, () => mode);
