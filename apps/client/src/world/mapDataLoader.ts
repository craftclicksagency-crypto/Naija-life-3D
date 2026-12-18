import type { FctData, MappedRoads, NationalData, PlacesSearchIndex, StatesDetail, StreetData } from '@naija-life/shared';

/**
 * On-demand loading of the national map data (apps/client/public/geo, built by tools/geo): nothing
 * is fetched until the map opens, the detailed layers only when the view needs them, and each file
 * once per session (in-flight requests are shared). Street-level files are listed in
 * geo/streets/index.json, so a newly mapped district is added as data, without rebuilding the game.
 */
const BASE = `${import.meta.env.BASE_URL ?? '/'}geo/`;
const cache = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(BASE + path).then((r) => { if (!r.ok) throw new Error(`${r.status} ${path}`); return r.json() as Promise<T>; });
    p.catch(() => cache.delete(path)); // allow a retry after a failure
    cache.set(path, p);
  }
  return p;
}

export interface StreetIndex { districts: { districtId: string; file: string; bbox: [number, number, number, number] }[] }
export interface PlacesIndex { attribution: string; note: string; total: number; totals: Record<string, number>; files: { iso: string; name: string; file: string; count: number }[]; coverage: Record<string, Record<string, number>>; landmarks: number }
export interface PlacesFile { iso?: string; cols: string[]; rows: unknown[][] }

export const mapData = {
  national: () => load<NationalData>('ng-national.json'),
  states: () => load<StatesDetail>('ng-states.json'),
  fct: () => load<FctData>('ng-fct.json'),
  streetIndex: () => load<StreetIndex>('streets/index.json'),
  streets: (file: string) => load<StreetData>(`streets/${file}`),
  mappedRoads: (file: string) => load<MappedRoads>(`streets/${file}`),
  placesIndex: () => load<PlacesIndex>('places/index.json'),
  landmarks: () => load<PlacesFile>('places/landmarks.json'),
  statePlaces: (file: string) => load<PlacesFile>(`places/${file}`),
  placesSearch: () => load<PlacesSearchIndex>('places/search.json'),
};
