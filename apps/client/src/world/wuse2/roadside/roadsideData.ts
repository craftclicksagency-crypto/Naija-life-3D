/**
 * Street lights, trees and extra traffic lights along Wuse II's roads (tools/geo/build-roadside.ts → public/geo/fictional/roadside.json).
 * ARTISTIC positions by rule; the roads are OpenStreetMap's. One small file for every section, read once. Pure apart from the fetch.
 */
/** The one switch for all of it (built with VITE_ROADSIDE=0 it is off): off leaves every road as it was (no file is read, nothing is drawn, no junction gets new signals). */
export const ROADSIDE = import.meta.env?.VITE_ROADSIDE !== '0';
export const TREE_KINDS = ['urban', 'palm', 'pine', 'conifer'] as const;
export interface RoadsideSignal {
  /** Negative: not an OpenStreetMap node. */
  osmNode: number;
  world: [number, number]; pole: [number, number];
  /** The approaches that get green together. */
  phase: string;
  road: { name: string | null; dir: [number, number]; widthM: number; oneway: boolean };
}
export interface RoadsideArea { /** x dm, z dm, y cm, yaw deg */ lights: number[]; /** x dm, z dm, y cm, height dm, kind, yaw deg */ trees: number[]; signals: RoadsideSignal[] }
export interface RoadsideFile { note: string; format: string; areas: Record<string, RoadsideArea> }
export interface RoadsideLight { x: number; y: number; z: number; yaw: number }
export interface RoadsideTree { x: number; y: number; z: number; height: number; kind: number; yaw: number }
export interface RoadsideSet { lights: RoadsideLight[]; trees: RoadsideTree[]; signals: RoadsideSignal[] }

const RAD = Math.PI / 180;
export function unpack(a: RoadsideArea): RoadsideSet {
  const lights: RoadsideLight[] = [], trees: RoadsideTree[] = [];
  for (let i = 0; i < a.lights.length; i += 4) lights.push({ x: a.lights[i] / 10, z: a.lights[i + 1] / 10, y: a.lights[i + 2] / 100, yaw: a.lights[i + 3] * RAD });
  for (let i = 0; i < a.trees.length; i += 6) trees.push({ x: a.trees[i] / 10, z: a.trees[i + 1] / 10, y: a.trees[i + 2] / 100, height: a.trees[i + 3] / 10, kind: a.trees[i + 4], yaw: a.trees[i + 5] * RAD });
  return { lights, trees, signals: a.signals };
}

const sets = new Map<string, RoadsideSet>();
const NONE: RoadsideSet = { lights: [], trees: [], signals: [] };
let file: Promise<RoadsideFile | null> | null = null;
/** A section's set (the same object every time, so its lamps are measured once). Without the file there is none. */
export async function roadsideOf(id: string): Promise<RoadsideSet> {
  if (!ROADSIDE) return NONE;
  file ??= fetch('/geo/fictional/roadside.json').then((r) => (r.ok ? (r.json() as Promise<RoadsideFile>) : null)).catch(() => null);
  const f = await file, known = sets.get(id);
  if (known) return known;
  const set = f?.areas[id] ? unpack(f.areas[id]) : NONE;
  sets.set(id, set);
  return set;
}
