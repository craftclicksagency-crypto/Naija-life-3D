import type { BodyTypeId, GarmentAssetRef, OutfitDefinition } from '@naija-life/shared';
import { BODY_TYPES } from '../character/bodyTypes';

/**
 * Outfit catalogue: three free starters per body type plus items for sale.
 * Every garment asset is currently MISSING (docs/asset-register.md), so 3D previews
 * stay disabled and the UI shows flat swatches. Clothes are filtered only by body
 * type (a technical fit), never by heritage, tribe or religion.
 */

const missing = (bodyTypeId: BodyTypeId): GarmentAssetRef => ({ status: 'missing', skeleton: BODY_TYPES[bodyTypeId].skeleton });

export const OUTFIT_CATALOGUE: OutfitDefinition[] = [
  // Male starters
  {
    id: 'm_starter_casual',
    name: 'Casual shirt & trousers',
    description: 'Short-sleeve shirt, chinos and trainers for everyday errands.',
    bodyTypeId: 'male',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['top', 'bottom', 'footwear'],
    swatch: ['#2f6f9f', '#3b3f46', '#f1f1f1'],
    asset: missing('male'),
  },
  {
    id: 'm_starter_ankara',
    name: 'Ankara outfit',
    description: 'Bold wax-print shirt with matching trousers.',
    bodyTypeId: 'male',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['top', 'bottom', 'footwear'],
    swatch: ['#e0662a', '#1f6f5c', '#f2c14e'],
    asset: missing('male'),
  },
  {
    id: 'm_starter_kaftan',
    name: 'Kaftan',
    description: 'Long-sleeve kaftan with trousers. Cap optional.',
    bodyTypeId: 'male',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['full', 'footwear'],
    swatch: ['#e9e2d0', '#c9bfa6', '#5a4632'],
    asset: missing('male'),
    optionalPieces: [{ id: 'cap', name: 'Cap', slot: 'headwear', asset: missing('male') }],
  },
  // Female starters
  {
    id: 'f_starter_casual',
    name: 'Casual blouse & trousers',
    description: 'Light blouse, straight trousers and trainers.',
    bodyTypeId: 'female',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['top', 'bottom', 'footwear'],
    swatch: ['#ece5d8', '#1a2a46', '#f1f1f1'],
    asset: missing('female'),
  },
  {
    id: 'f_starter_ankara',
    name: 'Ankara dress or set',
    description: 'Wax-print dress or a coordinated top and skirt.',
    bodyTypeId: 'female',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['full', 'footwear'],
    swatch: ['#7b2d8b', '#f2a33a', '#1f8a70'],
    asset: missing('female'),
  },
  {
    id: 'f_starter_long',
    name: 'Modest long outfit',
    description: 'Long-sleeve, ankle-length outfit. Hijab optional.',
    bodyTypeId: 'female',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['full', 'footwear'],
    swatch: ['#3e5c4a', '#8a9a7b', '#2b2b2b'],
    asset: missing('female'),
    optionalPieces: [{ id: 'hijab', name: 'Hijab', slot: 'headwear', asset: missing('female') }],
  },
  // For sale (fictional game money)
  {
    id: 'm_senator_suit',
    name: 'Senator suit',
    description: 'Tailored long top and trousers in deep navy.',
    bodyTypeId: 'male',
    starter: false,
    price: 9500,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#1c2a48', '#121a2e', '#3a2a1e'],
    asset: missing('male'),
  },
  {
    id: 'm_agbada_set',
    name: 'Agbada set',
    description: 'Flowing embroidered robe over a matching top and trousers.',
    bodyTypeId: 'male',
    starter: false,
    price: 18000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#f3ead2', '#c8a24a', '#6b5a3a'],
    asset: missing('male'),
  },
  {
    id: 'u_tracksuit_green_m',
    name: 'Green & white tracksuit',
    description: 'Zip jacket and joggers in green and white.',
    bodyTypeId: 'male',
    starter: false,
    price: 6500,
    forSale: true,
    slots: ['top', 'bottom', 'footwear'],
    swatch: ['#008751', '#ffffff', '#1e293b'],
    asset: missing('male'),
  },
  {
    id: 'f_iro_buba',
    name: 'Iro & buba',
    description: 'Wrapper skirt with a loose blouse and matching gele.',
    bodyTypeId: 'female',
    starter: false,
    price: 12000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#2b6cb0', '#f6e05e', '#9b2c2c'],
    asset: missing('female'),
  },
  {
    id: 'f_kaftan_gown',
    name: 'Kaftan gown',
    description: 'Flowing printed kaftan gown.',
    bodyTypeId: 'female',
    starter: false,
    price: 9000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#c05621', '#fbd38d', '#2c5282'],
    asset: missing('female'),
  },
  {
    id: 'u_tracksuit_green_f',
    name: 'Green & white tracksuit',
    description: 'Zip jacket and joggers in green and white.',
    bodyTypeId: 'female',
    starter: false,
    price: 6500,
    forSale: true,
    slots: ['top', 'bottom', 'footwear'],
    swatch: ['#008751', '#ffffff', '#1e293b'],
    asset: missing('female'),
  },
];

export const findOutfit = (id: string) => OUTFIT_CATALOGUE.find((o) => o.id === id);

export const starterOutfits = (bodyTypeId: BodyTypeId) => OUTFIT_CATALOGUE.filter((o) => o.starter && o.bodyTypeId === bodyTypeId);

export const outfitsForSale = (bodyTypeId: BodyTypeId) => OUTFIT_CATALOGUE.filter((o) => o.forSale && o.bodyTypeId === bodyTypeId);

/** A 3D preview needs the garment itself plus a body that can wear separate garments. */
export function canPreview3D(outfit: OutfitDefinition): boolean {
  return outfit.asset.status === 'ready' && BODY_TYPES[outfit.bodyTypeId].status === 'ready' && BODY_TYPES[outfit.bodyTypeId].supportsGarmentSwap;
}

/**
 * The outfit the 3D character really shows. A selection is visible only when the garment
 * asset exists and the body model can wear separate garments; otherwise null (the model's
 * built-in clothing is what players see).
 */
export function visibleOutfit(selectedId: string | null | undefined): OutfitDefinition | null {
  const outfit = selectedId ? findOutfit(selectedId) : undefined;
  return outfit && canPreview3D(outfit) ? outfit : null;
}

/** Outfits are sold in normal play only once their garment asset exists. */
export const isComingSoon = (outfit: OutfitDefinition) => outfit.asset.status !== 'ready';

export function previewUnavailableReason(outfit: OutfitDefinition): string {
  if (BODY_TYPES[outfit.bodyTypeId].status !== 'ready') return 'Body model not supplied';
  if (outfit.asset.status !== 'ready') return '3D preview unavailable: garment model not supplied';
  if (!BODY_TYPES[outfit.bodyTypeId].supportsGarmentSwap) return '3D preview unavailable: current model has clothing baked in';
  return '';
}

if (import.meta.env.DEV) {
  // Catalogue invariant: exactly three starters per body type.
  for (const id of Object.keys(BODY_TYPES) as BodyTypeId[]) {
    const n = starterOutfits(id).length;
    if (n !== 3) console.warn(`[wardrobe] ${id} has ${n} starter outfits (expected 3)`);
  }
}
