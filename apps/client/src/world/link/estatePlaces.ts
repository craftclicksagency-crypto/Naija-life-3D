import { worldToGeo, type DestCategory } from '@naija-life/shared';
import { streetPoint } from '../streetlife/layout';
import { MAMA_CHIDI } from '../buildings/mamaChidi';
import { RESTAURANT } from '../buildings/restaurant';
import { HOME_GATE } from '../buildings/starterHome';
import { estateToAbuja } from './abujaLink';

/**
 * Abuja Estate's places as map destinations. The estate is fictional, so its map position is the
 * link's artistic placement (world/link/abujaLink.ts), never a claimed real location. Each place's
 * target is the sidewalk in front of it.
 */
export interface EstatePlace { id: string; name: string; category: DestCategory; detail: string; s: number; u: number }
export const ESTATE_PLACES: EstatePlace[] = [
  { id: 'estate-mama-chidi', name: MAMA_CHIDI.name, category: 'shopping', detail: 'Provisions shop', s: MAMA_CHIDI.anchor.s, u: -7.6 },
  { id: 'estate-iya-bisi', name: RESTAURANT.name, category: 'food', detail: 'Restaurant', s: RESTAURANT.anchor.s, u: 4.6 },
  { id: 'estate-home', name: 'Your home', category: 'other', detail: 'Starter home, No. 12', s: (HOME_GATE.s0 + HOME_GATE.s1) / 2, u: -8.2 },
];

/** Game places for the destination list (Abuja frame position and the fictional map position). */
export function estateGamePlaces() {
  return ESTATE_PLACES.map((p) => {
    const w = streetPoint(p.s, p.u);
    const [x, z] = estateToAbuja(w.x, w.z);
    const g = worldToGeo(x, z);
    return { id: p.id, name: p.name, category: p.category, districtId: 'abuja-estate', x, z, lat: g.lat, lon: g.lon, detail: p.detail };
  });
}
