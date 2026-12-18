import type { BodyTypeId, OutfitDefinition } from '@naija-life/shared';
import { BODY_TYPES } from '../character/bodyTypes';
import { CHARACTER_ASSETS, STARTER_MODELS } from '../character/config/characterAssets';

/**
 * Outfit catalogue: free starter looks plus items for sale.
 * Starter previews use the same complete rigged models as the world.
 */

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

export interface OutfitMaterialStyle {
  topColor: string;
  bottomColor: string;
  footwearColor: string;
  roughness: number;
  metalness: number;
}

export const OUTFIT_MATERIAL_STYLES: Record<string, OutfitMaterialStyle> = {
  m_starter_rider: { topColor: '#962626', bottomColor: '#962626', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  m_starter_street_guy: { topColor: '#325337', bottomColor: '#262429', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  m_starter_boy9: { topColor: '#56553e', bottomColor: '#beaa8b', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  m_starter_boy10: { topColor: '#cd2128', bottomColor: '#254663', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  m_starter_boy13: { topColor: '#282828', bottomColor: '#171719', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  f_starter_girl7: { topColor: '#ffd457', bottomColor: '#527597', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  f_starter_girl9: { topColor: '#667f96', bottomColor: '#24242b', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  f_starter_girl12: { topColor: '#85c7ac', bottomColor: '#c1a481', footwearColor: '#292929', roughness: 0.75, metalness: 0.02 },
  m_starter_casual: { topColor: '#116341', bottomColor: '#171819', footwearColor: '#f1f1f1', roughness: 0.72, metalness: 0.04 },
  m_starter_ankara: { topColor: '#f8f5ec', bottomColor: '#d4af37', footwearColor: '#f2c14e', roughness: 0.55, metalness: 0.08 },
  m_starter_kaftan: { topColor: '#293556', bottomColor: '#202c49', footwearColor: '#5a4632', roughness: 0.48, metalness: 0.06 },
  f_starter_amara: { topColor: '#154b3d', bottomColor: '#154b3d', footwearColor: '#352622', roughness: 0.46, metalness: 0.03 },
  m_starter_sulex: { topColor: '#3a3a3a', bottomColor: '#222222', footwearColor: '#1a1a1a', roughness: 0.6, metalness: 0.05 },
  m_starter_kareem: { topColor: '#3a3a3a', bottomColor: '#222222', footwearColor: '#1a1a1a', roughness: 0.6, metalness: 0.05 },
  m_starter_hustler: { topColor: '#3b4a3a', bottomColor: '#2a2d33', footwearColor: '#e5e5e5', roughness: 0.65, metalness: 0.04 },
  m_starter_driver: { topColor: '#a8743f', bottomColor: '#3d5a7a', footwearColor: '#1a1a1a', roughness: 0.62, metalness: 0.04 },
  m_starter_mask: { topColor: '#2a2a2e', bottomColor: '#1c1c1e', footwearColor: '#151515', roughness: 0.6, metalness: 0.05 },
  m_starter_shadow: { topColor: '#1e1f24', bottomColor: '#16171a', footwearColor: '#101010', roughness: 0.6, metalness: 0.05 },
  m_starter_gost: { topColor: '#111114', bottomColor: '#0d0d10', footwearColor: '#0b0b0b', roughness: 0.65, metalness: 0.03 },
  m_starter_runner: { topColor: '#3a4a5c', bottomColor: '#2a2d33', footwearColor: '#e5e5e5', roughness: 0.65, metalness: 0.04 },
  m_starter_police: { topColor: '#2d3a4f', bottomColor: '#1f2633', footwearColor: '#111111', roughness: 0.55, metalness: 0.08 },
  m_starter_sentinel: { topColor: '#2b2f36', bottomColor: '#1c1f24', footwearColor: '#151515', roughness: 0.5, metalness: 0.2 },
  f_starter_hustler: { topColor: '#5d6b47', bottomColor: '#1c1c1e', footwearColor: '#e5e5e5', roughness: 0.65, metalness: 0.04 },
  f_starter_mama_chidi: { topColor: '#c46a2c', bottomColor: '#1f2f5a', footwearColor: '#3a2a1f', roughness: 0.6, metalness: 0.03 },
  f_starter_zara: { topColor: '#722334', bottomColor: '#722334', footwearColor: '#321720', roughness: 0.45, metalness: 0.03 },
  f_starter_casual: { topColor: '#ef8426', bottomColor: '#192879', footwearColor: '#f1f1f1', roughness: 0.68, metalness: 0.04 },
  f_starter_ankara: { topColor: '#edd6ae', bottomColor: '#223876', footwearColor: '#1f8a70', roughness: 0.52, metalness: 0.10 },
  f_starter_long: { topColor: '#0f6a46', bottomColor: '#0d4e34', footwearColor: '#2b2b2b', roughness: 0.60, metalness: 0.05 },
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

function starter(id: string, name: string, description: string, skeleton: string): OutfitDefinition {
  const model = CHARACTER_ASSETS[STARTER_MODELS[id]];
  const style = OUTFIT_MATERIAL_STYLES[id];
  return {
    id, name, description, bodyTypeId: model.gender,
    starter: true, price: 0, forSale: false, slots: ['full', 'footwear'],
    swatch: [style.topColor, style.bottomColor, style.footwearColor],
    asset: { status: 'ready', url: model.glbUrl!, skeleton },
  };
}

const CHILD_LOOKS = [
  starter('m_starter_boy9', 'Tobi (9)', 'Olive jacket and chinos.', 'Mixamo'),
  starter('m_starter_boy10', 'Emeka (10)', 'Red T-shirt and jeans.', 'Mixamo'),
  starter('m_starter_boy13', 'Daniel (13)', 'Graphic tee and black jeans.', 'Mixamo'),
  starter('f_starter_girl7', 'Ada (7)', 'Yellow tee and jeans.', 'Mixamo'),
  starter('f_starter_girl9', 'Zainah (9)', 'Denim jacket and coral tee.', 'Mixamo'),
  starter('f_starter_girl12', 'Ife (12)', 'Mint print blouse and shorts.', 'Mixamo'),
];

const STARTER_LOOKS = [
  starter('m_starter_casual', 'Varsity', 'Varsity jacket, cargo trousers and trainers.', 'Armature'),
  starter('m_starter_kaftan', 'Senator', 'Tailored navy tunic with an embroidered collar.', 'Armature'),
  starter('m_starter_ankara', 'Politician', 'Cream agbada with navy embroidery, coral beads and a fila.', 'Mixamo'),
  starter('m_starter_street_guy', 'Skater', 'Green hoodie, jacket and skateboard.', 'Custom humanoid'),
  starter('m_starter_rider', 'Red Rider', 'Original red riding suit and black helmet.', 'Mixamo'),
  starter('m_starter_sulex', 'Sulex', 'Black graphic T-shirt and black jeans.', 'Mixamo'),
  starter('m_starter_kareem', 'Kareem', 'Black button-up shirt and belted trousers.', 'Mixamo'),
  starter('m_starter_hustler', 'Young Hustler', 'Black bomber jacket, olive tee, crossbody bag and cargo jeans.', 'Mixamo'),
  starter('m_starter_driver', 'Driver', 'Patterned short-sleeve shirt, grey vest, jeans, sandals and a backward cap.', 'Mixamo'),
  starter('m_starter_runner', 'Street Runner', 'Black balaclava, black zip tracksuit and a silver chain.', 'Mixamo'),
  starter('m_starter_mask', 'Mask Man', 'Grey balaclava, black half-zip tracksuit and a white tee.', 'Mixamo'),
  starter('m_starter_shadow', 'Shadow', 'Black hoodie, face mask, glasses, graphic print and a backpack.', 'Mixamo'),
  starter('m_starter_gost', 'Gost', 'Deep hood over a hidden face, tattered black cloak, tactical belt with pouches, knee pads and combat boots.', 'Mixamo'),
  starter('m_starter_police', 'Police officer', 'Black tactical uniform, vest and radio headset.', 'Mixamo'),
  starter('m_starter_sentinel', 'Iron Sentinel', 'Field shirt, camo cargo trousers and a gold chain.', 'Mixamo'),
  starter('f_starter_long', 'Emerald', 'Embroidered gown with a matching hijab.', 'Mixamo'),
  starter('f_starter_ankara', 'Regal lace', 'Lace blouse, Ankara wrapper and gele.', 'Mixamo'),
  starter('f_starter_casual', 'Ankara', 'Matching wax-print top and trousers.', 'Mixamo'),
  starter('f_starter_amara', 'Amara', 'Green wrap dress with layered gold necklaces.', 'Mixamo'),
  starter('f_starter_hustler', 'Young Hustler', 'Olive bomber jacket, black crop top, crossbody bag and cargo trousers.', 'Mixamo'),
  // Mama Chidi's model, but not her name: Mama Chidi is the shopkeeper and the first employer in the story.
  starter('f_starter_mama_chidi', 'Market Trader', 'Ankara blouse and wrapper, matching head tie and a work apron.', 'Mixamo'),
  starter('f_starter_zara', 'Zara', 'Burgundy draped dress with gold jewellery.', 'Mixamo'),
];

export type ClothingSlot = 'top' | 'bottom';
export type EquippedClothes = Partial<Record<ClothingSlot, string>>;
export interface StoreGarment extends OutfitDefinition {
  slot: ClothingSlot;
  slots: [ClothingSlot];
  thumbnail: string;
  shortSleeves?: boolean;
  shorts?: boolean;
}

const samples = [
  ['Midnight zip jacket', 'Midnight joggers', 8500, 6000],
  ['Ivory track jacket', 'Ivory track pants', 10000, 8500],
  ['Match day jersey', 'Match day joggers', 4500, 3500],
  ['Off duty tee', 'Off duty cargo pants', 3500, 3000],
  ['Cloud hoodie', 'Cloud shorts', 7000, 4500],
  ['California tee', 'California jeans', 4500, 5000],
  ['Expedition jacket', 'Expedition cargo pants', 12500, 8500],
  ['Race day jacket', 'Race day pants', 14500, 9500],
  ['Red thread tee', 'Red thread cargo pants', 6000, 6500],
] as const;

export const OUTFIT_CATALOGUE: StoreGarment[] = (['male', 'female'] as const).flatMap(bodyTypeId =>
  samples.flatMap(([top, bottom, topPrice, bottomPrice], index) => (['top', 'bottom'] as const).map(slot => {
    const sample = index + 1;
    const name = slot === 'top' ? top : bottom;
    const file = '/models/garments/' + sample + '-' + slot;
    return {
      id: bodyTypeId[0] + '_' + slot + '_' + sample,
      name, description: slot === 'top' ? 'Top' : 'Bottom',
      bodyTypeId, slot, slots: [slot],
      starter: false, forSale: true, price: slot === 'top' ? topPrice : bottomPrice,
      shortSleeves: slot === 'top' && [3, 4, 6, 9].includes(sample),
      shorts: slot === 'bottom' && sample === 5,
      swatch: [], thumbnail: file + '.webp',
      asset: { status: 'ready', url: file + '.glb', skeleton: 'Fitted to character' },
    };
  })));

export function ownedGarments(purchases: string[], body: BodyTypeId) {
  const result = new Set<string>();
  for (const receiptId of purchases) {
    const outfit = findOutfit(receiptId);
    if (outfit?.bodyTypeId === body) result.add(outfit.id);
    // A paid full look from an older save grants both pieces. Free starter looks had no receipt.
    const bundle = /^([mf])_wear([1-9])$/.exec(receiptId);
    if (bundle && bundle[1] === body[0]) {
      result.add(body[0] + '_top_' + bundle[2]);
      result.add(body[0] + '_bottom_' + bundle[2]);
    }
  }
  return [...result];
}

export const findOutfit = (id: string) => OUTFIT_CATALOGUE.find((o) => o.id === id);

export const starterOutfits = (bodyTypeId: BodyTypeId, includeChildren = false) => {
  const adults = STARTER_LOOKS.filter(o => o.bodyTypeId === bodyTypeId);
  return includeChildren ? [...adults, ...CHILD_LOOKS.filter(o => o.bodyTypeId === bodyTypeId)] : adults;
};

export const outfitsForSale = (bodyTypeId: BodyTypeId) => OUTFIT_CATALOGUE.filter((o) => o.forSale && o.bodyTypeId === bodyTypeId);

/** Only show previews for a ready asset and rig. */
export function canPreview3D(outfit: OutfitDefinition): boolean {
  return outfit.asset.status === 'ready' && BODY_TYPES[outfit.bodyTypeId].status === 'ready';
}

/**
 * Return the visible catalogue entry when its model is ready.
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
  // Catalogue invariant: at least three starters per body type.
  for (const id of Object.keys(BODY_TYPES) as BodyTypeId[]) {
    const n = starterOutfits(id).length;
    if (n < 3) console.warn(`[wardrobe] ${id} has ${n} starter outfits (expected at least 3)`);
  }
}
