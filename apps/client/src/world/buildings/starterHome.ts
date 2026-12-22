import { SECTION } from '../streetlife/layout.ts';
import type { EnterableBuildingDef, Fixture } from './enterable';

/**
 * The player's free starter home: a modest single-storey bungalow in a walled plot
 * behind the compound fence, a few steps from the spawn point. It replaces the
 * decorative villa that stood at s ≈ 12. A gate opens one fence bay (between the
 * existing pillars at s 8.0 and 11.2, so the 3.2 m pillar grid is unchanged).
 *
 * Interior plan (local x from the front wall inward, z along the street; left side,
 * so s = 11 + z and u = -18 - x):
 *   front door   front wall, z -2.0 … -0.8 (lines up with the gate)
 *   living area  front half, z -5.3 … 1.0: sofa, coffee table, TV
 *   kitchen      front half, z 1.0 … 5.3: counter, cooker, fridge, small table
 *   bedroom      back half, z -5.3 … 1.4: bed, bedside table, storage cupboard
 *   bathroom     back half, z 1.55 … 5.3: shower, basin, WC
 *   partitions   x 0.4 … 0.55 (1.2 m doorways at z -1.8 … -0.6 and 2.4 … 3.6), and a
 *                bedroom/bathroom wall at z 1.4 … 1.55
 */

/** Plot (street frame): walled on both sides and at the back; the fence is the front. */
export const HOME_PLOT = { s0: 4.0, s1: 18.0, uBack: -23.0 };
/** Gate: one fence bay left open between pillars on the existing grid. */
export const HOME_GATE = { s0: 8.0, s1: 11.2 };
export const HOME_ADDRESS = 'No. 12, Estate Close';

const PARTITION_H = 2.9;
const partition = (id: string, x0: number, x1: number, z0: number, z1: number): Fixture => ({
  id,
  rect: { x0, x1, z0, z1 },
  height: PARTITION_H,
  solid: true,
});

export const STARTER_HOME: EnterableBuildingDef = {
  id: 'starter_home',
  name: 'Your starter home',
  anchor: { s: 11, u: SECTION.fenceU - 2.4 - 4.4 },
  width: 8.8,
  depth: 11,
  height: 3.4,
  wall: 0.2,
  ceiling: 2.9,
  openings: [
    { kind: 'door', z0: -2.0, z1: -0.8, y0: 0, y1: 2.2 },
    { kind: 'window', z0: -4.8, z1: -3.0, y0: 0.9, y1: 2.1 },
    { kind: 'window', z0: 2.5, z1: 4.3, y0: 1.1, y1: 2.1 },
  ],
  fixtures: [
    // Internal walls (rendered from the same rectangles)
    partition('partition living-bedroom', 0.4, 0.55, -5.3, -1.8),
    partition('partition hall', 0.4, 0.55, -0.6, 2.4),
    partition('partition kitchen-bath', 0.4, 0.55, 3.6, 5.3),
    partition('partition bedroom-bath', 0.55, 4.2, 1.4, 1.55),
    // Living area
    { id: 'sofa', rect: { x0: -3.4, x1: -1.4, z0: -5.3, z1: -4.45 }, height: 0.85, solid: true },
    { id: 'coffee table', rect: { x0: -2.8, x1: -2.0, z0: -3.9, z1: -3.3 }, height: 0.45, solid: true },
    { id: 'tv stand', rect: { x0: -0.1, x1: 0.4, z0: -4.6, z1: -2.8 }, height: 0.55, solid: true },
    // Kitchen
    { id: 'kitchen counter', rect: { x0: -3.0, x1: 0.4, z0: 4.7, z1: 5.3 }, height: 0.95, solid: true },
    { id: 'fridge', rect: { x0: -4.2, x1: -3.5, z0: 4.6, z1: 5.3 }, height: 1.8, solid: true },
    { id: 'dining table', rect: { x0: -2.6, x1: -1.0, z0: 2.0, z1: 3.4 }, height: 0.8, solid: true },
    // Bedroom
    { id: 'bed', rect: { x0: 2.2, x1: 4.2, z0: -5.0, z1: -3.4 }, height: 0.55, solid: true },
    { id: 'bedside table', rect: { x0: 3.7, x1: 4.2, z0: -3.3, z1: -2.8 }, height: 0.55, solid: true },
    { id: 'storage cupboard', rect: { x0: 3.6, x1: 4.2, z0: -1.0, z1: 1.2 }, height: 2.0, solid: true },
    // Bathroom
    { id: 'shower screen', rect: { x0: 3.25, x1: 3.3, z0: 1.55, z1: 2.5 }, height: 2.0, solid: true },
    { id: 'basin', rect: { x0: 1.6, x1: 2.2, z0: 4.85, z1: 5.3 }, height: 0.85, solid: true },
    { id: 'wc', rect: { x0: 3.6, x1: 4.2, z0: 4.6, z1: 5.3 }, height: 0.45, solid: true },
    // Front door leaf standing open against the hinge side (keeps the camera out of the gap).
    { id: 'door leaf', rect: { x0: -4.2, x1: -3.05, z0: -2.07, z1: -2.02 }, height: 2.15, solid: true },
  ],
  interiorLoadRadius: 24,
};

/** Where the player stands to use things (local x, z). */
export const HOME_STATIONS = {
  /** Light switch on the front wall beside the door. */
  lightSwitch: { x: -3.7, z: -0.3, radius: 1.0, plate: { x: -4.2, y: 1.25, z: -0.55 } },
  /** Bedroom storage cupboard. */
  storage: { x: 2.8, z: 0.1, radius: 1.1 },
  /** Bedroom bed (Rest / Sleep / Companion Intimacy). */
  bed: { x: 2.0, z: -4.2, radius: 1.4 },
};

/**
 * Home activities not built yet. Sitting on the sofa or at the table and lying on the bed work since 21 Dec 2026, as
 * poses made in code (gameplay/homeRest.ts); sleeping (time passing, rest restored) does not.
 */
export const PENDING_ACTIVITIES = [
  { id: 'sleep', label: 'Sleep', reason: 'you can lie on the bed, but sleeping does not pass time or restore rest yet.' },
];

/** Maximum items the cupboard holds (all items together). */
export const HOME_STORAGE_CAPACITY = 60;
