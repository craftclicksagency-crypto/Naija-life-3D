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
const listeners = new Set<() => void>();

export const cameraMode = {
  get: () => mode,
  set(next: CameraMode) {
    if (next === mode) return;
    mode = next;
    try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
    listeners.forEach((l) => l());
  },
  toggle() { cameraMode.set(mode === 'first' ? 'third' : 'first'); },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useCameraMode = () => useSyncExternalStore(cameraMode.subscribe, () => mode, () => mode);
