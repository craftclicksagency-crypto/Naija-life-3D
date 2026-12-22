import type { SaveV1 } from '../../gameplay/saveStorage.ts';
import { spawnPoint, streetPoint, streetYaw } from '../streetlife/layout.ts';
import { TOWN_ALLOWED, inTown } from '../town/townPlan.ts';
import { inEstate } from './estatePad.ts';

/** Free places along the estate's main street (s) for cars that have to move, beside the working street cars' own. */
const BAY_U = 10.6, BAY_S = [2, -10, 31, 54, 78, 90];

/**
 * Saves from before Abuja Estate stood in Wuse II: whoever was on one of the streets it now covers is in the estate, at its
 * starting place, and a car parked there (or where the town's houses now are) stands on the estate's main street. All else as saved.
 */
export function movedWithTheCity(s: SaveV1): SaveV1 {
  if (s.city === 2) return s;
  const owned = s.owned as { vehicles?: { parked?: { districtId: string; x: number; z: number; yaw: number } | null }[] } | undefined;
  const taken = (p?: { districtId: string; x: number; z: number } | null) => !!p && p.districtId === 'wuse-2' && Number.isFinite(p.x) && Number.isFinite(p.z) && (inEstate(p.x, p.z) || (TOWN_ALLOWED && inTown(p.x, p.z)));
  let out: SaveV1 = { ...s, city: 2 };
  if (s.location === 'wuse-2' && inEstate(s.player.x, s.player.z)) {
    const p = spawnPoint();
    out = { ...out, location: 'abuja-estate', player: { x: p.x, y: p.y, z: p.z, yaw: s.player.yaw } };
  }
  if (Array.isArray(owned?.vehicles) && owned.vehicles.some((v) => taken(v?.parked))) {
    let bay = 0;
    out = { ...out, owned: { ...owned, vehicles: owned.vehicles.map((v) => {
      if (!taken(v?.parked)) return v;
      const at = BAY_S[bay++ % BAY_S.length], q = streetPoint(at, BAY_U, 0);
      return { ...v, parked: { districtId: 'abuja-estate', x: q.x, z: q.z, yaw: streetYaw(at) } };
    }) } };
  }
  return out;
}
