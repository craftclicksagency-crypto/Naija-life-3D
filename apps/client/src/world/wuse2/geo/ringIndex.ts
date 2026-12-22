/**
 * Is a point within a distance of any of many outlines (buildings, forecourts)? Each outline's extent is kept, so
 * only those that could be near are measured; the answer is the same as measuring all of them. Pure.
 */
import { distToRing, type XZ } from './streetFurniture.ts';

/** `rings` may grow afterwards (a section's forecourts arrive late); rings already in it must not change. */
export function ringsWithin(rings: XZ[][]) {
  const box: number[] = [];
  /** Any outline nearer than `margin` (inside counts as negative); `orEqual` includes exactly `margin`. */
  return (x: number, z: number, margin: number, orEqual = false): boolean => {
    for (let i = box.length / 4; i < rings.length; i++) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [a, b] of rings[i]) { if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < z0) z0 = b; if (b > z1) z1 = b; }
      box.push(x0, z0, x1, z1);
    }
    for (let i = 0; i < rings.length; i++) {
      const k = i * 4;
      if (x < box[k] - margin || x > box[k + 2] + margin || z < box[k + 1] - margin || z > box[k + 3] + margin) continue;
      const d = distToRing([x, z], rings[i]);
      if (d < margin || (orEqual && d === margin)) return true;
    }
    return false;
  };
}
