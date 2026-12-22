/**
 * Map destinations: one list built from the national map data (FCT districts, cities and towns,
 * neighbourhoods), the street-level points of interest of playable areas (OpenStreetMap) and the
 * game's own places, with search and category filters.
 *
 * Every destination says how far the player can get to it:
 *  - 'here'      inside the playable area the player is in, or one joined to it by road: a journey can start now;
 *  - 'playable'  inside another playable area: go there first (Locations), then travel;
 *  - 'mapped'    on the map only: shown, but no journey can start.
 */
import { inBBox, labelPoint, type FctData, type NationalData, type StatesDetail, type StreetData } from './nationalMap.ts';
import { districtById } from './worldRegistry.ts';
import { geoToWorld } from './geo.ts';

export type DestCategory =
  | 'district' | 'city' | 'neighbourhood'
  | 'landmark-major' | 'landmark-minor'
  | 'banks' | 'health' | 'hotels' | 'food' | 'recreation' | 'shopping' | 'work' | 'public' | 'transport' | 'other';

export const DEST_CATEGORIES: { id: DestCategory; label: string; icon: string }[] = [
  { id: 'district', label: 'Districts', icon: '🏙️' },
  { id: 'city', label: 'Cities & towns', icon: '🌆' },
  { id: 'neighbourhood', label: 'Neighbourhoods', icon: '🏘️' },
  { id: 'landmark-major', label: 'Major landmarks', icon: '🏛️' },
  { id: 'landmark-minor', label: 'Landmarks', icon: '📍' },
  { id: 'banks', label: 'Banks & ATMs', icon: '🏦' },
  { id: 'health', label: 'Hospitals & pharmacies', icon: '🏥' },
  { id: 'hotels', label: 'Hotels & guesthouses', icon: '🏨' },
  { id: 'food', label: 'Restaurants & cafés', icon: '🍽️' },
  { id: 'recreation', label: 'Recreation', icon: '🏊' },
  { id: 'shopping', label: 'Shops & markets', icon: '🛍️' },
  { id: 'work', label: 'Business & industry', icon: '🏭' },
  { id: 'public', label: 'Schools & public services', icon: '🏫' },
  { id: 'transport', label: 'Transport terminals', icon: '🚉' },
  { id: 'other', label: 'Other places', icon: '•' },
];

export type Reach = 'here' | 'playable' | 'mapped';
export interface Destination {
  id: string;
  name: string;
  category: DestCategory;
  lat: number;
  lon: number;
  /** Where it is, for the list ("Wuse II", "Kano", …). */
  area: string;
  reach: Reach;
  /** Playable area and game position, for journeys (reach 'here' / 'playable'). */
  /** `roadsOnly`: FCT ground with its OSM roads and no buildings yet (Abuja build plan stage A1). */
  target: { districtId: string; x: number; z: number; roadsOnly?: boolean } | null;
  /** A short description ("Bank", "Generic kiosk", …). */
  detail: string;
  /** Opening hours as tagged in OpenStreetMap (never invented), if any. */
  hours?: string | null;
}

/** A place from the national places registry (OpenStreetMap; tools/geo/build-places.mjs). */
export interface RegistryPlace { name: string; cat: DestCategory; sub: string; lat: number; lon: number; osm: string; near: string | null; district: string | null; wd: string | null; oh: string | null; state: string }
/** Decode a compact places file ({ cols, rows }). */
export function decodePlaces(file: { iso?: string; cols: string[]; rows: unknown[][] }): RegistryPlace[] {
  const ix = (c: string) => file.cols.indexOf(c);
  const [n, c, s, la, lo, o, ne, di, w, oh, st] = ['name', 'cat', 'sub', 'lat', 'lon', 'osm', 'near', 'district', 'wd', 'oh', 'state'].map(ix);
  return file.rows.map((r) => ({ name: r[n] as string, cat: r[c] as DestCategory, sub: r[s] as string, lat: r[la] as number, lon: r[lo] as number, osm: r[o] as string, near: (r[ne] as string) ?? null, district: (r[di] as string) ?? null, wd: (r[w] as string) ?? null, oh: (r[oh] as string) ?? null, state: st >= 0 ? (r[st] as string) : (file.iso ?? '') }));
}

