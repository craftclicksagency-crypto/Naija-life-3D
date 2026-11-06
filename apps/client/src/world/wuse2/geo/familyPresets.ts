/**
 * Architectural design families (dev viewer only): presets of finishes, components and opening
 * rules, inspired by the user-supplied reference "Niger Life building 001.glb" (a modular facade
 * kit: rusticated stone ground floor, ochre stucco upper floor, quoined pilasters, modillion
 * cornice, deeply recessed openings) and by Abuja building types.
 *
 * Truth level: every family is an ARTISTIC interpretation. Nothing here is surveyed facade data;
 * the footprint, recorded height, storey count and storefront rule (OSM commercial/retail tag)
 * are never changed by a family. Pure data, no imports at run time.
 */
import type * as Kit from './buildingKit.ts';

export type FamilyId =
  | 'standard-residential' | 'modern-detached' | 'luxury-villa' | 'duplex'
  | 'commercial' | 'shopping-plaza' | 'boutique' | 'office' | 'mixed-use'
  | 'contemporary' | 'plaza-classic' | 'plaza-stone' | 'office-glass' | 'office-punched';

/** Index packed into the facade attributes (p1.w = windowStyle + 4 × index); 0 = no family. */
export const FAMILY_INDEX: Record<FamilyId, number> = {
  'standard-residential': 1, 'modern-detached': 2, 'luxury-villa': 3, duplex: 4,
  commercial: 5, 'shopping-plaza': 6, boutique: 7, office: 8, 'mixed-use': 9,
  contemporary: 10, 'plaza-classic': 11, 'plaza-stone': 12, 'office-glass': 13, 'office-punched': 14,
};

type LayerName = keyof typeof Kit.LAYER;

/** Opening rules that differ from the archetype default (shared by openingsFor and the shader). */
export interface FamilyOpenings {
  /** Bay width (m) for house/plaza window styles. */
  bayT?: number;
  /** Windows: half width, sill, head = min(headMax, storey height − headGap). */
  window?: { hw: number; sill: number; headMax: number; headGap: number };
  /** Front door: half width, head = min(headMax, storey height − headGap). */
  door?: { hw: number; headMax: number; headGap: number };
  /** Upper-storey front middle bay as a French door (to a balcony): half width, sill. */
  upperFrontMiddle?: { hw: number; sill: number };
}

export interface FamilyPreset {
  id: FamilyId;
  name: string;
  /** Which building types it may be applied to; storefront families need the OSM tag. */
  needs: 'residential' | 'storefront' | 'office' | 'plaza' | 'any';
  /** Window style override (1 punched plaza windows, 2 ribbon glazing); openings and shader follow it. */
  windowStyle?: number;
  /** Wall finish (null keeps the archetype's deterministic colour). */
  wall: string | null;
  wallLayer: LayerName | null;
  trim: string | null;
  roof: string | null;
  /** Stone used for rustication, quoins, bands, surrounds and cornices. */
  stone: string;
  stoneLayer: LayerName;
  /** Rusticated or clad base: 'plinth' (to 0.45 m), 'ground' (whole ground storey), or none. */
  base: null | { extent: 'plinth' | 'ground'; course: number; chamfer: number; proud: number };
  quoins: boolean;
  stringCourse: boolean;
  /** Top of the wall: 'frieze' under the eaves, 'cornice' (stepped with modillions) on a parapet. */
  top: null | 'frieze' | 'cornice';
  surrounds: null | 'flat' | 'architrave' | 'keystone';
  pilasters: boolean;
  fins: boolean;
  balcony: null | 'glass' | 'balustrade';
  canopy: null | 'door' | 'portico' | 'shopfront';
  openings: FamilyOpenings;
  /** Features in words, for the review panel and docs: from the GLB vs new interpretation. */
  fromGlb: string[];
  interpretation: string[];
}

const STONE = '#A39A90'; // the GLB's stone proxy colour (linear 0.107/0.099/0.099), lifted to a sunlit cast-stone value
const OCHRE = '#C9AE82'; // the GLB's yellow proxy colour (linear 0.146/0.106/0.061), lifted the same way

