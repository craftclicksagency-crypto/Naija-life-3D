/**
 * Abuja places and landmarks registry: schema, validation, an OSM import pipeline and the records
 * collected so far. Data only (no rendering).
 *
 * Evidence rules (enforced by validatePlace):
 *  - VERIFIED name or location needs a cited source (OSM element, official record, survey);
 *  - opening hours only with a source;
 *  - TYPICAL / ARTISTIC places (generic gameplay places) must be marked fictional and carry a
 *    generic descriptor as their name, never a real business name;
 *  - NOT_COLLECTED: the place is known to be wanted but no data has been gathered (no coordinates).
 * No coordinates, addresses, names or hours are invented: missing data stays null.
 */
import type { Evidence } from './worldRegistry.ts';
import type { ServiceKind } from './services.ts';

export type PlaceCategory =
  | 'major-landmark' | 'minor-landmark' | 'financial' | 'healthcare' | 'hospitality' | 'food'
  | 'commerce' | 'industry' | 'education-public' | 'religious-community';

export const SUBCATEGORIES: Readonly<Record<PlaceCategory, readonly string[]>> = {
  'major-landmark': ['national-monument', 'religious-landmark', 'government-complex', 'stadium', 'major-park', 'bridge-road-feature', 'public-attraction'],
  'minor-landmark': ['junction', 'roundabout', 'local-park', 'market', 'neighbourhood-landmark', 'community-centre', 'distinctive-building'],
  financial: ['bank', 'atm', 'microfinance', 'pos-kiosk', 'bureau-de-change'],
  healthcare: ['hospital', 'clinic', 'pharmacy', 'diagnostic-centre', 'dental-clinic'],
  hospitality: ['hotel', 'guesthouse', 'resort', 'swimming-pool', 'gym', 'sports-centre'],
  food: ['restaurant', 'cafe', 'buka', 'suya-spot', 'bakery', 'lounge', 'entertainment-venue'],
  commerce: ['shopping-mall', 'supermarket', 'market', 'retail-shop', 'car-dealership', 'filling-station', 'workshop'],
  industry: ['factory', 'industrial-estate', 'warehouse', 'logistics-depot', 'construction-facility'],
  'education-public': ['school', 'university', 'library', 'police-station', 'fire-station', 'government-office', 'transport-terminal'],
  'religious-community': ['mosque', 'church', 'community-facility'],
};

export interface PlaceSource { kind: 'osm' | 'official' | 'survey' | 'game-design' | 'general-knowledge'; ref: string; retrieved?: string }
export type PlaceStatus = 'not-collected' | 'collected' | 'in-game' | 'interactive' | 'playable';
/** 0 = not in the game, 1 = exterior + discovery marker, 2 = interactive service, 3 = fully playable. */
export type InteractionLevel = 0 | 1 | 2 | 3;

export interface PlaceRecord {
  id: string;
  /** Name as it appears in game; for fictional places a generic descriptor. */
  name: string | null;
  nameEvidence: Evidence;
  category: PlaceCategory;
  subcategory: string;
  /** District id (worldRegistry), or null until assigned from source data. */
  district: string | null;
  latLon: { lat: number; lon: number } | null;
  locationEvidence: Evidence;
  sources: PlaceSource[];
  /** Geometry or building association. */
  geometry: { kind: 'osm-building'; osmId: number } | { kind: 'osm-element'; ref: string } | { kind: 'point' } | null;
  exterior: { asset: string | null; evidence: Evidence };
  interior: 'none' | 'planned' | 'available';
  level: InteractionLevel;
  services: ServiceKind[];
  openingHours: string | null;
  openingHoursSource: string | null;
  activities: string[];
  status: PlaceStatus;
  /** True for generic gameplay places that represent a type, not a real business. */
  fictional: boolean;
  notes: string;
}

/** Generic descriptors allowed as names of fictional places (no business names). */
export const GENERIC_NAMES = ['Provisions kiosk', 'Suya spot', 'ATM', 'Pharmacy', 'Taxi rank', 'Bank branch', 'Clinic', 'Hotel', 'Restaurant', 'Supermarket', 'Filling station', 'Mechanic workshop', 'Swimming pool', 'Gym', 'Bakery', 'Café', 'Buka', 'POS kiosk', 'Bureau de change'];

