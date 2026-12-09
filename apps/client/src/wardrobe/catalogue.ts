import type { BodyTypeId, GarmentAssetRef, OutfitDefinition } from '@naija-life/shared';
import { BODY_TYPES } from '../character/bodyTypes';
import { WOMAN_ANKARA_URL, WOMAN_MUSLIM_URL } from '../character/config/characterAssets';

/**
 * Outfit catalogue: three free starters per body type plus items for sale.
 * Every garment asset is currently MISSING (docs/asset-register.md), so 3D previews
 * stay disabled and the UI shows flat swatches. Clothes are filtered only by body
 * type (a technical fit), never by heritage, tribe or religion.
 */

const ready = (bodyTypeId: BodyTypeId): GarmentAssetRef => ({
  status: 'ready',
  url:
    bodyTypeId === 'female'
      ? `${WOMAN_MUSLIM_URL}#${bodyTypeId}`
      : `/models/outfits/politician_agbada.glb#${bodyTypeId}`,
  skeleton: BODY_TYPES[bodyTypeId].skeleton,
});

export interface MelaninSwatch {
  id: string;
  label: string;
  hex: string;
}

export const MELANIN_SWATCHES: MelaninSwatch[] = [
  { id: 'ebony', label: 'Deep Ebony', hex: '#3b2219' },
  { id: 'mahogany', label: 'Rich Mahogany', hex: '#5c3324' },
  { id: 'bronze', label: 'Warm Bronze', hex: '#824d35' },
  { id: 'golden', label: 'Golden Brown', hex: '#a66949' },
  { id: 'caramel', label: 'Caramel', hex: '#c68863' },
];

export interface ClothColorSwatch {
  id: string;
  label: string;
  /** null keeps the GLB's original baked fabric colors untouched. */
  hex: string | null;
}

export const CLOTH_COLOR_SWATCHES: ClothColorSwatch[] = [
  { id: 'original', label: 'Original', hex: null },
  { id: 'ivory', label: 'Ivory White', hex: '#f4f0e6' },
  { id: 'emerald', label: 'Naija Emerald', hex: '#0f6a46' },
  { id: 'navy', label: 'Abuja Navy', hex: '#1d3258' },
  { id: 'gold', label: 'Royal Gold', hex: '#c89b3c' },
  { id: 'burgundy', label: 'Wine Burgundy', hex: '#6f1d2f' },
  { id: 'purple', label: 'Royal Purple', hex: '#542c78' },
  { id: 'terracotta', label: 'Ankara Terracotta', hex: '#b84c24' },
  { id: 'charcoal', label: 'Midnight Charcoal', hex: '#262b34' },
];

export interface OutfitMaterialStyle {
  topColor: string;
  bottomColor: string;
  footwearColor: string;
  roughness: number;
  metalness: number;
}