export const FAMILIES: Record<FamilyId, FamilyPreset> = {
  'standard-residential': {
    id: 'standard-residential', name: 'Standard residential', needs: 'residential',
    wall: null, wallLayer: null, trim: null, roof: null, stone: '#CFC6B8', stoneLayer: 'greyPlaster',
    base: { extent: 'plinth', course: 0.24, chamfer: 0.02, proud: 0.035 }, quoins: false, stringCourse: false, top: 'frieze',
    surrounds: 'flat', pilasters: false, fins: false, balcony: null, canopy: 'door', openings: {},
    fromGlb: ['chamfered stone courses on the plinth (rusticated base)', 'projecting window surrounds (depth instead of paint)', 'frieze band under the eaves (trim)'],
    interpretation: ['rendered house walls and hipped roof kept from the approved style kit', 'flat concrete door canopy'],
  },
  'modern-detached': {
    id: 'modern-detached', name: 'Modern detached', needs: 'residential',
    wall: '#EEE8DC', wallLayer: 'plaster', trim: '#141418', roof: null, stone: '#8E8A84', stoneLayer: 'granite',
    base: { extent: 'plinth', course: 0.45, chamfer: 0.006, proud: 0.03 }, quoins: false, stringCourse: true, top: 'frieze',
    surrounds: 'flat', pilasters: false, fins: false, balcony: null, canopy: 'door',
    openings: { bayT: 3.6, window: { hw: 0.95, sill: 0.75, headMax: 2.2, headGap: 0.45 } },
    fromGlb: ['granite-clad plinth', 'floor band as real depth'],
    interpretation: ['wide horizontal windows, white render, black frames'],
  },
  'luxury-villa': {
    id: 'luxury-villa', name: 'Luxury house / villa', needs: 'residential',
    wall: '#F1ECE2', wallLayer: 'stucco', trim: '#5B4A3A', roof: '#3E4247', stone: STONE, stoneLayer: 'greyPlaster',
    base: { extent: 'ground', course: 0.36, chamfer: 0.025, proud: 0.045 }, quoins: true, stringCourse: true, top: 'frieze',
    surrounds: 'keystone', pilasters: false, fins: false, balcony: 'balustrade', canopy: 'portico',
    openings: { bayT: 3.4, window: { hw: 0.7, sill: 0.5, headMax: 2.55, headGap: 0.35 }, door: { hw: 0.9, headMax: 2.6, headGap: 0.25 }, upperFrontMiddle: { hw: 0.8, sill: 0.05 } },
    fromGlb: ['rusticated stone ground storey (ground_floor_wall_02 courses)', 'quoins at the corners (middle_floor_pillar blocks)', 'stone string course and frieze (trimm)', 'deep openings with stone surrounds and keystones', 'stone/stucco contrast'],
    interpretation: ['white stucco upper storey', 'tall windows and a wide double front door', 'entrance portico with two stone columns', 'balustraded balcony', 'dark slate-grey roof'],
  },
  duplex: {
    id: 'duplex', name: 'Duplex / multi-storey residence', needs: 'residential',
    wall: '#E4D6BC', wallLayer: 'plaster', trim: '#5B4A3A', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: { extent: 'plinth', course: 0.24, chamfer: 0.02, proud: 0.035 }, quoins: true, stringCourse: true, top: 'frieze',
    surrounds: 'architrave', pilasters: false, fins: false, balcony: 'glass', canopy: 'door',
    openings: { upperFrontMiddle: { hw: 0.8, sill: 0.05 } },
    fromGlb: ['stone quoins at the corners', 'stone string course between storeys', 'architrave surrounds with real depth', 'rusticated plinth'],
    interpretation: ['upper-floor French door onto a glass-balustrade balcony', 'door canopy'],
  },
  commercial: {
    id: 'commercial', name: 'Commercial', needs: 'storefront',
    wall: OCHRE, wallLayer: 'stucco', trim: '#3A3C40', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: null, quoins: true, stringCourse: true, top: 'frieze',
    surrounds: 'architrave', pilasters: false, fins: false, balcony: null, canopy: 'shopfront', openings: {},
    fromGlb: ['ochre stucco with stone trim (GLB colour relationship)', 'quoins and string course', 'frieze band'],
    interpretation: ['continuous shopfront canopy above the generic sign bands (storefronts only because OSM tags it commercial)'],
  },
  'shopping-plaza': {
    id: 'shopping-plaza', name: 'Shopping plaza', needs: 'storefront',
    wall: '#D9CBB2', wallLayer: 'stucco', trim: '#3A3C40', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: null, quoins: false, stringCourse: true, top: 'frieze',
    surrounds: 'flat', pilasters: true, fins: false, balcony: null, canopy: 'shopfront', openings: {},
    fromGlb: ['stone pilasters between bays (pillar modules)', 'string course and frieze'],
    interpretation: ['continuous canopy over the shopfronts', 'sand stucco'],
  },
  boutique: {
    id: 'boutique', name: 'Boutique / premium retail', needs: 'storefront',
    wall: OCHRE, wallLayer: 'stucco', trim: '#4A4D50', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: null, quoins: false, stringCourse: false, top: null,
    surrounds: null, pilasters: false, fins: false, balcony: null, canopy: null, openings: {},
    fromGlb: ['the GLB modules themselves: rusticated ground-floor walls with door and windows, corner pillars, ochre upper-floor walls with recessed windows, quoin pilasters, modillion cornice, low roof props'],
    interpretation: ['module sequence along the footprint, granite plinth and entrance steps, PBR materials replacing the six flat proxy colours'],
  },
  office: {
    id: 'office', name: 'Office', needs: 'office',
    wall: '#D8D3CA', wallLayer: 'plaster', trim: '#4A4038', roof: null, stone: '#8E8A84', stoneLayer: 'granite',
    base: { extent: 'ground', course: 0.6, chamfer: 0.008, proud: 0.03 }, quoins: false, stringCourse: true, top: 'cornice',
    surrounds: null, pilasters: false, fins: true, balcony: null, canopy: 'door', openings: {},
    fromGlb: ['stepped cornice with modillions (trimm)', 'clad stone base storey', 'real depth between glazing and structure'],
    interpretation: ['vertical bronze fins over the ribbon-window piers', 'entrance canopy'],
  },
  'mixed-use': {
    id: 'mixed-use', name: 'Modern mixed-use', needs: 'storefront',
    wall: '#E4D6BC', wallLayer: 'plaster', trim: '#3A3C40', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: null, quoins: true, stringCourse: true, top: 'frieze',
    surrounds: 'architrave', pilasters: false, fins: false, balcony: 'glass', canopy: 'shopfront', openings: { upperFrontMiddle: { hw: 0.8, sill: 0.05 } },
    fromGlb: ['quoins, string course, surrounds'],
    interpretation: ['shops below (OSM tag only), flats above with a glass balcony'],
  },
  contemporary: {
    id: 'contemporary', name: 'Contemporary house', needs: 'residential',
    wall: null, wallLayer: 'greyPlaster', trim: '#141418', roof: null, stone: '#8E8A84', stoneLayer: 'granite',
    base: { extent: 'plinth', course: 0.45, chamfer: 0.006, proud: 0.03 }, quoins: false, stringCourse: true, top: 'frieze',
    surrounds: null, pilasters: false, fins: false, balcony: 'glass', canopy: 'door',
    openings: { bayT: 3.6, window: { hw: 0.95, sill: 0.75, headMax: 2.2, headGap: 0.45 }, upperFrontMiddle: { hw: 0.8, sill: 0.05 } },
    fromGlb: ['real depth: clad plinth and floor band'],
    interpretation: ['flat parapet roof, smooth render, wide black-framed windows, glass balcony on two-storey houses'],
  },
  'plaza-classic': {
    id: 'plaza-classic', name: 'Plaza (pilasters and stone trim)', needs: 'plaza',
    wall: null, wallLayer: 'stucco', trim: null, roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: null, quoins: true, stringCourse: true, top: 'frieze',
    surrounds: 'architrave', pilasters: true, fins: false, balcony: null, canopy: 'shopfront', openings: {},
    fromGlb: ['pilasters between bays, quoins, string courses, architraves'],
    interpretation: ['canopy only where OSM tags shops'],
  },
  'plaza-stone': {
    id: 'plaza-stone', name: 'Plaza (stone-clad base, balcony rails)', needs: 'plaza',
    wall: null, wallLayer: 'plaster', trim: null, roof: null, stone: '#9C978F', stoneLayer: 'granite',
    base: { extent: 'ground', course: 0.6, chamfer: 0.008, proud: 0.03 }, quoins: false, stringCourse: true, top: 'cornice',
    surrounds: 'flat', pilasters: false, fins: false, balcony: 'glass', canopy: 'shopfront', openings: { upperFrontMiddle: { hw: 0.8, sill: 0.05 } },
    fromGlb: ['clad stone ground storey, stepped cornice on parapets'],
    interpretation: ['glass balcony rail on the front, canopy only where OSM tags shops'],
  },
  'office-glass': {
    id: 'office-glass', name: 'Office (glass and metal panels)', needs: 'office', windowStyle: 2,
    wall: '#5E6670', wallLayer: 'metalPlate', trim: '#2C2F33', roof: null, stone: '#8E8A84', stoneLayer: 'granite',
    base: { extent: 'ground', course: 0.6, chamfer: 0.008, proud: 0.03 }, quoins: false, stringCourse: true, top: 'frieze',
    surrounds: null, pilasters: false, fins: false, balcony: null, canopy: 'door', openings: {},
    fromGlb: ['depth between glazing and structure, clad base'],
    interpretation: ['dark metal spandrel panels with ribbon glazing, slim parapet band'],
  },
  'office-punched': {
    id: 'office-punched', name: 'Office (punched windows, stone)', needs: 'office', windowStyle: 1,
    wall: '#D9CBB2', wallLayer: 'stucco', trim: '#3A3C40', roof: null, stone: STONE, stoneLayer: 'greyPlaster',
    base: { extent: 'ground', course: 0.36, chamfer: 0.025, proud: 0.045 }, quoins: false, stringCourse: true, top: 'cornice',
    surrounds: 'architrave', pilasters: true, fins: false, balcony: null, canopy: 'door', openings: {},
    fromGlb: ['rusticated base storey, pilasters, architraves, modillion cornice (the GLB facade principles)'],
    interpretation: ['punched windows instead of ribbons'],
  },
};

