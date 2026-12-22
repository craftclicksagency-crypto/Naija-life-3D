/**
 * One-shot request to place the local player (consumed by LocalPlayer on its next frame).
 * Used by dev/test setup, road travel arrivals and entering or leaving the Estate's uploaded
 * buildings (world/buildings/estateInteractions.ts); leaving a vehicle has its own store.
 */
export interface PlayerPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

let pending: PlayerPlacement | null = null;
/** Camera heading to snap to after a placement (a few frames, so it lands after the player has moved). */
let cameraYaw: { yaw: number; frames: number } | null = null;

export const playerPlacement = {
  request(p: PlayerPlacement) {
    pending = p;
  },
  /** Place the player and put the camera straight behind them (no swing through walls). */
  requestWithCamera(p: PlayerPlacement) {
    pending = p;
    cameraYaw = { yaw: p.yaw, frames: 3 };
  },
  /** Swing the camera round to look along `yaw` (from behind that heading), without moving the player. */
  faceCamera(yaw: number) {
    cameraYaw = { yaw, frames: 3 };
  },
  /** ThirdPersonCamera: the heading to snap behind this frame, if any. */
  takeCameraYaw(): number | null {
    if (!cameraYaw) return null;
    const y = cameraYaw.yaw;
    if (--cameraYaw.frames <= 0) cameraYaw = null;
    return y;
  },
  take(): PlayerPlacement | null {
    const p = pending;
    pending = null;
    return p;
  },
};
