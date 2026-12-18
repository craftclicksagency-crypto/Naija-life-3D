import { resamplePath } from './trafficCore.ts';
import { isWithheld } from '../world/vehicles/withheldVehicles.ts';

export type Vip = 'politician' | 'celebrity' | 'business';
export const VIP_ORDER: Vip[] = ['politician', 'celebrity', 'business'];
export interface MotorcadeMember {
  vip: Vip;
  index: number;
  security: boolean;
  passenger?: 'politician_agbada' | 'musician_star' | 'business_mogul';
  type: string;
  start: number;
}

/**
 * The President's car, in the middle of the politician's motorcade: the 2021 Cadillac Escalade (owner decision, 16 Dec
 * 2026). While its files are withheld (withheldVehicles.ts) the Century carries the President, as it did before, and the
 * second Jeep takes the Century's escort place again (owner decision for integration/dec18, 18 Dec 2026).
 */
export const PRESIDENT_CAR = isWithheld('escalade_2021') ? 'century_1997' : 'escalade_2021';
const SECOND_ESCORT = PRESIDENT_CAR === 'century_1997' ? 'city_jeep' : 'century_1997';

export function formation(vip: Vip): MotorcadeMember[] {
  // politician: the Escalade carries the President (the middle car); the Century, which carried them until
  // 16 Dec 2026, stays in the motorcade as an escort in place of the second Jeep
  const cars = vip === 'politician'
    ? ['police_one','police_two','city_jeep',PRESIDENT_CAR,'car_two',SECOND_ESCORT,'patrol']
    : vip === 'celebrity'
      ? ['patrol','sport_porsche','star_limo','car_two']
      : ['police_two','car_4k','car_two','car_d'];
  return cars.map((type, index) => ({
    type, vip, index, start: 3 + (cars.length - 1 - index) * 11,
    security: index === 0 || (vip === 'politician' && index === cars.length - 1),
    passenger: index !== Math.floor(cars.length / 2) ? undefined :
      vip === 'politician' ? 'politician_agbada' : vip === 'celebrity' ? 'musician_star' : 'business_mogul',
  }));
}

// Reserve the full lane before registering any car, including on a tight bend.
export function fitsFormation(lane: [number,number][], members: MotorcadeMember[], clear: (x:number,z:number)=>boolean) {
  const {path,cum} = resamplePath(lane);
  if (cum[cum.length - 1] < members[0].start + 30) return false;
  const centres: [number,number][] = [];
  for (const member of members) {
    const [x,z] = path[member.start];
    if (!clear(x,z) || centres.some(([a,b]) => Math.hypot(a-x,b-z) < 7)) return false;
    centres.push([x,z]);
  }
  return true;
}
