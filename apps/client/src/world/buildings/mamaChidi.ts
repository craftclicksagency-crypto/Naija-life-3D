import { SECTION } from '../streetlife/layout.ts';
import type { EnterableBuildingDef } from './enterable';

/** Shop frontage on the fence line (street frame). Fence pillars stay on their 3.2 m grid. */
export const SHOP = { s: -25.6, s0: -29.7, s1: -21.5, frontU: SECTION.fenceU, fenceGapStart: -30.4, fenceGapEnd: -20.8 };

/**
 * Mama Chidi Boutique & Provisions — the first enterable building.
 * Shell dimensions match the established exterior (6.5 × 4.4 × 8.2 m, front on the
 * fence line, door at the right of the frontage, display window at the left).
 *
 * Interior plan (local x from the door wall inward, z along the street):
 *   doorway        front wall, z 1.0 … 2.6 (1.6 m wide, 2.4 m high)
 *   display window front wall, z -3.4 … -0.2
 *   counter        x 0.0 … 0.7, z -3.7 … -1.2  (served from x < 0)
 *   snack gondola  x 0.5 … 1.1, z 0.3 … 2.4   (free-standing, browse from the door side)
 *   hot food shelf back wall, z -0.8 … 2.4
 *   drinks fridge  side wall (z = +4.1 side), x -1.9 … 0.5
 *   produce table  under the window, decorative crates
 */
export const MAMA_CHIDI: EnterableBuildingDef = {
  id: 'mama_chidi',
  name: "Mama Chidi's shop",
  anchor: { s: SHOP.s, u: SHOP.frontU - 3.25 },
  width: 6.5,
  depth: 8.2,
  height: 4.4,
  wall: 0.2,
  ceiling: 3.9,
  openings: [
    { kind: 'door', z0: 1.0, z1: 2.6, y0: 0, y1: 2.4 },
    { kind: 'window', z0: -3.4, z1: -0.2, y0: 0.55, y1: 2.7 },
  ],
  fixtures: [
    { id: 'counter', rect: { x0: 0.0, x1: 0.7, z0: -3.7, z1: -1.2 }, height: 1.05, solid: true },
    { id: 'snack gondola', rect: { x0: 0.5, x1: 1.1, z0: 0.3, z1: 2.4 }, height: 1.6, solid: true },
    { id: 'hot food shelf', rect: { x0: 2.6, x1: 3.05, z0: -0.8, z1: 2.4 }, height: 2.1, solid: true },
    { id: 'drinks fridge', rect: { x0: -1.9, x1: 0.5, z0: 3.35, z1: 3.9 }, height: 2.0, solid: true },
    { id: 'back shelves', rect: { x0: 1.4, x1: 3.05, z0: -3.9, z1: -3.45 }, height: 2.2, solid: true },
    { id: 'produce table', rect: { x0: -2.75, x1: -1.85, z0: -3.1, z1: -0.6 }, height: 0.8, solid: true },
    // Open door leaf against the hinge side of the doorway (blocks the camera; doorway stays 1.5 m clear).
    { id: 'door leaf', rect: { x0: -3.05, x1: -1.55, z0: 2.515, z1: 2.565 }, height: 2.35, solid: true },
  ],
  interiorLoadRadius: 24,
};

/** Where customers stand to use each fixture (local x, z) and what it sells. */
export const SHOP_STATIONS = {
  counter: { x: -0.65, z: -2.45, radius: 1.3 },
  shelves: [
    { id: 'snacks', name: 'Snacks', x: -0.15, z: 1.35, radius: 1.15, items: ['puff_puff', 'meat_pie'] },
    { id: 'hot_food', name: 'Hot food', x: 1.95, z: 0.8, radius: 1.25, items: ['suya_wrap', 'jollof_pack'] },
    { id: 'drinks', name: 'Drinks fridge', x: -0.7, z: 2.75, radius: 1.0, items: ['water', 'zobo', 'chapman'] },
  ],
} as const;
