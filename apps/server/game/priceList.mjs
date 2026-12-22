/**
 * Everything the server sells or pays for besides cars, homes and properties (INT-02), in whole naira. Copied from the
 * game (demoEconomy.ts, restaurant.ts, services.ts, wardrobe/catalogue.ts, armoryCore.ts, missionsCore.ts...);
 * tools/reconcile/economy.test.mjs fails if any price stops matching. The server's price is the one charged: a request
 * names what it wants, never how much. The client reads this list from GET /api/game/economy.
 *
 * `satiety` is how much hunger a portion restores (packages/shared/src/needs.ts SATIETY).
 */
import sites from '../../client/src/world/wuse2/geo/modelSiteData.ts';
import { HOMES } from './ownershipCatalogue.mjs';

export const MAX_QUANTITY = 10;
export const MAX_ORDER_PORTIONS = 20;
export const MAX_STORAGE_MOVE = 20;

const table = (rows, make) => Object.freeze(Object.fromEntries(rows.map((r) => [r[0], Object.freeze(make(r))])));
/** Items the player can carry in the Bag. */
export const ITEMS = table([
  // Mama Chidi's Provisions
  ['puff_puff', 'Puff-puff (5 pcs)', 300, 'food', 15], ['meat_pie', 'Meat pie', 700, 'food', 25],
  ['suya_wrap', 'Suya wrap', 1500, 'food', 35], ['jollof_pack', 'Jollof rice pack', 2000, 'food', 50],
  ['water', 'Bottled water', 200, 'drink', 3], ['zobo', 'Zobo drink', 400, 'drink', 5], ['chapman', 'Chapman', 900, 'drink', 5],
  // the Estate's and Wuse II's shops
  ['bread', 'Sliced bread', 1200, 'food', 30], ['noodles', 'Instant noodles', 350, 'food', 25], ['garri', 'Garri (1 kg)', 1500, 'food', 40],
  ['biscuits', 'Biscuits', 300, 'food', 10], ['plantain_chips', 'Plantain chips', 400, 'food', 12],
  ['malt', 'Malt drink', 600, 'drink', 6], ['yoghurt', 'Yoghurt', 800, 'drink', 8],
  // clinics
  ['paracetamol', 'Paracetamol (strip)', 500, 'medicine', 0], ['ors', 'Oral rehydration salts', 300, 'medicine', 0],
  ['first_aid', 'First-aid kit', 4500, 'medicine', 0], ['antimalarial', 'Antimalarial course', 3500, 'medicine', 0],
  // Iya Bisi's Kitchen
  ['r_jollof_chicken', 'Jollof rice & chicken', 3500, 'food', 60], ['r_pounded_yam_egusi', 'Pounded yam & egusi', 4000, 'food', 60],
  ['r_fried_rice_turkey', 'Fried rice & turkey', 4500, 'food', 60], ['r_goat_pepper_soup', 'Goat meat pepper soup', 3000, 'food', 40],
  ['r_moi_moi', 'Moi moi', 800, 'food', 20], ['r_dodo', 'Fried plantain (dodo)', 700, 'food', 20],
  ['r_zobo', 'Zobo (large)', 500, 'drink', 5], ['r_water', 'Bottled water', 300, 'drink', 3],
], ([id, name, price, category, satiety]) => ({ id, name, price, category, satiety }));

const SHOP = ['puff_puff', 'meat_pie', 'suya_wrap', 'jollof_pack', 'water', 'zobo', 'chapman'];
export const RESTAURANT_MENU = Object.freeze(Object.keys(ITEMS).filter((id) => id.startsWith('r_')));
export const RESTAURANT_TABLES = Object.freeze(['t1', 't2', 't3']);

