import { useSyncExternalStore } from 'react';

/**
 * Walking camera mode: first-person (eye level, the default for walking and exploration) or
 * third-person (the original orbit camera). The choice is remembered on this device. In a vehicle
 * the exterior third-person view is always used (no interior camera until suitable vehicle assets).
 */
export type CameraMode = 'first' | 'third';
const KEY = 'naija-life-3d.cameraMode';
const read = (): CameraMode => { try { return localStorage.getItem(KEY) === 'third' ? 'third' : 'first'; } catch { return 'first'; } };

let mode: CameraMode = read();
/** True while first person is swapped for a moment's third-person view (sitting, lying, a gesture): never saved. */
let held = false;
const listeners = new Set<() => void>();

export const cameraMode = {
  get: () => mode,
  set(next: CameraMode) {
    held = false;
    if (next === mode) return;
    mode = next;
    try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
  },
  /**
   * Show the player from outside for a moment, without changing the saved choice (closing the game meanwhile still
   * comes back in first person). True when this call switched the view: the caller then calls release().
   */
  hold(): boolean {
    if (mode !== 'first') return false;
    held = true;
    mode = 'third';
    listeners.forEach((l) => l());
    return true;
  },
  /** Back to first person after hold(), unless the player picked a view themselves in the meantime. */
  release() {
    if (!held) return;
    held = false;
    mode = 'first';
    listeners.forEach((l) => l());
  },
  toggle() { cameraMode.set(mode === 'first' ? 'third' : 'first'); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useCameraMode = () => useSyncExternalStore(cameraMode.subscribe, () => mode, () => mode);
