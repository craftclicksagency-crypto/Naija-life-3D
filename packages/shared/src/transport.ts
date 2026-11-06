/**
 * Local transport inside a playable area (taxi, own car, walking): one pricing model and one set of
 * journey-time estimates, used by the full-screen map, the phone and the taxi service.
 * Interstate travel is separate (statesRegistry.ts); moving between Abuja districts carries no
 * travel fee: a taxi fare pays for the ride, by distance and time.
 */
export interface TaxiTariff {
  /** Flag fall (₦). */
  base: number;
  /** Per road kilometre (₦). */
  perKm: number;
  /** Per estimated minute in traffic (₦). */
  perMin: number;
  /** Minimum fare (₦). */
  minimum: number;
  /** Fares are rounded up to this many naira. */
  roundTo: number;
  /** Average city speed used for the time estimate (km/h). */
  cityKmh: number;
  /** Minutes for the taxi to reach the pickup. */
  pickupMin: number;
}
export const TAXI_TARIFF: TaxiTariff = { base: 400, perKm: 180, perMin: 15, minimum: 600, roundTo: 50, cityKmh: 22, pickupMin: 2 };

export const WALK_KMH = 4.8;
export const DRIVE_KMH = 26;

export interface TaxiQuote { fare: number; km: number; minutes: number; pickupMinutes: number }

/** Fare and time for a taxi over a road route of `routeM` metres. */
export function taxiQuote(routeM: number, t: TaxiTariff = TAXI_TARIFF): TaxiQuote {
  const km = Math.max(0, routeM) / 1000;
  const minutes = Math.max(1, Math.round((km / t.cityKmh) * 60));
  const raw = t.base + t.perKm * km + t.perMin * minutes;
  const fare = Math.max(t.minimum, Math.ceil(raw / t.roundTo) * t.roundTo);
  return { fare, km: Math.round(km * 100) / 100, minutes, pickupMinutes: t.pickupMin };
}

/** Walking time (minutes, at least 1) for a route of `routeM` metres. */
export const walkMinutes = (routeM: number) => Math.max(1, Math.round((Math.max(0, routeM) / 1000 / WALK_KMH) * 60));
/** Driving time (minutes, at least 1) for a route of `routeM` metres. */
export const driveMinutes = (routeM: number) => Math.max(1, Math.round((Math.max(0, routeM) / 1000 / DRIVE_KMH) * 60));