export const OUTFIT_MATERIAL_STYLES: Record<string, OutfitMaterialStyle> = {
  m_starter_casual: { topColor: '#2f6f9f', bottomColor: '#3b3f46', footwearColor: '#f1f1f1', roughness: 0.72, metalness: 0.04 },
  m_starter_ankara: { topColor: '#e0662a', bottomColor: '#1f6f5c', footwearColor: '#f2c14e', roughness: 0.55, metalness: 0.08 },
  m_starter_kaftan: { topColor: '#e9e2d0', bottomColor: '#c9bfa6', footwearColor: '#5a4632', roughness: 0.48, metalness: 0.06 },
  f_starter_casual: { topColor: '#ece5d8', bottomColor: '#1a2a46', footwearColor: '#f1f1f1', roughness: 0.68, metalness: 0.04 },
  f_starter_ankara: { topColor: '#7b2d8b', bottomColor: '#f2a33a', footwearColor: '#1f8a70', roughness: 0.52, metalness: 0.10 },
  f_starter_long: { topColor: '#3e5c4a', bottomColor: '#8a9a7b', footwearColor: '#2b2b2b', roughness: 0.60, metalness: 0.05 },
  m_senator_suit: { topColor: '#1c2a48', bottomColor: '#121a2e', footwearColor: '#3a2a1e', roughness: 0.38, metalness: 0.14 },
  m_agbada_set: { topColor: '#f3ead2', bottomColor: '#c8a24a', footwearColor: '#6b5a3a', roughness: 0.34, metalness: 0.18 },
  agbada_white_gold: { topColor: '#f8f5ec', bottomColor: '#d4af37', footwearColor: '#5a4632', roughness: 0.32, metalness: 0.22 },
  musician_star: { topColor: '#1e1b2e', bottomColor: '#d4af37', footwearColor: '#f5f5f5', roughness: 0.88, metalness: 0.02 },
  business_mogul: { topColor: '#1a2234', bottomColor: '#111622', footwearColor: '#1a1410', roughness: 0.88, metalness: 0.02 },
  woman_muslim: { topColor: '#0f6a46', bottomColor: '#0d4e34', footwearColor: '#2a221d', roughness: 0.88, metalness: 0.02 },
  woman_ankara: { topColor: '#f3ead2', bottomColor: '#1b3b8c', footwearColor: '#1a1e36', roughness: 0.88, metalness: 0.02 },
  u_tracksuit_green_m: { topColor: '#008751', bottomColor: '#ffffff', footwearColor: '#1e293b', roughness: 0.50, metalness: 0.08 },
  f_iro_buba: { topColor: '#2b6cb0', bottomColor: '#f6e05e', footwearColor: '#9b2c2c', roughness: 0.42, metalness: 0.15 },
  f_kaftan_gown: { topColor: '#c05621', bottomColor: '#fbd38d', footwearColor: '#2c5282', roughness: 0.45, metalness: 0.12 },
  u_tracksuit_green_f: { topColor: '#008751', bottomColor: '#ffffff', footwearColor: '#1e293b', roughness: 0.50, metalness: 0.08 },
};

export function outfitStyleFor(outfitId: string | null | undefined, fallbackTop = '#2f6f9f'): OutfitMaterialStyle {
  if (outfitId && OUTFIT_MATERIAL_STYLES[outfitId]) {
    return OUTFIT_MATERIAL_STYLES[outfitId];
  }
  const found = outfitId ? OUTFIT_CATALOGUE.find((o) => o.id === outfitId) : undefined;
  if (found) {
    return {
      topColor: found.swatch[0] ?? fallbackTop,
      bottomColor: found.swatch[1] ?? '#2b2d38',
      footwearColor: found.swatch[2] ?? '#f1f1f1',
      roughness: 0.62,
      metalness: 0.06,
    };
  }
  return {
    topColor: fallbackTop,
    bottomColor: '#2b2d38',
    footwearColor: '#f1f1f1',
    roughness: 0.68,
    metalness: 0.04,
  };
}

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
    asset: ready('male'),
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
    asset: ready('male'),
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
    asset: ready('male'),
    optionalPieces: [{ id: 'cap', name: 'Cap', slot: 'headwear', asset: ready('male') }],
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
    asset: ready('female'),
  },
  {
    id: 'f_starter_ankara',
    name: 'Ankara dress or set',
    description: 'Regal Ankara wax-print gown on the full-quality female citizen model.',
    bodyTypeId: 'female',
    starter: true,
    price: 0,
    forSale: false,
    slots: ['full', 'footwear'],
    swatch: ['#7b2d8b', '#f2a33a', '#1f8a70'],
    asset: { status: 'ready', url: WOMAN_ANKARA_URL, skeleton: 'Mixamo' },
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
    asset: ready('female'),
    optionalPieces: [{ id: 'hijab', name: 'Hijab', slot: 'headwear', asset: ready('female') }],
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
    asset: ready('male'),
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
    asset: ready('male'),
  },
  {
    id: 'agbada_white_gold',
    name: 'White & Gold Agbada (Politician)',
    description: 'Regal white embroidered agbada with gold trim on the rigged Politician model.',
    bodyTypeId: 'male',
    starter: false,
    price: 25000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#f8f5ec', '#d4af37', '#5a4632'],
    asset: { status: 'ready', url: '/models/outfits/politician_agbada.glb', skeleton: 'SmartRigArmature' },
    optionalPieces: [
      { id: 'cap', name: 'Fila Cap', slot: 'headwear', asset: { status: 'ready', url: '/models/outfits/politician_agbada.glb', skeleton: 'SmartRigArmature' } },
    ],
  },
  {
    id: 'musician_star',
    name: 'Afrobeats Star Fit (Musician)',
    description: 'Dedicated stage-ready streetwear and performance fit on the rigged Musician / Celebrity model.',
    bodyTypeId: 'male',
    starter: false,
    price: 22000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#1e1b2e', '#d4af37', '#f5f5f5'],
    asset: { status: 'ready', url: '/models/outfits/musician_star.glb', skeleton: 'Armature' },
  },
  {
    id: 'business_mogul',
    name: 'Executive Suit (Business Mogul)',
    description: 'Tailored boardroom executive suit on the rigged Business Mogul model.',
    bodyTypeId: 'male',
    starter: false,
    price: 24000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#1a2234', '#111622', '#1a1410'],
    asset: { status: 'ready', url: '/models/outfits/business_mogul.glb', skeleton: 'Armature' },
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
    asset: ready('male'),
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
    asset: ready('female'),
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
    asset: ready('female'),
  },
  {
    id: 'woman_muslim',
    name: 'Emerald Grace (Abuja Elegance)',
    description: 'Full-quality Emerald Grace gown on the rigged female citizen model.',
    bodyTypeId: 'female',
    starter: false,
    price: 18000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#0f6a46', '#d4af37', '#2a221d'],
    asset: { status: 'ready', url: WOMAN_MUSLIM_URL, skeleton: 'Mixamo' },
  },
  {
    id: 'woman_ankara',
    name: 'Regal Ankara Grace (Abuja Elegance)',
    description: 'Full-quality Regal Ankara gown on the rigged female citizen model.',
    bodyTypeId: 'female',
    starter: false,
    price: 18000,
    forSale: true,
    slots: ['full', 'footwear'],
    swatch: ['#7b2d8b', '#f2a33a', '#1f8a70'],
    asset: { status: 'ready', url: WOMAN_ANKARA_URL, skeleton: 'Mixamo' },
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
    asset: ready('female'),
  },
];

