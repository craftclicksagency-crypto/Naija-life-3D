/**
 * Level-of-detail choice for the optimised vehicles (F08.2-A pilot, 17 Dec 2026; pure, tests/geo/vehicle-lods.test.ts).
 *
 * The level follows the car's size on screen: the projected radius of its bounding sphere in CSS pixels, so a phone's
 * smaller screen switches sooner than a desktop. Level 0 above LOD_PX[0] pixels, 1 above LOD_PX[1], 2 above LOD_PX[2],
 * 3 below. On a 720-pixel-tall view with the game's 50° camera that is about 32 / 76 / 175 m for a car, 61 / 143 / 331 m
 * for the bus and 14 / 33 / 76 m for a bike. A switch to a coarser level waits until the car is 15% smaller than the
 * boundary, a switch back until it is 15% larger, so a car resting on a boundary does not flicker between levels.
 */
export const LOD_PX = [70, 30, 13] as const;
export const LOD_BAND = 1.15;
/** Least time between two level changes of one car (seconds). */
export const LOD_DWELL = 0.5;

/** Projected radius in CSS pixels of a sphere of `radius` at `distance`, for a camera of `fovDeg` and a view `heightPx` tall. */
export function projectedPixels(radius: number, distance: number, fovDeg: number, heightPx: number): number {
  return (radius * heightPx / 2) / (Math.max(0.1, distance) * Math.tan((fovDeg * Math.PI) / 360));
}

/** The level for a car `px` pixels in radius, currently at level `current` (0–3). */
export function lodForPixels(px: number, current: number): number {
  for (let i = 0; i < 3; i++) {
    // at or finer than this boundary now: stay until the car is a band smaller; coarser now: wait until a band larger
    const threshold = LOD_PX[i] * (current <= i ? 1 / LOD_BAND : LOD_BAND);
    if (px > threshold) return i;
  }
  return 3;
}
