/**
 * Daylight that every world and every graphics level shares. None of it costs frame time, so lower graphics levels must not
 * look darker or flatter because of it, and a world must look the same whether the game starts there or the player travels there.
 */
export const DAYLIGHT = {
  /** Exposure before ACES filmic tone mapping. */
  exposure: 1.08,
  /** Strength of the light and reflections that come from the sky. */
  skyLight: 0.85,
  /** Light haze over distance (FogExp2) in districts without their own. */
  haze: { color: '#d8e3ea', density: 0.00065 },
} as const;
