/**
 * Seeded architectural variation across the district (dev viewer only). Pure data and a
 * deterministic pick per OSM id: the same building always gets the same look, different buildings
 * look different. Colours, roof materials and roof styles are ARTISTIC, chosen from combinations
 * common in Abuja / modern Nigerian urban building (muted, sun-faded; no saturated brights).
 *
 * Constraints: never changes the footprint, recorded height, storey count or storefront rule; a roof
 * style is only used where it fits the footprint (gable: plain rectangles; flat parapet: any) and the
 * ridge or parapet stays within the same recorded top. No OSM roof:shape tags exist in the benchmark,
 * so no verified roof shape is replaced.
 */
import type { FamilyId } from './familyPresets.ts';

type Weighted<T> = [T, number][];

/** Wall colours (sRGB) and finishes (texture-array layer names). */
export const WALLS: Weighted<{ name: string; hex: string }> = [
  [{ name: 'cream', hex: '#E4D6BC' }, 18], [{ name: 'warm white', hex: '#EEE8DC' }, 16], [{ name: 'light grey', hex: '#C9C7C2' }, 12],
  [{ name: 'sand', hex: '#D8C6A2' }, 14], [{ name: 'beige', hex: '#D9CBB2' }, 14], [{ name: 'soft peach', hex: '#DDB896' }, 12],
  [{ name: 'muted earth', hex: '#B89B7A' }, 8], [{ name: 'stone grey', hex: '#A8A39B' }, 6],
];
export const FINISHES: Weighted<'plaster' | 'stucco' | 'greyPlaster'> = [['plaster', 55], ['stucco', 30], ['greyPlaster', 15]];
/** Roof colours: long-span and stone-coated sheets as sold in Nigeria. */
export const ROOFS: Weighted<{ name: string; hex: string }> = [
  [{ name: 'dark charcoal', hex: '#3B3D40' }, 18], [{ name: 'terracotta red', hex: '#A4453A' }, 20], [{ name: 'deep brown', hex: '#5A3B2A' }, 14],
  [{ name: 'slate grey', hex: '#5E666E' }, 14], [{ name: 'muted green', hex: '#4F6B55' }, 10], [{ name: 'dark blue', hex: '#2F4A6B' }, 12],
  [{ name: 'aluminium', hex: '#C9C4BE' }, 6], [{ name: 'brick red', hex: '#7E3A2E' }, 6],
];
/** 0 long-span box profile (existing), 1 stone-coated tile, 2 standing seam. */
export const ROOF_MATERIALS: Weighted<0 | 1 | 2> = [[0, 50], [1, 35], [2, 15]];
export const ROOF_MATERIAL_NAMES = ['long-span box profile', 'stone-coated tile', 'standing seam'];
/** Window-frame colours (aluminium, painted steel). */
export const FRAMES: Weighted<{ name: string; hex: string }> = [
  [{ name: 'white', hex: '#EEE8DC' }, 16], [{ name: 'black', hex: '#141418' }, 16], [{ name: 'bronze', hex: '#5B4A3A' }, 18],
  [{ name: 'maroon', hex: '#5A1A20' }, 14], [{ name: 'charcoal', hex: '#3A3C40' }, 14], [{ name: 'mill aluminium', hex: '#A9ABAD' }, 10],
];
/** Door colours (index 0 = the approved dark bronze). Shared with the facade shader. */
export const DOORS: { name: string; linear: [number, number, number] }[] = [
  { name: 'dark bronze', linear: [0.045, 0.028, 0.018] }, { name: 'mahogany', linear: [0.09, 0.035, 0.018] },
  { name: 'black', linear: [0.012, 0.012, 0.013] }, { name: 'deep green', linear: [0.018, 0.045, 0.028] },
  { name: 'steel grey', linear: [0.09, 0.095, 0.1] }, { name: 'white', linear: [0.62, 0.6, 0.56] },
];
/** Plinth finishes (texture-array layer names). */
export const PLINTHS: Weighted<'stoneBlock' | 'granite' | 'stoneTile'> = [['stoneBlock', 45], ['granite', 35], ['stoneTile', 20]];

export interface Variation {
  wall: { name: string; hex: string };
  finish: 'plaster' | 'stucco' | 'greyPlaster';
  roof: { name: string; hex: string };
  roofMaterial: 0 | 1 | 2;
  /** Preferred roof style; buildMassing applies it only where it fits. */
  roofStyle: 'hip' | 'gable' | 'flat-parapet';
  frame: { name: string; hex: string };
  door: number;
  plinth: 'stoneBlock' | 'granite' | 'stoneTile';
  /** Premium design family for a selected few (ARTISTIC); most buildings get none. */
  family: FamilyId | null;
}