const STOCK = {
  mama_chidi: SHOP,
  'w2-kiosk': ['water', 'zobo', 'chapman', 'puff_puff', 'meat_pie'],
  'w2-suya': ['suya_wrap', 'water', 'zobo'],
  'estate-supermarket': ['bread', 'noodles', 'garri', 'biscuits', 'plantain_chips', 'malt', 'yoghurt', 'water', 'zobo', 'chapman'],
  'estate-market': ['garri', 'plantain_chips', 'puff_puff', 'meat_pie', 'water', 'zobo'],
  'estate-store': ['biscuits', 'noodles', 'malt', 'water', 'chapman'],
  'estate-clinic': ['paracetamol', 'ors', 'first_aid'],
  'estate-hospital': ['paracetamol', 'ors', 'first_aid', 'antimalarial'],
  'w2-supermarket': ['bread', 'noodles', 'garri', 'biscuits', 'plantain_chips', 'malt', 'yoghurt', 'water', 'zobo', 'chapman'],
  'w2-market': ['garri', 'plantain_chips', 'puff_puff', 'meat_pie', 'water', 'zobo'],
  'w2-clinic': ['paracetamol', 'ors', 'first_aid'],
};
// Wuse II's corner shops and market on real OSM buildings sell the same list as the same kind of shop (services.ts)
const SITE_STOCK = { shop: 'estate-store', market: 'w2-market' };
for (const s of sites.sites) if (SITE_STOCK[s.kind] && !STOCK[s.id]) STOCK[s.id] = STOCK[SITE_STOCK[s.kind]];
export const SHOPS = Object.freeze(Object.fromEntries(Object.entries(STOCK).map(([id, list]) => [id, Object.freeze([...list])])));

/** Clothes: nine looks, a top and a bottom each, cut for each body (wardrobe/catalogue.ts `samples`). */
const LOOKS = [
  ['Midnight zip jacket', 'Midnight joggers', 8500, 6000], ['Ivory track jacket', 'Ivory track pants', 10000, 8500],
  ['Match day jersey', 'Match day joggers', 4500, 3500], ['Off duty tee', 'Off duty cargo pants', 3500, 3000],
  ['Cloud hoodie', 'Cloud shorts', 7000, 4500], ['California tee', 'California jeans', 4500, 5000],
  ['Expedition jacket', 'Expedition cargo pants', 12500, 8500], ['Race day jacket', 'Race day pants', 14500, 9500],
  ['Red thread tee', 'Red thread cargo pants', 6000, 6500],
];
export const GARMENTS = Object.freeze(Object.fromEntries(['m', 'f'].flatMap((body) => LOOKS.flatMap(([top, bottom, topPrice, bottomPrice], i) => [
  [`${body}_top_${i + 1}`, Object.freeze({ name: top, price: topPrice })], [`${body}_bottom_${i + 1}`, Object.freeze({ name: bottom, price: bottomPrice })],
]))));
export const OUTFIT_CLOUT = 25;

/** Tips: named recipients, one amount (cashTip.ts, landmarkActionsCore.ts). */
export const TIP_AMOUNT = 1000;
export const TIPS = Object.freeze({
  street_vendor: Object.freeze({ phrase: 'a street vendor', clout: 15 }),
  'w2-nightclub-dj': Object.freeze({ phrase: 'the VIP Lounge DJ', clout: 20 }),
});

export const WEAPONS = Object.freeze({
  'licensed-pistol': Object.freeze({ name: 'Licensed Security Sidearm', price: 12_000, licence: true }),
  'tactical-carbine': Object.freeze({ name: 'Tactical Escort Carbine', price: 28_000, licence: true }),
  'blackmarket-glock': Object.freeze({ name: 'Unregistered Street Pistol', price: 8_500, licence: false }),
  'street-ak': Object.freeze({ name: 'Unregistered Automatic Rifle', price: 24_000, licence: false }),
});
export const LICENCE_PRICE = 5_000, LICENCE_MAX_HEAT = 40, LICENCE_CLOUT = 15;
export const VIP_TABLE = Object.freeze({ price: 5_000, clout: 45 });
export const SPONSORED_POST = Object.freeze({ price: 500, clout: 10 });
export const RECRUIT = Object.freeze({ price: 2_000, clout: 15 });
export const RALLY = Object.freeze({ price: 3_000, clout: 30, approval: 18 });
export const WEDDING = Object.freeze({ price: 15_000, clout: 120 });
export const DATE_CLOUT = 25, HEIR_CLOUT = 40, MAX_HEIRS = 8;
export const RANSOM = 10_000, GROUND_TAX = 2_000;
export const STUDIO = Object.freeze({ price: 2_500, clout: 35, streams: 1_200, royalties: 600 });
export const PROMOTION = Object.freeze({ price: 1_000, clout: 20, streams: 5_000, royalties: 3_500 });
export const GENRES = Object.freeze(['afrobeats', 'amapiano', 'street-pop', 'fuji-fusion', 'alte']);

export const HOME_CAPACITY = Object.freeze({ slum_room: 20, no12: 60 });
if (Object.keys(HOMES).some((id) => !HOME_CAPACITY[id])) throw new Error('every home needs a storage capacity');
