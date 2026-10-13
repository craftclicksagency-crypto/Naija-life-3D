import * as THREE from 'three';
import { seededRandom, streetPoint, streetYaw } from '../streetlife/layout';
import { groundAt } from '../streetlife/physics';
import type { Box } from '../streetlife/architecture';
import { VEHICLE_TYPES, type VehicleTypeId } from './vehicleRegistry';

/**
 * Where every vehicle in the street stands (street frame), built from the supplied
 * models' real dimensions. Shared by rendering (VehicleFleet), collision and the
 * minimap, so all three stay aligned.
 *
 * Yaw is relative to the street direction at s, in the street-frame convention used by
 * streetMatrix: 0 = nose toward -s, π = nose toward +s, +π/2 = nose toward +u (the
 * arcade), -π/2 = nose toward -u (the road).
 */
export interface VehiclePlacement {
  /** Stable instance id (deterministic placement order), e.g. "p11" = 12th parked car. */
  key: string;
  type: VehicleTypeId;
  s: number;
  u: number;
  yaw: number;
  kind: 'parked' | 'road';
}

/** Parking row on the apron in front of the commercial arcade. */
export const PARKING = { s0: -22, s1: 62, centreU: 11.4, gap: 0.7 };
/** Walkways through the parking row (kept clear so the arcade and shop doors are reachable). */
export const PARKING_AISLES = [24, 47];
const AISLE_HALF_WIDTH = 1.6;

/** Road traffic positions and headings (unchanged from the original street). */
const ROAD: { s: number; u: number; headingPlusS: boolean }[] = [
  { s: 14.5, u: -0.3, headingPlusS: true },
  { s: 44, u: -3.0, headingPlusS: false },
  { s: 62, u: 0.5, headingPlusS: true },
  { s: 74, u: -3.1, headingPlusS: false },
  { s: 92, u: 0.4, headingPlusS: true },
  { s: 108, u: 0.6, headingPlusS: true },
  { s: 128, u: -3.0, headingPlusS: false },
  { s: 150, u: 0.4, headingPlusS: true },
];

function buildPlacements(): VehiclePlacement[] {
  const ids = Object.keys(VEHICLE_TYPES) as VehicleTypeId[];
  const r = seededRandom(812);
  // Deterministic shuffled bag: each type appears before any repeats.
  let bag: VehicleTypeId[] = [];
  const next = () => {
    if (!bag.length) bag = [...ids].sort(() => r() - 0.5);
    return bag.pop()!;
  };
  const out: VehiclePlacement[] = [];

  // Parked cars: packed by real width with a fixed gap; some bays left empty.
  let edge = PARKING.s0; // s of the free edge of the row so far
  let n = 0;
  while (edge < PARKING.s1) {
    if (r() < 0.18) {
      edge += 2.4; // an empty bay
      continue;
    }
    const type = next();
    const w = VEHICLE_TYPES[type].size.width;
    let s = edge + w / 2;
    // Never block an aisle: jump past it.
    const aisle = PARKING_AISLES.find((a) => Math.abs(s - a) < AISLE_HALF_WIDTH + w / 2);
    if (aisle !== undefined) {
      edge = aisle + AISLE_HALF_WIDTH;
      bag.push(type);
      continue;
    }
    if (s + w / 2 > PARKING.s1) break;
    const reversed = r() < 0.25; // most park nose-in toward the arcade
    out.push({ key: `p${n++}`, type, s, u: PARKING.centreU, yaw: reversed ? -Math.PI / 2 : Math.PI / 2, kind: 'parked' });
    edge = s + w / 2 + PARKING.gap;
  }
  // Road traffic.
  ROAD.forEach((t, i) => out.push({ key: `r${i}`, type: next(), s: t.s, u: t.u, yaw: t.headingPlusS ? Math.PI : 0, kind: 'road' }));
  return out;
}

export const VEHICLE_PLACEMENTS: VehiclePlacement[] = buildPlacements();

/** Street-frame collision box from a vehicle's measured footprint. */
export function vehicleCollider(p: VehiclePlacement): Box {
  const { length, width, height } = VEHICLE_TYPES[p.type].size;
  // Cars sit square to the street: across the street when parked, along it on the road.
  const alongS = p.kind === 'road' ? length : width;
  const alongU = p.kind === 'road' ? width : length;
  return {
    s0: p.s - alongS / 2,
    s1: p.s + alongS / 2,
    u0: p.u - alongU / 2,
    u1: p.u + alongU / 2,
    h: height,
    label: p.kind === 'parked' ? 'Parked car' : 'Car',
  };
}

/** World transform of a placed vehicle (shared by rendering and interaction). */
export function vehicleTransform(p: VehiclePlacement) {
  const position = streetPoint(p.s, p.u, groundAt(p.s, p.u), new THREE.Vector3());
  const yaw = streetYaw(p.s) + p.yaw;
  const quaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const matrix = new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(1, 1, 1));
  return { position, yaw, quaternion, matrix };
}

export const placementById = (id: string) => VEHICLE_PLACEMENTS.find((p) => p.key === id);