function rngOf(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pick<T>(r: () => number, items: Weighted<T>): T {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [v, w] of items) if ((x -= w) < 0) return v;
  return items[items.length - 1][0];
}

/**
 * The variation of one building (deterministic in its OSM id and a salt used by the district plan
 * to re-pick). `archetype`/`storefront`/`storeys` decide which roof styles and families fit.
 */
export function variationFor(osmId: number, archetype: string, storefront: boolean, storeys: number, salt = 0): Variation {
  const r = rngOf((Math.imul(osmId, 0x9e3779b1) ^ 0x5bd1e995) + Math.imul(salt, 0x85ebca6b));
  const wall = pick(r, WALLS), finish = pick(r, FINISHES), roof = pick(r, ROOFS), roofMaterial = pick(r, ROOF_MATERIALS);
  const frame = pick(r, FRAMES), door = Math.floor(r() * DOORS.length), plinth = pick(r, PLINTHS);
  let roofStyle: Variation['roofStyle'] = archetype === 'H' ? pick(r, [['hip', 60], ['gable', 30], ['flat-parapet', 10]])
    : archetype === 'C' ? pick(r, [['hip', 60], ['gable', 20], ['flat-parapet', 20]])
    : archetype === 'P' ? pick(r, [['hip', 60], ['flat-parapet', 40]]) : 'hip';
  // Premium designs for a selected few; ordinary buildings stay ordinary.
  const f = r();
  let family: FamilyId | null = null;
  if (archetype === 'H' && !storefront) {
    family = f < 0.06 ? 'luxury-villa' : f < 0.18 && storeys > 1 ? 'duplex' : f < 0.32 ? 'modern-detached' : f < 0.44 ? 'contemporary' : f < 0.62 ? 'standard-residential' : null;
    if (family === 'contemporary') roofStyle = 'flat-parapet';
    if (family === 'luxury-villa' && roofStyle === 'flat-parapet') roofStyle = 'hip';
  } else if (archetype === 'P') family = storefront ? (f < 0.3 ? 'shopping-plaza' : f < 0.45 ? 'mixed-use' : f < 0.65 ? 'plaza-classic' : f < 0.85 ? 'plaza-stone' : null) : (f < 0.3 ? 'plaza-classic' : f < 0.55 ? 'plaza-stone' : null);
  else if (storefront && archetype === 'C') family = f < 0.45 ? 'commercial' : f < 0.65 ? 'mixed-use' : null;
  else if (storefront && archetype === 'R') family = f < 0.5 ? 'commercial' : null;
  else if (archetype === 'O') family = (['office', 'office-glass', 'office-punched'] as const)[Math.floor(f * 3)];
  return { wall, finish, roof, roofMaterial, roofStyle, frame, door, plinth, family };
}

export interface DistrictItem { osmId: number; x: number; z: number; archetype: string; storefront: boolean; storeys: number }
/**
 * Pick every building's look in OSM-id order: a new salt is tried while a neighbour within 40 m
 * already has the same wall colour, or the same roof colour and style, or (for houses) while a
 * luxury villa would exceed the cap or stand within 90 m of another; offices take different
 * facade presets in turn. Deterministic for a given set of buildings.
 */
export function pickDistrict(items: DistrictItem[], luxuryCap: number): Map<number, Variation> {
  const out = new Map<number, Variation>();
  const placed: { it: DistrictItem; v: Variation }[] = [];
  let luxury = 0, office = 0;
  const OFFICE: FamilyId[] = ['office', 'office-glass', 'office-punched'];
  for (const it of items) {
    const near = placed.filter((q) => Math.hypot(q.it.x - it.x, q.it.z - it.z) < 40);
    let best: Variation | null = null;
    for (let salt = 0; salt < 16; salt++) {
      const v = variationFor(it.osmId, it.archetype, it.storefront, it.storeys, salt);
      if (v.family === 'luxury-villa' && (luxury >= luxuryCap || placed.some((q) => q.v.family === 'luxury-villa' && Math.hypot(q.it.x - it.x, q.it.z - it.z) < 90))) continue;
      best = best ?? v;
      const clash = near.some((q) => q.v.wall.name === v.wall.name || (q.v.roof.name === v.roof.name && q.v.roofStyle === v.roofStyle));
      if (!clash) { best = v; break; }
    }
    if (!best) best = { ...variationFor(it.osmId, it.archetype, it.storefront, it.storeys, 99), family: null };
    if (it.archetype === 'O') best = { ...best, family: OFFICE[office++ % OFFICE.length] };
    if (best.family === 'luxury-villa') luxury++;
    out.set(it.osmId, best);
    placed.push({ it, v: best });
  }
  return out;
}
