import { engineKindOf } from '../../engine/audio/engineSoundCore';
import type { SoundingCar } from '../../engine/audio/engineSound';
import { carMotion, carSpecOf } from '../../gameplay/vehicleDriving';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { fleetSpecOf } from './fleet';
import type { VehiclePlacement } from './vehiclePlacements';

/**
 * Every car drawn in the world (FleetCar.tsx adds itself), and those whose engine runs: the one the player sits in, the
 * taxi, traffic, the bus and convoys. A parked car has no motion, so it is silent.
 */
const drawn = new Set<VehiclePlacement>();
export function addEngineCar(p: VehiclePlacement) { drawn.add(p); return () => { drawn.delete(p); }; }

export function runningEngines(): SoundingCar[] {
  const own = vehicleOccupancy.get().occupied?.instanceId, out = new Map<string, SoundingCar>();
  for (const p of drawn) {
    const m = carMotion(p.key);
    if (!p.world || (!m && p.key !== own)) continue;
    const f = fleetSpecOf(p.type);
    out.set(p.key, { key: p.key, kind: engineKindOf(p.type, f?.vehicleClass), x: p.world.x, y: p.world.y + 0.6, z: p.world.z, speed: m?.speed ?? 0, top: carSpecOf(p.type).maxSpeed, own: p.key === own });
  }
  return [...out.values()];
}