export interface GamePlace { id: string; name: string; category: DestCategory; districtId: string; x: number; z: number; lat: number; lon: number; detail: string }
export interface DestinationInput {
  national?: NationalData | null;
  states?: StatesDetail | null;
  fct?: FctData | null;
  streets?: StreetData[];
  gamePlaces?: GamePlace[];
  /** National places registry entries (already loaded states and the landmark index). */
  places?: RegistryPlace[];
  /** Playable district ids (registry status 'playable', geographic). */
  playable: string[];
  /** District the player is in, or null (outside the playable areas). */
  hereDistrict: string | null;
  /** Playable areas joined by road (e.g. Abuja Estate and Wuse II): reachable from each other. */
  connected?: string[];
  /** Map OSM district polygon id (slug) → registry district id. */
  districtIdOf?: (osmDistrictId: string) => string | null;
}

const OSM_DETAIL: Record<string, string> = { banks: 'Bank', health: 'Health care', hotels: 'Hotel', food: 'Food & drink', recreation: 'Recreation', shopping: 'Shop', work: 'Workplace', public: 'Public service', 'landmark-minor': 'Landmark' };

/** Inside a playable area's built ground: any of its 600 m sections (Wuse II Stage C.1), not only the first window. */
export const inBuiltArea = (s: StreetData, lon: number, lat: number) => (s.sections?.length ? s.sections : [s.playable]).some((b) => inBBox(b, lon, lat));