/** One representative building per previewed family (tests and reviews). */
export const SHOWCASE: { osmId: number; family: FamilyId; label: string }[] = [
  { osmId: 1274785907, family: 'standard-residential', label: 'Residence A' },
  { osmId: 1274879755, family: 'duplex', label: 'Residence B (duplex)' },
  { osmId: 1279904801, family: 'luxury-villa', label: 'Luxury villa' },
  { osmId: 891293821, family: 'shopping-plaza', label: 'Plaza' },
  { osmId: 1280251504, family: 'commercial', label: 'Commercial' },
  { osmId: 1274785880, family: 'office', label: 'Office' },
];

/** Is the family compatible with the building (archetype and the storefront rule)? */
export function familyAllowed(fam: FamilyPreset, archetype: string, storefront: boolean): boolean {
  if (archetype === 'U') return false; // UNKNOWN height: never styled as a real building
  if (fam.needs === 'storefront') return storefront;
  if (fam.needs === 'residential') return archetype === 'H' && !storefront;
  if (fam.needs === 'office') return archetype === 'O';
  if (fam.needs === 'plaza') return archetype === 'P';
  return true;
}

const f3 = (x: number) => x.toFixed(4);
/**
 * GLSL for the family opening rules (inserted into the facade shader), generated from the same
 * table as openingsFor(), so the painted far facade and the near geometry always agree.
 */
