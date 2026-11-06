/**
 * Dealership prices for the approved vehicle collection: game-economy values in naira, set for the
 * game's wages (a delivery pays ₦3,500) and configurable here. They are not, and do not claim to be,
 * real-world market prices for these cars.
 */
export const CAR_PRICES: Record<string, number> = {
  w201_1982: 60_000,
  supra_1987: 95_000,
  m3_e36: 110_000,
  firebird_1970: 125_000,
  century_1997: 150_000,
  gr_corolla_2023: 180_000,
};

/** Plate numbers for delivered cars: FCT-style lettering, a game identifier (not a real registration). */
export function newPlate(seq: number): string {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const n = (seq * 7919 + 1301) % 1000;
  return `ABJ ${String(n).padStart(3, '0')} ${L[(seq * 5) % L.length]}${L[(seq * 11 + 3) % L.length]}`;
}
