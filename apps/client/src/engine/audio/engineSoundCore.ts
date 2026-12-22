/**
 * What a car's engine is doing at a speed: gear, revs and how loud it is (pure; tests/geo/engine-sound.test.ts).
 * Game values that make each kind of car sound different; not measurements of real engines.
 */
export type EngineKind = 'four' | 'six' | 'eight' | 'diesel' | 'bike' | 'electric';
export interface EngineSpec { idle: number; redline: number; /** Firing pulses per turn of the engine. */ pulses: number; gears: number; level: number }
export const ENGINES: Record<EngineKind, EngineSpec> = {
  four: { idle: 820, redline: 6200, pulses: 2, gears: 5, level: 0.8 },
  six: { idle: 740, redline: 6400, pulses: 3, gears: 5, level: 0.9 },
  eight: { idle: 640, redline: 5600, pulses: 4, gears: 5, level: 1 },
  diesel: { idle: 560, redline: 2700, pulses: 3, gears: 5, level: 1 },
  bike: { idle: 1250, redline: 9800, pulses: 1, gears: 5, level: 0.85 },
  electric: { idle: 0, redline: 12000, pulses: 1, gears: 1, level: 0.4 },
};
const BY_TYPE: Record<string, EngineKind> = {
  eqs_580_2021: 'electric', cybertruck: 'electric',
  firebird_1970: 'eight', century_1997: 'eight', escalade_2021: 'eight', suburban: 'eight', cullinan: 'eight', dawn_2016: 'eight', sport_gt: 'eight',
};
const BY_CLASS: Record<string, EngineKind> = { motorcycle: 'bike', minibus: 'diesel', coupe: 'six', suv: 'six', saloon: 'four', hatchback: 'four' };
export const engineKindOf = (type: string, vehicleClass: string | undefined): EngineKind => BY_TYPE[type] ?? BY_CLASS[vehicleClass ?? ''] ?? 'four';

/** Top speed of a gear, as a part of the car's top speed (the last one reaches it at 85 % of the revs). */
const gearTop = (e: EngineSpec, gear: number, top: number) => (top / 0.85) * Math.pow(gear / e.gears, 1.2);
export interface Revs { gear: number; rpm: number; /** 0 at idle … 1 at the red line. */ rise: number }
/** `load`: how hard it pulls (0 … 1): it changes up later. `gear`: the one it was in, so it does not hunt between two. */
export function revsAt(e: EngineSpec, speed: number, top: number, load: number, gear = 1): Revs {
  const v = Math.abs(speed), upAt = 0.5 + 0.35 * Math.max(0, Math.min(1, load));
  let g = Math.max(1, Math.min(e.gears, gear));
  while (g < e.gears && v > gearTop(e, g, top) * upAt) g++;
  while (g > 1 && v < gearTop(e, g - 1, top) * (upAt - 0.14)) g--;
  const rpm = Math.max(e.idle, Math.min(e.redline, (e.redline * v) / gearTop(e, g, top)));
  return { gear: g, rpm, rise: (rpm - e.idle) / (e.redline - e.idle) };
}
/** The nearest cars within earshot: `max` of them, the player's own first. */
export function nearestCars<T extends { d: number; own: boolean }>(cars: T[], max: number, reach: number): T[] {
  return cars.filter((c) => c.own || c.d < reach).sort((a, b) => Number(b.own) - Number(a.own) || a.d - b.d).slice(0, max);
}
