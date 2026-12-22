/**
 * Dealership prices for the approved vehicle collection: game-economy values in naira, set for the
 * game's wages (a delivery pays ₦3,500) and configurable here. They are not, and do not claim to be,
 * real-world market prices for these cars.
 */
export const CAR_PRICES: Record<string, number> = {
  bike_city: 22000,
  bike_sport: 42000,
  city_car: 72000,
  car_4k: 109000,
  car_d: 118000,
  car_two: 160000,
  city_jeep: 194000,
  sport_porsche: 350000,
  puch: 325000,
  sport_gt: 420000,
  star_limo: 490000,
  // police_one, police_two and patrol: government vehicles, never sold (GOVERNMENT_VEHICLES)
  bus_city: 260000,
  // the owner's uploads of 16 Dec 2026 (game values)
  bmw_7_e38: 140_000,
  suburban: 300_000,
  cyber_car: 380_000,
  defender_130: 410_000,
  land_cruiser_2022: 450_000,
  escalade_2021: 520_000,
  maybach_vision6: 650_000,
  // the owner's uploads of 18 Dec 2026 (game values)
  civic_type_r: 230_000,
  cybertruck: 480_000,
  eqs_580_2021: 560_000,
  dawn_2016: 700_000,
  cullinan: 780_000,
  w201_1982: 60_000,
  supra_1987: 95_000,
  m3_e36: 110_000,
  firebird_1970: 125_000,
  century_1997: 150_000,
  gr_corolla_2023: 180_000,
};

/**
 * Police vehicles belong to the government and are never sold to players (owner, 22 Dec 2026: "police is under
 * government"). They keep their place in the city (escorts, patrols); the city bus stays for sale.
 */
export const GOVERNMENT_VEHICLES: ReadonlySet<string> = new Set(['police_one', 'police_two', 'patrol']);

/** Plate numbers for delivered cars: FCT-style lettering, a game identifier (not a real registration). */
export function newPlate(seq: number): string {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const n = (seq * 7919 + 1301) % 1000;
  return `ABJ ${String(n).padStart(3, '0')} ${L[(seq * 5) % L.length]}${L[(seq * 11 + 3) % L.length]}`;
}
