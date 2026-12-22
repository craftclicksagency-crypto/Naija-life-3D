import { activeLocationId } from '../activeLocation';
import { worldToStreet } from '../streetlife/layout';
import { localPlayerMotion } from '../../engine/playerMotion';
import { PARCEL_DESK_POINT, communityStreetPoint, inPlot } from './communityPlan';

/**
 * The player's place in the estate's street frame, for the rules of the starter home and the two shops. In Abuja Estate it
 * is the position itself. In New Dawn Community (Wuse II's world) the same buildings stand elsewhere, and a point in one of
 * them is read as that point of the building.
 */
export function playerStreetPoint(x: number, z: number): { s: number; u: number } {
  return (activeLocationId() === 'wuse-2' && communityStreetPoint(x, z)) || worldToStreet(x, z);
}
/** In one of the community's buildings (or on its doorstep). */
export const inCommunityBuilding = (x: number, z: number) => activeLocationId() === 'wuse-2' && communityStreetPoint(x, z) !== null;

/** Anywhere in New Dawn Community. */
export const inCommunity = (x: number, z: number) => activeLocationId() === 'wuse-2' && inPlot(x, z);
export const playerInCommunity = () => inCommunity(localPlayerMotion.position.x, localPlayerMotion.position.z);
/** Metres to the community's parcel desk (Infinity outside the community). */
export const parcelDeskDistance = (x: number, z: number) =>
  inCommunity(x, z) ? Math.hypot(x - PARCEL_DESK_POINT.x, z - PARCEL_DESK_POINT.z) : Infinity;
