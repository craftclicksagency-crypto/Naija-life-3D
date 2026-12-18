import type { ShopItem } from '@naija-life/shared';
import { SECTION } from '../streetlife/layout.ts';
import type { EnterableBuildingDef } from './enterable';

/**
 * Iya Bisi's Kitchen — a modest Nigerian restaurant on the ground floor of the
 * cream commercial block across the road from the spawn point (s 19 … 29). The
 * parking aisle at s = 24 leads straight to it.
 *
 * Interior plan (local x from the front wall inward, z along the street; on this
 * side of the road s = 24 - z):
 *   doorway        front wall, z -3.2 … -1.6 (1.6 m wide, 2.4 m high)
 *   dining window  front wall, z 0.4 … 4.2
 *   kitchen        the owner's kitchen model (KITCHEN), against the back wall facing the door: x 0.58 … 4.5,
 *                  z -4.78 … -0.22. Its island is the order counter; the server works the cook's aisle behind it.
 *   bar stools     in front of the island, x 0.05 … 0.58
 *   drinks cooler  side wall by the door; menu board on the side wall facing the order point
 *   tables 1-3     two-seat tables along the window side (z 1.75 … 3.45)
 *   aisle          z -0.2 … 1.75 runs the full depth: door → order point → tables
 */

/** Ground-floor slot cut out of the commercial block for the restaurant (street s). */
export const RESTAURANT_SLOT = { s0: 19, s1: 29 };
const FRONT_U = SECTION.commercialFrontU + 1.4; // recessed shopfront line

/**
 * The owner's kitchen upload (assets/models/interiors/Restaurant.glb, Meshy AI Pro, 18 Dec 2026), built by
 * tools/asset-pipeline/build-estate.mjs into models/interiors/{hq/,}restaurant-kitchen.glb (front = +Z, x and z
 * centred, base at y = 0; extent 1.9032 × 1.3649 × 1.8667 model units). One uniform scale, never stretched:
 * k = 2.4 puts the island top at 1.0 m and the stool seats at 0.70 m (measured on the mesh: 0.42 and 0.29 units),
 * so the kitchen is 4.57 m wide, 4.48 m deep and 3.28 m tall, under the 3.6 m ceiling.
 * Turned so its open front faces the door (yaw -π/2: model +Z → local -x, model +x → local +z):
 * local x = x - k·modelZ, local z = z + k·modelX. Its back stands on the back wall (x 4.5), its side on the side wall (z -4.8).
 */
export const KITCHEN = { model: 'restaurant-kitchen', k: 2.4, x: 2.26, z: -2.5, yaw: -Math.PI / 2, height: 3.28 };

export const RESTAURANT: EnterableBuildingDef = {
  id: 'iya_bisi_kitchen',
  name: "Iya Bisi's Kitchen",
  side: 'right',
  anchor: { s: 24, u: FRONT_U + 4.7 },
  width: 9.4,
  depth: 10,
  height: 4.4,
  wall: 0.2,
  ceiling: 3.6,
  openings: [
    { kind: 'door', z0: -3.2, z1: -1.6, y0: 0, y1: 2.4 },
    { kind: 'window', z0: 0.4, z1: 4.2, y0: 0.9, y1: 2.7 },
  ],
  fixtures: [
    // The kitchen model: back cabinets, cook's aisle and island (model z -0.93 … 0.70), closed to customers.
    { id: 'kitchen', rect: { x0: 0.58, x1: 4.5, z0: -4.8, z1: -0.2 }, height: KITCHEN.height, solid: true },
    // Its four bar stools (model z 0.72 … 0.92, x -0.75 … 0.55).
    { id: 'bar stools', rect: { x0: 0.05, x1: 0.58, z0: -4.35, z1: -1.15 }, height: 1.0, solid: true },
    { id: 'drinks cooler', rect: { x0: -3.5, x1: -2.5, z0: -4.8, z1: -4.3 }, height: 1.9, solid: true },
    { id: 'table 1', rect: { x0: -3.25, x1: -2.35, z0: 1.75, z1: 3.45 }, height: 0.95, solid: true },
    { id: 'table 2', rect: { x0: -0.85, x1: 0.05, z0: 1.75, z1: 3.45 }, height: 0.95, solid: true },
    { id: 'table 3', rect: { x0: 1.55, x1: 2.45, z0: 1.75, z1: 3.45 }, height: 0.95, solid: true },
    { id: 'plant', rect: { x0: -4.5, x1: -4.0, z0: -4.8, z1: -4.3 }, height: 1.4, solid: true },
    // Door leaf open against the side of the doorway (keeps the camera out of the gap).
    { id: 'door leaf', rect: { x0: -4.5, x1: -2.95, z0: -3.27, z1: -3.22 }, height: 2.35, solid: true },
  ],
  interiorLoadRadius: 24,
};

export interface DiningTable {
  id: string;
  name: string;
  /** Table centre (local). */
  x: number;
  z: number;
  /** Where the player stands to eat (aisle side of the table). */
  standX: number;
  standZ: number;
  radius: number;
}

export const RESTAURANT_STATIONS = {
  /** Order, pay and collect takeaway here: in front of the bar stools, at the middle of the kitchen island. */
  counter: { x: -0.45, z: -2.8, radius: 1.3 },
  tables: [
    { id: 't1', name: 'Table 1', x: -2.8, z: 2.6, standX: -2.8, standZ: 1.2, radius: 1.0 },
    { id: 't2', name: 'Table 2', x: -0.4, z: 2.6, standX: -0.4, standZ: 1.2, radius: 1.0 },
    { id: 't3', name: 'Table 3', x: 2.0, z: 2.6, standX: 2.0, standZ: 1.2, radius: 1.0 },
  ] as DiningTable[],
};

/** Menu (fictional naira). Ids are distinct from Mama Chidi's stock. */
export const RESTAURANT_MENU: ShopItem[] = [
  { id: 'r_jollof_chicken', name: 'Jollof rice & chicken', category: 'food', price: 3500, emoji: '🍛', description: 'Smoky jollof, fried chicken and plantain.' },
  { id: 'r_pounded_yam_egusi', name: 'Pounded yam & egusi', category: 'food', price: 4000, emoji: '🥣', description: 'Egusi soup with assorted meat and pounded yam.' },
  { id: 'r_fried_rice_turkey', name: 'Fried rice & turkey', category: 'food', price: 4500, emoji: '🍚', description: 'Vegetable fried rice with a grilled turkey wing.' },
  { id: 'r_goat_pepper_soup', name: 'Goat meat pepper soup', category: 'food', price: 3000, emoji: '🍲', description: 'Hot, peppery broth with goat meat.' },
  { id: 'r_moi_moi', name: 'Moi moi', category: 'food', price: 800, emoji: '🫔', description: 'Steamed bean pudding with egg.' },
  { id: 'r_dodo', name: 'Fried plantain (dodo)', category: 'food', price: 700, emoji: '🍌', description: 'Sweet ripe plantain, fried.' },
  { id: 'r_zobo', name: 'Zobo (large)', category: 'drink', price: 500, emoji: '🧃', description: 'Chilled hibiscus drink.' },
  { id: 'r_water', name: 'Bottled water', category: 'drink', price: 300, emoji: '💧', description: '75 cl chilled table water.' },
];
