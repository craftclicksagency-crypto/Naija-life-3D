import { useSyncExternalStore } from 'react';

/**
 * A full-screen screen (the wardrobe) is covering the world. While one is open the world canvas
 * stops drawing frames, the same as when the full map is open, so a phone is not rendering two 3D views.
 */
let open = 0;
const listeners = new Set<() => void>();

export const fullscreenOverlay = {
  /** Call when the screen opens; returns the function to call when it closes. */
  enter(): () => void {
    open++;
    listeners.forEach((l) => l());
    let done = false;
    return () => {
      if (done) return;
      done = true;
      open--;
      listeners.forEach((l) => l());
    };
  },
  isOpen: () => open > 0,
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useFullscreenOverlay = () => useSyncExternalStore(subscribe, fullscreenOverlay.isOpen, fullscreenOverlay.isOpen);
