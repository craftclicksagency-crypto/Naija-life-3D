import { COMMUNITY_START } from './communityPlan.ts';
import { SHANTY, PART_SIZE } from './shanty.ts';

/**
 * The player's rented room in New Dawn's slum (owner, 22 Dec 2026: "make this slum a house for every new user").
 *
 * It stands in the place of the zinc hut nearest the start point, on the lane the player walks in by, and is built in
 * code (SlumRoom.tsx), outside and in, so it is in every build: the slum model itself is for development and the test
 * app only (shanty.ts). Its hut from that model is left out where the room stands.
 *
 * Room frame: x across the room, z from the back wall (-) to the door wall (+), y up from the floor. The world frame
 * is the same or a half turn, as the door faces (`side`). Pure: no three.js, no React.
 */
const zincs = SHANTY.map((p, i) => ({ p, i })).filter(({ p }) => p.part === 'zinc');
const doorOf = (p: (typeof SHANTY)[number]) => ({ x: p.x, z: p.z + (p.turn === 2 ? -1 : 1) * (PART_SIZE.zinc.wall[1] / 2 + 0.8) });
const pick = zincs.reduce((best, h) => {
  const d = (q: typeof h) => { const o = doorOf(q.p); return Math.hypot(o.x - COMMUNITY_START.x, o.z - COMMUNITY_START.z); };
  return d(h) < d(best) ? h : best;
});

/** Index in SHANTY of the hut the room replaces. */
export const SLUM_ROOM_INDEX = pick.i;
const side = pick.p.turn === 2 ? -1 : 1;
export const SLUM_ROOM = {
  x: pick.p.x,
  z: pick.p.z,
  /** World yaw of the room frame (a half turn when its door faces north). */
  yaw: side === 1 ? 0 : Math.PI,
  /** Half the outside walls, across and deep (the same footprint as the hut it replaces). */
  hx: PART_SIZE.zinc.wall[0] / 2,
  hz: PART_SIZE.zinc.wall[1] / 2,
  wall: 0.08,
  height: 2.7,
  /** The doorway in the door wall, across the room. */
  door: { x0: -0.62, x1: 0.62, top: 2.05 },
  /** The camera stays below this inside. */
  ceiling: 2.55,
};

/** A room point in the world (no height). */
export function roomToWorld(lx: number, lz: number): { x: number; z: number } {
  return { x: SLUM_ROOM.x + side * lx, z: SLUM_ROOM.z + side * lz };
}
/** A room heading as a world heading. */
export const roomYaw = (yaw: number) => yaw + SLUM_ROOM.yaw;
/** True inside the room's walls. */
export function inSlumRoom(x: number, z: number): boolean {
  const lx = side * (x - SLUM_ROOM.x), lz = side * (z - SLUM_ROOM.z);
  return Math.abs(lx) < SLUM_ROOM.hx - SLUM_ROOM.wall && Math.abs(lz) < SLUM_ROOM.hz - SLUM_ROOM.wall;
}

/** Furniture, in the room frame: [x, z] centre, size [w, h, d], what it is. Drawn and made solid from this list. */
export interface RoomPiece { id: string; at: [number, number]; size: [number, number, number]; solid: boolean }
export const ROOM_FURNITURE: RoomPiece[] = [
  { id: 'mattress', at: [-1.85, -2.45], size: [2.0, 0.32, 1.05], solid: true },
  { id: 'trunk', at: [0.75, -2.72], size: [0.9, 0.48, 0.5], solid: true },
  { id: 'stove', at: [2.45, -2.62], size: [0.55, 0.62, 0.45], solid: true },
  { id: 'table', at: [2.25, 0.55], size: [0.7, 0.68, 0.6], solid: true },
  { id: 'chair', at: [2.25, 1.42], size: [0.46, 0.82, 0.46], solid: true },
  { id: 'bucket', at: [-2.55, 2.55], size: [0.36, 0.34, 0.36], solid: true },
  { id: 'jerrycan', at: [-2.05, 2.7], size: [0.3, 0.42, 0.18], solid: true },
  { id: 'mat', at: [0, 0.1], size: [1.6, 0.01, 1.1], solid: false },
];

/** Where things are used, in the room frame. */
export const ROOM_STATIONS = {
  lightSwitch: { x: 0.85, z: 2.7, plate: { x: 0.85, y: 1.3, z: SLUM_ROOM.hz - SLUM_ROOM.wall - 0.01 } },
  trunk: { x: 0.75, z: -2.05 },
  doorway: { x: 0, z: SLUM_ROOM.hz },
};

/** Sitting on the plastic chair (facing the table) and lying on the mattress (head by the side wall). */
export const ROOM_REST = {
  chair: { seat: { x: 2.25, y: 0.44, z: 1.42 }, yaw: Math.PI, stand: { x: 1.45, z: 1.42 } },
  mattress: { seat: { x: -1.0, y: 0.34, z: -2.45 }, yaw: Math.PI / 2, stand: { x: -0.4, z: -2.0 } },
};

/** The room's floor height in the world, set by SlumRoom.tsx while it is drawn (null: not drawn now). */
export const slumRoomFloor: { y: number | null } = { y: null };

/** The rooms next to the player's, nearest first, that new neighbours move into: hut, door point and room number. */
export const NEIGHBOUR_ROOMS = zincs
  .filter(({ i }) => i !== SLUM_ROOM_INDEX)
  .map(({ p, i }) => ({ index: i, door: doorOf(p), d: Math.hypot(p.x - SLUM_ROOM.x, p.z - SLUM_ROOM.z), faceNorth: p.turn === 2 }))
  .sort((a, b) => a.d - b.d)
  .slice(0, 8)
  .map((r, k) => ({ ...r, number: k < 6 ? k + 1 : k + 2 }));
/** The player's room number (painted by its door). */
export const SLUM_ROOM_NUMBER = 7;
