import { leftRoadEdge, PLAYABLE, SECTION, worldToStreet } from '../streetlife/layout';
import { distanceToGate, estateToAbuja, onLinkRoad, onMouthRoad, pastGate } from './abujaLink';
import { inEstate } from './estatePad';
import { onEstateRoadAsphalt } from '../streetlife/estateRoads';

/**
 * Where a car may be in Abuja Estate (world coordinates): the street's carriageway, from the left road
 * edge to the right kerb along the playable length, and the Estate Link's carriageway behind the street
 * (fictional link to Wuse II), and the estate roads' asphalt (Back Lane, Service Road, Clinic Road, the
 * roundabout and the two stubs; estateRoads.ts). Footways, the roundabout island, aprons and gardens are
 * not drivable.
 */
const _st = { s: 0, u: 0 };

/** Strictly the asphalt carriageway in Abuja Estate and the Estate Link road (used by AI traffic). */
export function estateCarriageway(x: number, z: number): boolean {
  worldToStreet(x, z, _st);
  const { s, u } = _st;
  if (s >= PLAYABLE.sMin - 4 && s <= PLAYABLE.sMax - 1 && u >= leftRoadEdge(s) + 0.2 && u <= SECTION.road[1] - 0.1) return true;
  if (onEstateRoadAsphalt(s, u)) return true;
  if (s < PLAYABLE.sMin + 2) { const [X, Z] = estateToAbuja(x, z); return onLinkRoad(X, Z) || onMouthRoad(X, Z); }
  return false;
}

/** Further than any car driving itself looks ahead (a taxi with its passenger: 95 m). */
const LOOK_AHEAD = 130;
/** Outside the estate, near its entrance: the real street, which Wuse II looks after once the car is over the line. */
export function pastEntrance(x: number, z: number): boolean {
  const [X, Z] = estateToAbuja(x, z);
  return !pastGate(X, Z) && distanceToGate(X, Z) < LOOK_AHEAD;
}
/** Inside the estate near its entrance, seen from Wuse II (its coordinates): the estate looks after it once the car is over the line. */
export const insideEntrance = (X: number, Z: number) => pastGate(X, Z) && distanceToGate(X, Z) < LOOK_AHEAD && inEstate(X, Z);

/** Where a player-driven or delivered car may drive in Abuja Estate (carriageway + roadside parking apron). */
export function estateDrivable(x: number, z: number): boolean {
  if (estateCarriageway(x, z)) return true;
  worldToStreet(x, z, _st);
  const { s, u } = _st;
  if (s >= -35 && s <= 115 && u >= leftRoadEdge(s) + 0.2 && u <= SECTION.apron[1] - 0.4) return true;
  return false;
}
