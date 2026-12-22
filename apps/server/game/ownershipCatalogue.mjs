/**
 * What can be owned, and for how much, on the server (roadmap M4; docs/OWNERSHIP_SERVER_M4.md). Game values copied from
 * the client (gameplay/vehicleEconomy.ts, gameplay/housing.ts, world/wuse2/geo/modelSiteData.ts); ownership.test.mjs
 * fails if they drift. The server's price is the one charged: no client price overrides it.
 *
 * Cars carry their licence status from the project's own records, read at start-up:
 *  - verified: assets/licences/vehicles.json says the source licence allows commercial use;
 *  - owner_made: the owner's own Meshy cars (world/vehicles/cityFleet.json; confirmed 15-16 Dec 2026);
 *  - unresolved: in vehicles.json with an open rights question (the 1997 Toyota Century, the 1987 Toyota Supra);
 *  - unrecorded: the 12 uploaded cars (world/vehicles/uploadedFleet.json), licences not yet recorded.
 * The last two are release-blocked: a server started for release (release: true) never sells them and reports any
 * already owned as unavailable (never spawned, never charged).
 */
import { readFileSync } from 'node:fs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

/** Naira, from gameplay/vehicleEconomy.ts CAR_PRICES. */
export const CAR_PRICES = Object.freeze({
  bike_city: 22000, bike_sport: 42000, city_car: 72000, car_4k: 109000, car_d: 118000, car_two: 160000,
  city_jeep: 194000, sport_porsche: 350000, puch: 325000, sport_gt: 420000, star_limo: 490000,
  bus_city: 260000,
  bmw_7_e38: 140000, suburban: 300000, cyber_car: 380000, defender_130: 410000, land_cruiser_2022: 450000,
  escalade_2021: 520000, maybach_vision6: 650000,
  civic_type_r: 230000, cybertruck: 480000, eqs_580_2021: 560000, dawn_2016: 700000, cullinan: 780000,
  w201_1982: 60000, supra_1987: 95000, m3_e36: 110000, firebird_1970: 125000, century_1997: 150000, gr_corolla_2023: 180000,
});

/** Police vehicles belong to the government and are never sold to players (owner, 22 Dec 2026). The city bus is sold. */
export const GOVERNMENT_VEHICLES = Object.freeze(new Set(['police_one', 'police_two', 'patrol']));

const LICENCES = json('../../../assets/licences/vehicles.json').vehicles;
const OWNER_MADE = new Set(Object.keys(json('../../client/src/world/vehicles/cityFleet.json')));
const UPLOADED = new Set(Object.keys(json('../../client/src/world/vehicles/uploadedFleet.json')));
export const RELEASE_BLOCKED = Object.freeze(['unresolved', 'unrecorded']);

export function licenceOf(typeId) {
  if (OWNER_MADE.has(typeId)) return 'owner_made';
  if (UPLOADED.has(typeId)) return 'unrecorded';
  const record = LICENCES.find((v) => v.id === typeId);
  if (record) return record.status === 'verified' ? 'verified' : 'unresolved';
  return null; // not in the game's fleet (a withdrawn model): never sold, never spawned
}

/** The car as the dealership offers it, or null if it is not for sale on this server. */
export function carForSale(typeId, { release = false } = {}) {
  const price = Object.hasOwn(CAR_PRICES, typeId) ? CAR_PRICES[typeId] : null;
  const licence = licenceOf(typeId);
  if (price == null || !licence || GOVERNMENT_VEHICLES.has(typeId)) return null;
  if (release && RELEASE_BLOCKED.includes(licence)) return null;
  return { typeId, price, licence };
}

/** Whether a car the player already owns may appear and be driven on this server. */
export const carAvailable = (typeId, { release = false } = {}) => {
  const licence = licenceOf(typeId);
  return !!licence && !(release && RELEASE_BLOCKED.includes(licence));
};

/** Plate numbers: gameplay/vehicleEconomy.ts newPlate, the same game identifier (not a real registration). */
export function newPlate(seq) {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const n = (seq * 7919 + 1301) % 1000;
  return `ABJ ${String(n).padStart(3, '0')} ${L[(seq * 5) % L.length]}${L[(seq * 11 + 3) % L.length]}`;
}

/** Homes to rent or buy (gameplay/housing.ts HOMES): weekly rent and price in naira. */
export const HOMES = Object.freeze({
  slum_room: { id: 'slum_room', name: 'Zinc room', weeklyRent: 3000, price: 250000 },
  no12: { id: 'no12', name: 'Bungalow No. 12', weeklyRent: 12000, price: 750000 },
});
export const RENT_WEEK = 7;
export const GRACE_DAYS = 3;
export const STARTER_HOME = 'slum_room';

/**
 * The Estate app's listings (modelSiteData.ts, kind 'property'): price in naira. `devOnly` listings use the owner's
 * local-only models, so the client offers them only where that model exists; a release server never sells them.
 */
export const PROPERTIES = Object.freeze({
  'w2-prop-offices': { price: 1000000, label: 'Office tower' },
  'w2-prop-hospital': { price: 950000, label: 'Private hospital' },
  'w2-prop-nl-bank-01': { price: 850000, label: 'Office building' },
  'w2-prop-villa': { price: 800000, label: 'Villa' },
  'w2-prop-supermarket': { price: 750000, label: 'Supermarket' },
  'w2-prop-clinic': { price: 700000, label: 'Clinic' },
  'w2-prop-farmhouse': { price: 650000, label: 'Farmhouse' },
  'w2-prop-market': { price: 600000, label: 'Grocery market' },
  'w2-prop-apartments': { price: 550000, label: 'Apartment block' },
  'w2-prop-hearth': { price: 450000, label: 'Family house' },
  'w2-prop-store': { price: 400000, label: 'Mini mart' },
  'w2-prop-corner-shop': { price: 300000, label: 'Corner shop' },
  'w2-prop-red-house': { price: 350000, label: 'Red brick house' },
  'w2-prop-haven': { price: 320000, label: 'Modern house' },
  'w2-prop-naijalyfe-penthouse': { price: 1000000, label: 'Penthouse', devOnly: true },
  'w2-prop-naijalyfe-hotel': { price: 1000000, label: 'Apartment building', devOnly: true },
});

/** Game time: a game day is 1,440 game minutes and 48 real minutes of play. */
export const GAME_MINUTES_PER_REAL_MINUTE = 30;
export const gameDay = (minute) => 1 + Math.floor(minute / 1440);
