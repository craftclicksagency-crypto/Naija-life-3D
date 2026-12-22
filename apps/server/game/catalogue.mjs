/**
 * What the server charges and pays on the first day (roadmap M1), in whole naira. The prices and the wage are the game's
 * own (apps/client/src/gameplay/demoEconomy.ts); the origins are the owner's "Spread" (packages/shared/src/origins.ts,
 * 22 Dec 2026). tools/reconcile/game-authority.test.mjs fails if any of them stops matching the game.
 *
 * `satiety` (how much hunger a portion restores, 0-100) is new with the server and PROVISIONAL: a game-design number
 * for the owner to adjust, not something the client already had.
 */

/** Starting money per origin (origins.ts `balance`). */
export const ORIGIN_BALANCE = Object.freeze({
  hustler: 15_000,
  graduate: 25_000,
  family_provider: 20_000,
  returning_citizen: 60_000,
  connected_citizen: 100_000,
});

export const ORIGIN_NAME = Object.freeze({
  hustler: 'Hustler',
  graduate: 'Graduate',
  family_provider: 'Family Provider',
  returning_citizen: 'Returning Citizen',
  connected_citizen: 'Connected Citizen',
});

/** The parcel run (demoEconomy.ts DELIVERY_JOB): one wage, paid once on delivery. */
export const JOBS = Object.freeze({
  job_parcel_01: Object.freeze({ id: 'job_parcel_01', title: "Parcel delivery: Mama Chidi's", employer: "Mama Chidi's Provisions", wage: 3500 }),
});

/** Food and drink a player can buy and eat (demoEconomy.ts SHOP_CATALOGUE and ESTATE_GOODS). */
export const MEALS = Object.freeze(Object.fromEntries([
  // Mama Chidi's Provisions
  ['puff_puff', 'Puff-puff (5 pcs)', 300, 15],
  ['meat_pie', 'Meat pie', 700, 25],
  ['suya_wrap', 'Suya wrap', 1500, 35],
  ['jollof_pack', 'Jollof rice pack', 2000, 50],
  ['water', 'Bottled water', 200, 3],
  ['zobo', 'Zobo drink', 400, 5],
  ['chapman', 'Chapman', 900, 5],
  // the Estate street's shops
  ['bread', 'Sliced bread', 1200, 30],
  ['noodles', 'Instant noodles', 350, 25],
  ['garri', 'Garri (1 kg)', 1500, 40],
  ['biscuits', 'Biscuits', 300, 10],
  ['plantain_chips', 'Plantain chips', 400, 12],
  ['malt', 'Malt drink', 600, 6],
  ['yoghurt', 'Yoghurt', 800, 8],
].map(([id, name, price, satiety]) => [id, Object.freeze({ id, name, price, satiety })])));
