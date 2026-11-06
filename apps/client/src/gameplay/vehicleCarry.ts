import { vehicleOccupancy } from './vehicleOccupancy';
import { vehicleDriving, type CarCarry } from './vehicleDriving';
import { activeLocationId } from '../world/activeLocation';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { isConnectedArea, toAbuja, type AreaId } from '../world/link/networkStore';
import { estateYawToAbuja } from '../world/link/abujaLink';

type XZ = [number, number];

/**
 * Carrying a car across the Estate Link (Abuja Estate ↔ Wuse II are separate scenes joined by road). When
 * the gate hands the player over to the other area while seated, the car goes too: its pose and motion,
 * the seat, and any auto-drive progress are captured here in the shared Abuja frame, and the destination
 * area re-creates the car at the same place and puts the player back in the same seat (FleetVehicles).
 */
export interface CarriedCar {
  key: string;
  type: string;
  kind: 'owned' | 'taxi';
  seat: string;
  to: AreaId;
  /** Abuja frame. */
  X: number; Z: number; yaw: number;
  motion: CarCarry | null;
  /** Auto-drive path in the Abuja frame (converted from the area being left). */
  pathAbuja: XZ[] | null;
}
let pending: CarriedCar | null = null;

export const vehicleCarry = {
  /** Before an area change by road: if the player sits in a car of the collection, capture it. */
  capture(to: string, kind: (key: string) => 'owned' | 'taxi' | null): CarriedCar | null {
    pending = null;
    const occ = vehicleOccupancy.get().occupied;
    const from = activeLocationId();
    if (!occ || !isConnectedArea(from) || !isConnectedArea(to)) return null;
    const k = kind(occ.instanceId);
    const p = placementById(occ.instanceId);
    if (!k || !p?.world) return null;
    const [X, Z] = toAbuja(from, p.world.x, p.world.z);
    const yaw = from === 'abuja-estate' ? estateYawToAbuja(p.world.yaw) : p.world.yaw;
    const motion = vehicleDriving.snapshot(occ.instanceId);
    const pathAbuja = motion?.auto ? motion.auto.path.map(([x, z]) => toAbuja(from, x, z)) : null;
    pending = { key: occ.instanceId, type: p.type, kind: k, seat: occ.seat, to, X, Z, yaw, motion, pathAbuja };
    // its simulation (in the old area's coordinates) stops here; the destination re-creates it
    vehicleDriving.forget(occ.instanceId);
    return pending;
  },
  /** The destination area takes the car (once). */
  take(area: string): CarriedCar | null {
    if (!pending || pending.to !== area) return null;
    const c = pending;
    pending = null;
    return c;
  },
  peek: () => pending,
  clear() { pending = null; },
};