export const findOutfit = (id: string) => OUTFIT_CATALOGUE.find((o) => o.id === id);

export const starterOutfits = (bodyTypeId: BodyTypeId) => OUTFIT_CATALOGUE.filter((o) => o.starter && o.bodyTypeId === bodyTypeId);

export const outfitsForSale = (bodyTypeId: BodyTypeId) => OUTFIT_CATALOGUE.filter((o) => o.forSale && o.bodyTypeId === bodyTypeId);

/** A 3D preview uses live procedural material tinting on the rigged body model. */
export function canPreview3D(outfit: OutfitDefinition): boolean {
  return outfit.asset.status === 'ready' && BODY_TYPES[outfit.bodyTypeId].status === 'ready';
}

/**
 * The outfit the 3D character really shows via procedural material tinting.
 */
export function visibleOutfit(selectedId: string | null | undefined): OutfitDefinition | null {
  const outfit = selectedId ? findOutfit(selectedId) : undefined;
  return outfit && canPreview3D(outfit) ? outfit : null;
}

/** Outfits are sold in normal play once their style definition is ready. */
export const isComingSoon = (outfit: OutfitDefinition) => outfit.asset.status !== 'ready';

export function previewUnavailableReason(outfit: OutfitDefinition): string {
  if (BODY_TYPES[outfit.bodyTypeId].status !== 'ready') return 'Body model not supplied';
  if (outfit.asset.status !== 'ready') return '3D preview unavailable: garment model not supplied';
  return '';
}

if (import.meta.env.DEV) {
  // Catalogue invariant: exactly three starters per body type.
  for (const id of Object.keys(BODY_TYPES) as BodyTypeId[]) {
    const n = starterOutfits(id).length;
    if (n !== 3) console.warn(`[wardrobe] ${id} has ${n} starter outfits (expected 3)`);
  }
}
