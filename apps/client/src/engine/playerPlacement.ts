/**
 * One-shot request to place the local player (consumed by LocalPlayer on its next frame).
 * Used by dev/test setup only; gameplay placements (e.g. leaving a vehicle) go through
 * their own stores.
 */
export interface PlayerPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

let pending: PlayerPlacement | null = null;

export const playerPlacement = {
  request(p: PlayerPlacement) {
    pending = p;
  },
  take(): PlayerPlacement | null {
    const p = pending;
    pending = null;
    return p;
  },
};
