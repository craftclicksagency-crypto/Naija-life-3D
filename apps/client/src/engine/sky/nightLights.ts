import type * as THREE from 'three';

/**
 * What the worlds hand to the sky so that it can be dark or wet there (applied by WorldSky.tsx):
 * materials that glow at night, that are drawn without lighting, or that shine when wet, and where the street lamps hang.
 * Only values of existing materials change. Each call returns its undo, for things that go away with their world.
 */
type Colour = [number, number, number];
export interface Lamp { /** The lamp head. */ x: number; y: number; z: number }

const glowing = new Map<THREE.MeshStandardMaterial, { day: number; night: number }>();
const unlit = new Map<THREE.MeshBasicMaterial, { base: Colour; night?: number }>();
const wet = new Map<THREE.MeshStandardMaterial, { roughness: number; base: Colour; shine: number }>();
const lampSets = new Set<Lamp[]>();
let lampsChanged = 0;

/** The material's own light goes from `day` to `night` strength. */
export function glowAtNight(m: THREE.MeshStandardMaterial, night: number, day = m.emissiveIntensity) {
  if (!glowing.has(m)) glowing.set(m, { day, night });
  return () => { glowing.delete(m); };
}
/** Drawn without lighting: darkens with the hour. `night`: things lit from inside are this much brighter at night instead. */
export function followDaylight(m: THREE.MeshBasicMaterial, night?: number) {
  if (!unlit.has(m)) unlit.set(m, { base: m.color.toArray() as Colour, night });
  return () => { unlit.delete(m); };
}
/** Road surfaces: darker and shinier when wet. */
export function wetWithRain(m: THREE.MeshStandardMaterial, shine = 0.46) {
  if (!wet.has(m)) wet.set(m, { roughness: m.roughness, base: m.color.toArray() as Colour, shine });
  return () => { wet.delete(m); };
}
export function addLamps(lamps: Lamp[]) { lampSets.add(lamps); lampsChanged++; return () => { lampSets.delete(lamps); lampsChanged++; }; }
export const lampVersion = () => lampsChanged;
export const allLamps = (): Lamp[] => [...lampSets].flat();

/** Uniform shared by shaders that light their own windows. */
export const nightUniform = { value: 0 };

/** Puts the hour and the rain on everything above. `tint`: what unlit things are multiplied with. */
export function applyToMaterials(lamps: number, tint: Colour, wetness: number) {
  nightUniform.value = lamps;
  for (const [m, g] of glowing) m.emissiveIntensity = g.day + (g.night - g.day) * lamps;
  for (const [m, u] of unlit) {
    const [r, g, b] = u.base;
    if (u.night === undefined) m.color.setRGB(r * tint[0], g * tint[1], b * tint[2]);
    else { const k = u.night * lamps; m.color.setRGB(r * (tint[0] * (1 - lamps) + k), g * (tint[1] * (1 - lamps) + k * 0.8), b * (tint[2] * (1 - lamps) + k * 0.52)); }
  }
  for (const [m, w] of wet) {
    const dark = 1 - 0.42 * wetness;
    m.roughness = w.roughness + (w.shine - w.roughness) * wetness;
    m.color.setRGB(w.base[0] * dark, w.base[1] * dark, w.base[2] * dark);
  }
}
