import { leftRoadEdge, PLAYABLE, SECTION, worldToStreet } from '../streetlife/layout';
import { estateToAbuja, onLinkRoad } from './abujaLink';

/**
 * Where a car may be in Abuja Estate (world coordinates): the street's carriageway, from the left road
 * edge to the right kerb along the playable length, and the Estate Link's carriageway behind the street
 * (fictional link to Wuse II). Sidewalks, aprons and gardens are not drivable.
 */
const _st = { s: 0, u: 0 };
export function estateDrivable(x: number, z: number): boolean {
  worldToStreet(x, z, _st);
  const { s, u } = _st;
  if (s >= PLAYABLE.sMin - 4 && s <= PLAYABLE.sMax - 1 && u >= leftRoadEdge(s) + 0.2 && u <= SECTION.road[1] - 0.1) return true;
  if (s < PLAYABLE.sMin + 2) { const [X, Z] = estateToAbuja(x, z); return onLinkRoad(X, Z); }
  return false;
}
