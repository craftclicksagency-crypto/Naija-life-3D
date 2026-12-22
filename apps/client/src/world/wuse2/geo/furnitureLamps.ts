import type { Lamp } from '../../../engine/sky/nightLights';
import { FURNITURE } from './streetFurniture';

/** Where the light leaves each solar streetlight: its LED head at the arm's end (solarLightGeometry in furnitureMeshes.ts). */
export const furnitureLamps = (lights: { x: number; y: number; z: number; yaw: number }[]): Lamp[] => lights.map((l) => ({
  x: l.x + Math.sin(l.yaw) * (FURNITURE.light.armLength + 0.31), y: l.y + FURNITURE.light.height - 0.36, z: l.z + Math.cos(l.yaw) * (FURNITURE.light.armLength + 0.31),
}));
