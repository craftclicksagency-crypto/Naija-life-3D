import { resamplePath } from './trafficCore.ts';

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

export function formation(vip: Vip): MotorcadeMember[] {
  const cars = vip === 'politician'
    ? ['police_one','police_two','city_jeep','century_1997','car_two','city_jeep','patrol']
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
