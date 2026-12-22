/**
 * Where each vehicle's lamps are, so the night glow and the hazard lights sit on them (world/sky/WorldSky.tsx).
 * Model-local metres, as in the vehicle specs: x across (lamps are mirrored at +x and -x; 0 = one lamp in the middle,
 * as on a bike), y up from the ground, z forward. `head` is the headlight, `tail` the taillight.
 *
 * Read by eye from straight front and back views of each near model with a 10 cm grid (taillights first found by colour),
 * then pushed onto the body surface by a ray (21 December 2026). Evidence: .local/lamps/ on Sulex's PC. Approximate:
 * within a few centimetres where the lamp is drawn, and an estimate on models whose lamps are not drawn as separate parts
 * (firebird_1970, civic_type_r, dawn_2016, cyber_car, defender_130, car_two).
 */
export interface VehicleLamps { head: [number, number, number]; tail: [number, number, number] }

export const VEHICLE_LAMPS: Record<string, VehicleLamps> = {
  m3_e36: { head: [0.6, 0.6, 2.23], tail: [0.55, 0.7, -2.11] },
  w201_1982: { head: [0.6, 0.62, 1.98], tail: [0.51, 0.615, -2.19] },
  century_1997: { head: [0.69, 0.72, 2.44], tail: [0.66, 0.7, -2.56] },
  gr_corolla_2023: { head: [0.72, 0.82, 2.22], tail: [0.78, 0.95, -2.22] },
  supra_1987: { head: [0.55, 0.88, 2.14], tail: [0.49, 0.81, -2.20] },
  firebird_1970: { head: [0.62, 0.62, 2.21], tail: [0.6, 0.62, -2.44] },
  bus_city: { head: [0.95, 0.7, 4.99], tail: [0.85, 1.15, -5.20] },
  star_limo: { head: [0.68, 1.15, 2.33], tail: [0.78, 1.07, -2.52] },
  sport_porsche: { head: [0.62, 0.88, 2.30], tail: [0.7, 0.95, -2.30] },
  car_two: { head: [0.75, 1.05, 2.22], tail: [0.88, 1, -2.23] },
  police_one: { head: [0.8, 0.95, 2.57], tail: [0.88, 1, -2.57] },
  patrol: { head: [0.85, 0.75, 2.49], tail: [0.62, 0.79, -2.35] },
  police_two: { head: [0.72, 1, 2.53], tail: [0.76, 1.04, -2.26] },
  bike_city: { head: [0, 0.97, 0.86], tail: [0, 0.95, -1.06] },
  bike_sport: { head: [0, 0.95, 0.78], tail: [0, 0.92, -0.80] },
  city_jeep: { head: [0.42, 1.2, 2.48], tail: [0.85, 1.12, -2.49] },
  city_car: { head: [0.6, 0.72, 1.92], tail: [0.55, 0.84, -2.02] },
  puch: { head: [0.62, 0.68, 2.31], tail: [0.6, 0.72, -2.12] },
  sport_gt: { head: [0.7, 0.55, 2.29], tail: [0.72, 0.7, -2.11] },
  car_4k: { head: [0.62, 0.78, 2.28], tail: [0.64, 0.99, -2.35] },
  car_d: { head: [0.62, 0.8, 2.28], tail: [0.64, 0.99, -2.35] },
  escalade_2021: { head: [0.72, 1.12, 2.42], tail: [0.77, 1.2, -2.51] },
  land_cruiser_2022: { head: [0.75, 1.05, 2.26], tail: [0.58, 1.22, -2.43] },
  bmw_7_e38: { head: [0.72, 0.7, 2.51], tail: [0.65, 0.69, -2.36] },
  suburban: { head: [0.67, 1.05, 2.85], tail: [0.82, 1.08, -2.71] },
  maybach_vision6: { head: [0.65, 0.68, 2.68], tail: [0.8, 0.72, -2.87] },
  cyber_car: { head: [0.78, 0.98, 2.52], tail: [0.82, 1, -2.25] },
  defender_130: { head: [0.68, 0.98, 2.70], tail: [0.82, 1, -2.70] },
  eqs_580_2021: { head: [0.72, 0.85, 2.63], tail: [0.74, 0.91, -2.40] },
  civic_type_r: { head: [0.7, 0.82, 2.30], tail: [0.72, 0.95, -2.30] },
  cullinan: { head: [0.72, 0.95, 2.38], tail: [0.75, 1.03, -2.48] },
  dawn_2016: { head: [0.68, 0.78, 2.66], tail: [0.72, 0.85, -2.40] },
  cybertruck: { head: [0.75, 1.02, 2.69], tail: [0.8, 1.33, -2.85] },
};
