import type { BodyPose } from '../character/animation/bodyPoses';
import { STARTER_HOME } from '../world/buildings/starterHome';
import { toStreet } from '../world/buildings/enterable';
import { activeLocationId } from '../world/activeLocation';
import { COMMUNITY_BUILDINGS, communityBuildingAt } from '../world/community/communityPlan';
import { ROOM_REST, inSlumRoom, roomToWorld, roomYaw, slumRoomFloor } from '../world/community/slumRoomPlan';
import type { HomeId } from './housing';

/**
 * Sitting and lying on the starter home's furniture (Phase 02, owner 21 Dec 2026: "lie down on bed, sit on chair").
 * Each spot is in the home's local frame (starterHome.ts: x from the front wall inward, z along the street, y up from
 * the floor), matched to the furniture drawn in StarterHomeBuilding.tsx:
 *   sofa       seat top 0.45 m, back rest at z -5.2, facing +z (the TV)
 *   chairs     seat top 0.475 m, either side of the kitchen table, backs on the outer side
 *   bed        blanket top 0.6 m, headboard at x 4.16 (pillows at x 3.95): lie with the feet at x 2.3, head to the pillow
 * `seat` is where the hips rest (lying: where the heels rest), `yaw` the way the body faces, `stand` where the player
 * stands to start and is put back on getting up (clear of the furniture's collider).
 */
export interface RestSpot {
  id: string;
  label: string;
  icon: string;
  pose: Extract<BodyPose, 'sit' | 'lie'>;
  seat: { x: number; y: number; z: number };
  yaw: number;
  stand: { x: number; z: number };
  /** Which home it is in (default No. 12). */
  home?: HomeId;
}

export const HOME_REST_SPOTS: RestSpot[] = [
  { id: 'sofa-left', label: 'Sit on the sofa', icon: '🛋️', pose: 'sit', seat: { x: -2.95, y: 0.45, z: -5.0 }, yaw: 0, stand: { x: -2.95, z: -4.1 } },
  { id: 'sofa-right', label: 'Sit on the sofa', icon: '🛋️', pose: 'sit', seat: { x: -1.85, y: 0.45, z: -5.0 }, yaw: 0, stand: { x: -1.85, z: -4.1 } },
  { id: 'chair-west', label: 'Sit at the table', icon: '🪑', pose: 'sit', seat: { x: -2.62, y: 0.475, z: 2.7 }, yaw: Math.PI / 2, stand: { x: -2.62, z: 1.6 } },
  { id: 'chair-east', label: 'Sit at the table', icon: '🪑', pose: 'sit', seat: { x: -0.98, y: 0.475, z: 2.7 }, yaw: -Math.PI / 2, stand: { x: -0.98, z: 1.6 } },
  { id: 'bed', label: 'Lie on the bed', icon: '🛏️', pose: 'lie', seat: { x: 2.3, y: 0.6, z: -4.2 }, yaw: -Math.PI / 2, stand: { x: 1.75, z: -4.2 } },
];

/** The slum room's chair and mattress (world/community/slumRoomPlan.ts), in that room's frame. */
export const ROOM_REST_SPOTS: RestSpot[] = [
  { id: 'room-chair', label: 'Sit on the chair', icon: '🪑', pose: 'sit', ...ROOM_REST.chair, home: 'slum_room' },
  { id: 'room-mattress', label: 'Lie on the mattress', icon: '🛏️', pose: 'lie', ...ROOM_REST.mattress, home: 'slum_room' },
];

/** World placement of a spot, for the home the player is in now (New Dawn Community, or Abuja Estate's own). */
export function restSpotWorld(spot: RestSpot, floorY: number, playerX: number, playerZ: number) {
  if (spot.home === 'slum_room') {
    const y = slumRoomFloor.y;
    if (y === null || activeLocationId() !== 'wuse-2' || !inSlumRoom(playerX, playerZ)) return null;
    const seat = roomToWorld(spot.seat.x, spot.seat.z), stand = roomToWorld(spot.stand.x, spot.stand.z);
    return { seat: { ...seat, y: y + spot.seat.y }, stand: { ...stand, y }, yaw: roomYaw(spot.yaw) };
  }
  if (activeLocationId() === 'wuse-2') {
    const b = communityBuildingAt(playerX, playerZ);
    const home = COMMUNITY_BUILDINGS.find((c) => c.def === STARTER_HOME);
    if (!b || b !== home) return null;
    // the community's buildings stand unrotated: world = centre + local
    return {
      seat: { x: b.at[0] + spot.seat.x, y: b.floorY + spot.seat.y, z: b.at[1] + spot.seat.z },
      stand: { x: b.at[0] + spot.stand.x, y: b.floorY, z: b.at[1] + spot.stand.z },
      yaw: spot.yaw,
    };
  }
  if (activeLocationId() !== 'abuja-estate') return null;
  // the estate's street runs straight along -z here (layout.ts: no bend before s 30): x = u, z = -s
  const w = (x: number, z: number) => { const p = toStreet(STARTER_HOME, x, z); return { x: p.u, z: -p.s }; };
  const seat = w(spot.seat.x, spot.seat.z), stand = w(spot.stand.x, spot.stand.z);
  // local +x is world -x and local +z is world -z (toStreet with the home on the left side): a half turn
  return { seat: { ...seat, y: floorY + spot.seat.y }, stand: { ...stand, y: floorY }, yaw: spot.yaw + Math.PI };
}

/** A request from the interaction buttons, taken by LocalPlayer on its next frame. */
let pending: RestSpot | null = null;
let resting: RestSpot | null = null;
export const homeRest = {
  request(spot: RestSpot) { pending = spot; },
  take(): RestSpot | null { const p = pending; pending = null; return p; },
  /** The spot the player is sitting or lying on now (set by LocalPlayer). */
  resting: () => resting,
  setResting(spot: RestSpot | null) { resting = spot; },
};
