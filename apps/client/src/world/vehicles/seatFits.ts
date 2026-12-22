import type { SeatFit } from '../../character/SeatedFigure';

/**
 * Where a seated person would come through the body of the car, how to fit them in (owner's report, 19 Dec 2026).
 *
 * Found by drawing each car solid black and the person pink, from 18 directions, with the characters that showed most, and
 * taking the smallest move that hides them: [right, up, forward] in metres and the share of their size. Only the figure
 * moves: the seat, doors, exits and first-person eye stay. Seats not listed needed nothing (under about 20 cm² showing), and
 * the Abuja City Bus, the Security Interceptor and the open Dawn have nothing in their window frames, through which people are meant to be seen.
 * A new car, or a new character taller than these, needs measuring again (docs/assets/seat-fits.md).
 */
const pair = (x: number, y: number, z: number, k = 1) => ({ rear_left: [-x, y, z, k] as SeatFit, rear_right: [x, y, z, k] as SeatFit });
export const SEAT_FITS: Record<string, Partial<Record<string, SeatFit>>> = {
  // hips went through the rear wheel arch, heads through the quarter windows
  w201_1982: { front_passenger: [0.05, 0, 0, 1], ...pair(0.1, 0, 0.18) },
  // the floor pan is higher than the footwell estimate: feet hung under the car
  m3_e36: { driver: [0, 0, 0, 0.88], front_passenger: [0, 0.06, 0, 0.88], ...pair(0, 0.03, 0.18, 0.88) },
  gr_corolla_2023: { driver: [-0.06, 0, 0, 1], front_passenger: [0.06, 0, 0, 1], ...pair(0.06, 0, 0) },
  supra_1987: { driver: [0, 0.06, 0, 1], front_passenger: [0, 0.06, 0, 0.94], ...pair(0.1, 0, 0.18, 0.88) },
  firebird_1970: { driver: [-0.1, 0.06, 0, 1], front_passenger: [0.06, 0.06, 0, 1], ...pair(0.06, 0, 0.18, 0.88) },
  patrol: pair(0.06, 0, 0.09),
  city_jeep: pair(0.1, 0.06, 0, 0.88),
  city_car: pair(0, 0, 0.09),
  car_4k: pair(0.06, 0, 0),
  car_d: pair(0.06, 0, 0),
  cyber_car: pair(0, 0, 0.09),
  puch: { driver: [0, 0.06, 0, 1], front_passenger: [0.06, 0, 0, 1] },
  sport_gt: { driver: [0, 0.06, 0, 0.94], front_passenger: [0.06, 0.06, 0, 0.94] },
  defender_130: { driver: [0, -0.05, 0, 1] },
  cybertruck: { driver: [-0.06, 0, 0, 1], front_passenger: [0.06, 0, 0, 1] },
  bmw_7_e38: { driver: [0, -0.05, 0, 1], front_passenger: [0, -0.05, 0, 1], ...pair(0, -0.05, 0) },
};
