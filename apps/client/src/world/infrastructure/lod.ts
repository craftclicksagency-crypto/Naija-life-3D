/**
 * Which level of detail a bridge is drawn at (Stage C.4-A.2). Pure; only the dev preview calls it. The distance is from
 * the camera to the nearest part of the structure, not to its middle: a bridge is several hundred metres long.
 */
import { LOD_SPEC, type Lod } from './bridgeKit.ts';
import type { InterchangeContract } from './contract.ts';

/** a switch to a coarser level waits until this far past its distance, a switch back until this far inside it */
export const LOD_BAND = 0.1;
/** least time between two changes (seconds), so moving along a boundary does not flicker */
export const LOD_DWELL = 0.5;
const FROM = [LOD_SPEC[1].fromM, LOD_SPEC[2].fromM];

/** `scale`: below 1 switches sooner, for a small screen or a slow device. */
export function lodFor(distanceM: number, current: Lod, scale = 1): Lod {
  let l: Lod = 0;
  for (const i of [0, 1] as const) if (distanceM > FROM[i] * scale * (current > i ? 1 - LOD_BAND : 1 + LOD_BAND)) l = (i + 1) as Lod;
  return l;
}

/** Points along every deck and ramp, about `stepM` apart. */
export function footprint(c: InterchangeContract, stepM = 12): [number, number, number][] {
  const col = (k: string) => c.sectionColumns.indexOf(k), S = col('s'), X = col('x'), Y = col('y'), Z = col('z'), out: [number, number, number][] = [];
  for (const r of [...c.decks, ...c.ramps]) {
    let last = -Infinity;
    r.sections.forEach((q, i) => { if (q[S] - last >= stepM || i === r.sections.length - 1) { out.push([q[X], q[Y], q[Z]]); last = q[S]; } });
  }
  return out;
}
export function distanceTo(points: [number, number, number][], x: number, y: number, z: number) {
  let b = Infinity;
  for (const p of points) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < b) b = d; }
  return Math.sqrt(b);
}