export function familyOpeningsGlsl() {
  const all = Object.values(FAMILIES).map((f) => [FAMILY_INDEX[f.id], f.openings] as const);
  const is = (i: number) => `abs(fam - ${i}.0) < 0.5`;
  const bay = all.filter(([, o]) => o.bayT).map(([i, o]) => `if (${is(i)} && wStyle < 1.5) bayT = ${f3(o.bayT!)};`).join('\n');
  const win = all.filter(([, o]) => o.window).map(([i, o]) => `if (${is(i)} && wStyle < 1.5) { hw = ${f3(o.window!.hw)}; sill = ${f3(o.window!.sill)}; head = min(${f3(o.window!.headMax)}, sH - ${f3(o.window!.headGap)}); }`).join('\n');
  const door = all.filter(([, o]) => o.door).map(([i, o]) => `if (${is(i)}) { hw = ${f3(o.door!.hw)}; head = min(${f3(o.door!.headMax)}, sH - ${f3(o.door!.headGap)}); }`).join('\n');
  const upper = all.filter(([, o]) => o.upperFrontMiddle).map(([i, o]) => `if (${is(i)}) { hw = ${f3(o.upperFrontMiddle!.hw)}; sill = ${f3(o.upperFrontMiddle!.sill)}; }`).join('\n');
  return { bay, win, door, upper };
}