export function validatePlace(p: PlaceRecord): string[] {
  const e: string[] = [];
  if (!SUBCATEGORIES[p.category]?.includes(p.subcategory)) e.push(`${p.id}: subcategory ${p.subcategory} not in ${p.category}`);
  const cited = p.sources.some((s) => s.kind === 'osm' || s.kind === 'official' || s.kind === 'survey');
  if (p.nameEvidence === 'VERIFIED' && !cited) e.push(`${p.id}: VERIFIED name without a cited source`);
  if (p.locationEvidence === 'VERIFIED' && (!p.latLon || !cited)) e.push(`${p.id}: VERIFIED location needs coordinates and a cited source`);
  if (p.openingHours && !p.openingHoursSource) e.push(`${p.id}: opening hours without a source`);
  if (p.locationEvidence === 'NOT_COLLECTED' && p.latLon) e.push(`${p.id}: NOT_COLLECTED but has coordinates`);
  if (p.fictional) {
    if (p.nameEvidence !== 'TYPICAL' && p.nameEvidence !== 'ARTISTIC') e.push(`${p.id}: fictional place must be TYPICAL or ARTISTIC`);
    if (p.name && !GENERIC_NAMES.includes(p.name)) e.push(`${p.id}: fictional place needs a generic name, not "${p.name}"`);
    if (p.openingHours) e.push(`${p.id}: fictional place with opening hours`);
  }
  if (p.status === 'not-collected' && (p.level > 0 || p.latLon)) e.push(`${p.id}: not-collected place in game or with coordinates`);
  if (p.level >= 2 && p.services.length === 0) e.push(`${p.id}: interactive place without services`);
  return e;
}

