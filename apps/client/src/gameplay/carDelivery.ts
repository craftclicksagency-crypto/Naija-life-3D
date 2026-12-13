import { physicsWorld } from '../engine/physics/collision';
import { activeLocationId } from '../world/activeLocation';
import { abujaNet, fromAbuja, isConnectedArea, playerAbuja } from '../world/link/networkStore';
import { abujaYawToEstate } from '../world/link/abujaLink';
import { estateCarriageway } from '../world/link/estateDriving';
import { kerbSpots } from '../world/link/kerbside';
import { dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { footprintOnSurface } from '../world/vehicles/vehicleFootprint';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { isDrivable } from './vehicleDriving';
import type { OwnedVehicle } from './vehicleOwnershipCore';

/**
 * A clear kerbside spot near the player in the loaded area (world coordinates), for a car of `typeId`:
 * on the driving side of a nearby road, the whole footprint on the road surface, clear of colliders and
 * of other cars. Used for deliveries (dealership) and where a taxi stops. Null if none within range.
 * `accept` may also return null: no spot, and stop searching (a time budget ran out).
 */
export function kerbsideSpot(typeId: string, opts: { near?: [number, number]; minDist?: number; maxDist?: number; ignore?: string[]; accept?: (spot: NonNullable<OwnedVehicle['parked']>) => boolean | null; anyRoad?: boolean; through?: boolean; throughMaxDist?: number; ended?: { v: boolean } } = {}): NonNullable<OwnedVehicle['parked']> | null {
  const ended = opts.ended ?? { v: false };
  // through roads first: a car stopped in a narrow service lane (a car park aisle) blocks it for everyone
  // (a through road may be further off than a lane would be: throughMaxDist)
  if (!opts.anyRoad) { const s = kerbsideSpot(typeId, { ...opts, ended, anyRoad: true, through: true, maxDist: opts.throughMaxDist ?? opts.maxDist }); if (s || ended.v) return s; }
  const here = activeLocationId();
  const net = abujaNet.get();
  const spec = fleetSpecOf(typeId);
  const at = opts.near ?? playerAbuja();
  if (!net || !spec || !at || !isConnectedArea(here)) return null;
  const { length, width } = spec.collision;
  const onSurface = here === 'abuja-estate' ? estateCarriageway : isDrivable;
  const others = dynamicPlacementList().filter((p) => p.world && p.location === here && !(opts.ignore ?? []).includes(p.key));
  const edges = opts.through ? net.graph.edges.filter((e) => e.highway !== 'service' && e.widthM >= 5) : net.graph.edges;
  for (const s of kerbSpots(edges, at[0], at[1], { maxDist: opts.maxDist ?? 60, kerbGap: Math.max(1.35, width / 2 + .22) })) {
    if (s.d < (opts.minDist ?? 4)) continue;
    const [x, z] = fromAbuja(here, s.x, s.z);
    const yaw = here === 'abuja-estate' ? abujaYawToEstate(s.yaw) : s.yaw;
    if (!footprintOnSurface(x, z, yaw, length, width, onSurface)) continue;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const pts = [-0.42, 0, 0.42].map((k) => [x + fx * length * k, z + fz * length * k] as [number, number]);
    // the car can drive away: clear road for a few metres beyond its nose, not only under it
    const ahead = [length * 0.5 + 1, length * 0.5 + 2.5, length * 0.5 + 4].map((d) => [x + fx * d, z + fz * d] as [number, number]);
    if (![...pts, ...ahead].every(([px, pz]) => onSurface(px, pz))) continue;
    const y = physicsWorld.getGroundHeight(x, z);
    if (!Number.isFinite(y)) continue;
    if (!physicsWorld.withoutDynamic(opts.ignore?.[0] ? `fleet_${opts.ignore[0]}` : null, () => pts.every(([px, pz]) => physicsWorld.isSpaceFree(px, y, pz, width / 2 + 0.1, 1.4)))) continue;
    if (others.some((o) => Math.hypot(o.world!.x - x, o.world!.z - z) < length + 1)) continue;
    const spot = { districtId: here, x, z, yaw };
    if (opts.accept) { const a = opts.accept(spot); if (a === null) { ended.v = true; return null; } if (!a) continue; }
    return spot;
  }
  return null;
}