export function buildDestinations(inp: DestinationInput): Destination[] {
  const out: Destination[] = [];
  const linked = (a: string | null, b: string | null) => !!a && !!b && !!inp.connected?.includes(a) && inp.connected.includes(b);
  const reachOf = (districtId: string | null): Reach => (!districtId || !inp.playable.includes(districtId) ? 'mapped' : districtId === inp.hereDistrict || linked(districtId, inp.hereDistrict) ? 'here' : 'playable');
  const stateName = (id: string | null | undefined) => inp.national?.states.find((s) => s.id === id)?.name ?? '';
  for (const d of inp.fct?.districts ?? []) {
    const [lon, lat] = labelPoint(d);
    const reg = inp.districtIdOf?.(d.id) ?? null;
    out.push({ id: `district:${d.id}`, name: d.name, category: 'district', lat, lon, area: 'Abuja, FCT', reach: reach(reg), target: null, detail: d.zone ?? 'District' });
  }
  function reach(reg: string | null): Reach { return reachOf(reg); }
  for (const c of inp.national?.cities ?? []) out.push({ id: `place:${c.id}`, name: c.name, category: 'city', lat: c.lat, lon: c.lon, area: stateName(c.state), reach: 'mapped', target: null, detail: 'City' });
  for (const t of inp.states?.towns ?? []) out.push({ id: `place:${t.id}`, name: t.name, category: 'city', lat: t.lat, lon: t.lon, area: stateName(t.state), reach: 'mapped', target: null, detail: 'Town' });
  const districtName = (id: string | null) => inp.fct?.districts.find((d) => d.id === id)?.name ?? null;
  for (const p of inp.fct?.places ?? []) {
    if (p.kind === 'village' && !p.district) continue; // rural villages: shown on the map, not listed
    out.push({ id: `place:${p.id}`, name: p.name, category: 'neighbourhood', lat: p.lat, lon: p.lon, area: districtName(p.district) ?? 'FCT', reach: 'mapped', target: null, detail: p.kind === 'village' ? 'Village' : 'Neighbourhood' });
  }
  for (const s of inp.streets ?? []) {
    for (const p of s.pois) {
      const inside = inBuiltArea(s, p.lon, p.lat);
      const r = inside ? reachOf(s.districtId) : 'mapped';
      out.push({ id: `poi:${p.id}`, name: p.name, category: p.category as DestCategory, lat: p.lat, lon: p.lon, area: districtById(s.districtId)?.displayName ?? s.districtId, reach: r, target: r === 'mapped' ? null : { districtId: s.districtId, x: p.x, z: p.z }, detail: OSM_DETAIL[p.category] ?? 'Place' });
    }
  }
  // registry places (OSM): map-only unless inside a playable area's street data (those come from the street POIs above)
  const streetOsm = new Set((inp.streets ?? []).flatMap((s) => s.pois.map((p) => p.id.replace(/^osm-/, ''))));
  const stateNameIso = (iso: string) => inp.national?.states.find((s) => s.iso === iso)?.name ?? '';
  const seen = new Set<string>();
  for (const p of inp.places ?? []) {
    if (streetOsm.has(p.osm) || seen.has(p.osm)) continue;
    seen.add(p.osm);
    const where = p.district ? `${p.district}, Abuja` : [p.near, stateNameIso(p.state)].filter(Boolean).join(', ');
    // inside a playable area (its street data): reachable, at its game position
    const inArea = (inp.streets ?? []).find((s) => inBuiltArea(s, p.lon, p.lat));
    const r: Reach = inArea ? reachOf(inArea.districtId) : 'mapped';
    const w = r !== 'mapped' ? geoToWorld({ lat: p.lat, lon: p.lon }) : null;
    out.push({ id: `place-osm:${p.osm}`, name: p.name, category: p.cat, lat: p.lat, lon: p.lon, area: where, reach: r, target: w && inArea ? { districtId: inArea.districtId, x: w.x, z: w.z } : null, detail: p.sub, hours: p.oh });
  }
  for (const g of inp.gamePlaces ?? []) {
    const r = reachOf(g.districtId);
    out.push({ id: `game:${g.id}`, name: g.name, category: g.category, lat: g.lat, lon: g.lon, area: districtById(g.districtId)?.displayName ?? g.districtId, reach: r, target: r === 'mapped' ? null : { districtId: g.districtId, x: g.x, z: g.z }, detail: g.detail });
  }
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim();
/** The normalisation search uses (lower case, no accents, letters and digits only). */
export const searchNorm = norm;

/**
 * Per-state search index of the places registry (places/search.json, tools/geo/build-places.mjs):
 * every word of every place name (` word word … `), and the distinct areas and subcategories. It
 * tells the map which states can hold a match, so a search loads those states' places only.
 */
export interface PlacesSearchIndex { states: Record<string, { words: string; areas: string[]; subs: string[] }> }
/**
 * States whose places can match `query` in searchDestinations (a superset: never misses one). A
 * name matches when it contains the query, so every query word is inside some word of the name;
 * an area or subcategory matches by prefix.
 */
export function statesForQuery(index: PlacesSearchIndex, query: string): string[] {
  const q = norm(query);
  if (!q) return [];
  const tokens = q.split(/ +/);
  return Object.entries(index.states)
    .filter(([, s]) => tokens.every((t) => s.words.includes(t)) || s.areas.some((a) => a.startsWith(q)) || s.subs.some((x) => x.startsWith(q)))
    .map(([iso]) => iso);
}
const REACH_ORDER: Record<Reach, number> = { here: 0, playable: 1, mapped: 2 };

/** Search by name (word starts rank first), optional category, nearest first within each reach level. */
export function searchDestinations(list: Destination[], query: string, opts: { category?: DestCategory | null; near?: { lat: number; lon: number } | null; limit?: number } = {}): Destination[] {
  const q = norm(query);
  const scored: { d: Destination; score: number }[] = [];
  for (const d of list) {
    if (opts.category && d.category !== opts.category) continue;
    let score = 0;
    if (q) {
      const n = norm(d.name);
      if (n === q) score = 0;
      else if (n.startsWith(q)) score = 1;
      else if (n.split(' ').some((w) => w.startsWith(q))) score = 2;
      else if (n.includes(q) || norm(d.area).startsWith(q) || norm(d.detail).startsWith(q)) score = 3;
      else continue;
    }
    scored.push({ d, score });
  }
  const dist = (d: Destination) => (opts.near ? Math.hypot(d.lat - opts.near.lat, (d.lon - opts.near.lon) * Math.cos((d.lat * Math.PI) / 180)) : 0);
  scored.sort((a, b) => a.score - b.score || REACH_ORDER[a.d.reach] - REACH_ORDER[b.d.reach] || dist(a.d) - dist(b.d) || a.d.name.localeCompare(b.d.name));
  return scored.slice(0, opts.limit ?? 50).map((s) => s.d);
}