/** Minimal OSM element (Overpass JSON). */
export interface OsmElement { type: 'node' | 'way' | 'relation'; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

/** OSM tags → category/subcategory (first match). */
const TAG_RULES: [(t: Record<string, string>) => boolean, PlaceCategory, string][] = [
  [(t) => t.amenity === 'bank', 'financial', 'bank'],
  [(t) => t.amenity === 'atm', 'financial', 'atm'],
  [(t) => t.amenity === 'bureau_de_change', 'financial', 'bureau-de-change'],
  [(t) => t.amenity === 'hospital', 'healthcare', 'hospital'],
  [(t) => t.amenity === 'clinic' || t.amenity === 'doctors', 'healthcare', 'clinic'],
  [(t) => t.amenity === 'pharmacy' || t.shop === 'chemist', 'healthcare', 'pharmacy'],
  [(t) => t.amenity === 'dentist', 'healthcare', 'dental-clinic'],
  [(t) => t.tourism === 'hotel', 'hospitality', 'hotel'],
  [(t) => t.tourism === 'guest_house', 'hospitality', 'guesthouse'],
  [(t) => t.leisure === 'swimming_pool', 'hospitality', 'swimming-pool'],
  [(t) => t.leisure === 'fitness_centre', 'hospitality', 'gym'],
  [(t) => t.leisure === 'sports_centre', 'hospitality', 'sports-centre'],
  [(t) => t.leisure === 'stadium', 'major-landmark', 'stadium'],
  [(t) => t.amenity === 'restaurant', 'food', 'restaurant'],
  [(t) => t.amenity === 'cafe', 'food', 'cafe'],
  [(t) => t.amenity === 'fast_food', 'food', 'restaurant'],
  [(t) => t.shop === 'bakery', 'food', 'bakery'],
  [(t) => t.amenity === 'bar' || t.amenity === 'pub', 'food', 'lounge'],
  [(t) => t.shop === 'mall', 'commerce', 'shopping-mall'],
  [(t) => t.shop === 'supermarket', 'commerce', 'supermarket'],
  [(t) => t.amenity === 'marketplace', 'commerce', 'market'],
  [(t) => t.shop === 'car', 'commerce', 'car-dealership'],
  [(t) => t.amenity === 'fuel', 'commerce', 'filling-station'],
  [(t) => t.shop === 'car_repair', 'commerce', 'workshop'],
  [(t) => !!t.shop, 'commerce', 'retail-shop'],
  [(t) => t.landuse === 'industrial', 'industry', 'industrial-estate'],
  [(t) => t.building === 'warehouse', 'industry', 'warehouse'],
  [(t) => t.amenity === 'school', 'education-public', 'school'],
  [(t) => t.amenity === 'university', 'education-public', 'university'],
  [(t) => t.amenity === 'library', 'education-public', 'library'],
  [(t) => t.amenity === 'police', 'education-public', 'police-station'],
  [(t) => t.amenity === 'fire_station', 'education-public', 'fire-station'],
  [(t) => t.office === 'government', 'education-public', 'government-office'],
  [(t) => t.amenity === 'bus_station' || t.public_transport === 'station', 'education-public', 'transport-terminal'],
  [(t) => t.amenity === 'place_of_worship' && t.religion === 'muslim', 'religious-community', 'mosque'],
  [(t) => t.amenity === 'place_of_worship' && t.religion === 'christian', 'religious-community', 'church'],
  [(t) => t.amenity === 'community_centre', 'minor-landmark', 'community-centre'],
  [(t) => t.leisure === 'park', 'minor-landmark', 'local-park'],
  [(t) => t.historic === 'monument' || t.historic === 'memorial', 'major-landmark', 'national-monument'],
  [(t) => t.tourism === 'attraction', 'major-landmark', 'public-attraction'],
];

/**
 * Import OSM elements as place records. Names, positions and opening hours come only from the OSM
 * tags (VERIFIED as of the retrieval date, citing the element); unmatched elements are skipped.
 */
export function importOsmPlaces(elements: OsmElement[], opts: { district: string | null; retrieved: string }): PlaceRecord[] {
  const out: PlaceRecord[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const rule = TAG_RULES.find(([m]) => m(t));
    if (!rule) continue;
    const ll = el.lat != null && el.lon != null ? { lat: el.lat, lon: el.lon } : el.center ?? null;
    const ref = `${el.type}/${el.id}`;
    out.push({
      id: `osm-${el.type}-${el.id}`, name: t.name ?? null, nameEvidence: t.name ? 'VERIFIED' : 'NOT_COLLECTED',
      category: rule[1], subcategory: rule[2], district: opts.district,
      latLon: ll, locationEvidence: ll ? 'VERIFIED' : 'NOT_COLLECTED',
      sources: [{ kind: 'osm', ref, retrieved: opts.retrieved }],
      geometry: el.type === 'way' ? { kind: 'osm-element', ref } : { kind: 'point' },
      exterior: { asset: null, evidence: 'NOT_COLLECTED' }, interior: 'none', level: 0, services: [],
      openingHours: t.opening_hours ?? null, openingHoursSource: t.opening_hours ? `OSM ${ref} (${opts.retrieved})` : null,
      activities: [], status: 'collected', fictional: false, notes: 'Imported from OSM tags.',
    });
  }
  return out;
}

const wanted = (id: string, name: string, category: PlaceCategory, subcategory: string): PlaceRecord => ({
  id, name, nameEvidence: 'ESTIMATED', category, subcategory, district: null, latLon: null, locationEvidence: 'NOT_COLLECTED',
  sources: [{ kind: 'general-knowledge', ref: 'Widely known Abuja landmark; confirm the name, district and position against an authoritative source before use.' }],
  geometry: null, exterior: { asset: null, evidence: 'NOT_COLLECTED' }, interior: 'none', level: 0, services: [],
  openingHours: null, openingHoursSource: null, activities: [], status: 'not-collected', fictional: false,
  notes: 'Wanted for a future district. No data collected; not in the game.',
});

/**
 * Gameplay places of the Wuse II vertical slice: generic place TYPES (fictional, TYPICAL) on real
 * buildings. The building (OSM footprint) is VERIFIED; the business is not real and has no name.
 * Building association by OSM id; positions are derived in the client from the footprint front.
 */
const slice = (id: string, name: string, category: PlaceCategory, subcategory: string, osmId: number, level: InteractionLevel, services: ServiceKind[], activities: string[]): PlaceRecord => ({
  id, name, nameEvidence: 'TYPICAL', category, subcategory, district: 'wuse-2', latLon: null, locationEvidence: 'ARTISTIC',
  sources: [{ kind: 'game-design', ref: 'Wuse II vertical slice: a generic place type at a building with OSM commercial/retail tags (or by the road).' }],
  geometry: osmId ? { kind: 'osm-building', osmId } : { kind: 'point' },
  exterior: { asset: osmId ? 'GEO-3B styled building' : null, evidence: 'ARTISTIC' }, interior: 'none', level, services,
  openingHours: null, openingHoursSource: null, activities, status: level >= 2 ? 'interactive' : 'in-game', fictional: true,
  notes: 'Fictional gameplay place; not a surveyed business.',
});

/** Records collected so far. Real-place records await data collection (status not-collected). */
export const PLACES: readonly PlaceRecord[] = [
  slice('w2-kiosk', 'Provisions kiosk', 'commerce', 'retail-shop', 0, 2, ['shopping'], ['buy snacks and drinks']),
  slice('w2-suya', 'Suya spot', 'food', 'suya-spot', 0, 2, ['food'], ['buy suya']),
  slice('w2-atm', 'ATM', 'financial', 'atm', 0, 2, ['banking'], ['check balance', 'mini statement']),
  slice('w2-pharmacy', 'Pharmacy', 'healthcare', 'pharmacy', 0, 1, ['healthcare'], []),
  slice('w2-taxi', 'Taxi rank', 'education-public', 'transport-terminal', 0, 1, ['transport'], ['local transport (coming soon)']),
  wanted('abuja-aso-rock', 'Aso Rock', 'major-landmark', 'public-attraction'),
  wanted('abuja-national-mosque', 'Abuja National Mosque', 'major-landmark', 'religious-landmark'),
  wanted('abuja-national-christian-centre', 'National Christian Centre', 'major-landmark', 'religious-landmark'),
  wanted('abuja-eagle-square', 'Eagle Square', 'major-landmark', 'public-attraction'),
  wanted('abuja-millennium-park', 'Millennium Park', 'major-landmark', 'major-park'),
  wanted('abuja-national-stadium', 'Moshood Abiola National Stadium', 'major-landmark', 'stadium'),
  wanted('abuja-jabi-lake', 'Jabi Lake', 'major-landmark', 'public-attraction'),
  wanted('abuja-wuse-market', 'Wuse Market', 'minor-landmark', 'market'),
];

export const placeById = (id: string) => PLACES.find((p) => p.id === id) ?? null;
export const placesInDistrict = (district: string) => PLACES.filter((p) => p.district === district);
