import type { ShopItem } from '@naija-life/shared';
import { SECTION } from '../streetlife/layout';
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
 *   counter        x 2.5 … 3.2, z -4.8 … -0.8, with a return closing the staff area
 *   kitchen hatch  back wall behind the counter, menu board above it
 *   tables 1-3     two-seat tables along the window side (z 1.75 … 3.45)
 *   aisle          z -0.8 … 1.75 runs the full depth: door → counter → tables
 */

/** Ground-floor slot cut out of the commercial block for the restaurant (street s). */
export const RESTAURANT_SLOT = { s0: 19, s1: 29 };
const FRONT_U = SECTION.commercialFrontU + 1.4; // recessed shopfront line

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
    { id: 'counter', rect: { x0: 2.5, x1: 3.2, z0: -4.8, z1: -0.8 }, height: 1.05, solid: true },
    { id: 'counter return', rect: { x0: 3.2, x1: 4.5, z0: -1.0, z1: -0.8 }, height: 1.05, solid: true },
    { id: 'kitchen hatch', rect: { x0: 4.15, x1: 4.5, z0: -4.8, z1: -1.0 }, height: 2.2, solid: true },
    { id: 'drinks cooler', rect: { x0: 0.6, x1: 1.6, z0: -4.8, z1: -4.3 }, height: 1.9, solid: true },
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
  /** Order, pay and collect takeaway here. */
  counter: { x: 1.85, z: -2.8, radius: 1.3 },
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
