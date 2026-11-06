import * as THREE from 'three';
import { physicsWorld } from '../engine/physics/collision';
import { activeLocationId } from '../world/activeLocation';
import { abujaNet, fromAbuja, isConnectedArea, toAbuja } from '../world/link/networkStore';
import { estateYawToAbuja, abujaYawToEstate } from '../world/link/abujaLink';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { refreshFleetColliders } from '../world/vehicles/FleetVehicles';
import { outline } from './turnManeuver';
import { carSpecOf, isDrivable, vehicleDriving } from './vehicleDriving';
import { vehicleOccupancy } from './vehicleOccupancy';

/**
 * Getting a stuck car back onto the road, only when the player asks (the HUD offers it after the car has
 * been stuck for a while): the nearest spot in a lane within 15 m where the whole car fits on the road,
 * clear of everything, facing along the road (the way closest to the car's heading), with nothing solid
 * between the car and that spot. It is never used for a car somebody else is driving, never moves a car
 * through a wall, and says so when there is no such spot.
 */
const RANGE = 15;
const _o = new THREE.Vector3(), _d = new THREE.Vector3();

export function recoverCar(): { ok: boolean; message: string } {
  const occ = vehicleOccupancy.get().occupied;
  const p = occ && placementById(occ.instanceId);
  const area = activeLocationId();
  const net = abujaNet.get();
  if (!occ?.driver || !p?.world) return { ok: false, message: "Get in the driver's seat first." };
  if (!net || !isConnectedArea(area)) return { ok: false, message: 'No road map here.' };
  const spec = carSpecOf(p.type);
  const y = p.world.y;
  const [X, Z] = toAbuja(area, p.world.x, p.world.z);
  const yawA = area === 'abuja-estate' ? estateYawToAbuja(p.world.yaw) : p.world.yaw;
  const fits = (x: number, z: number, yaw: number) => outline(spec, x, z, yaw, 0.3).every(([qx, qz]) => isDrivable(qx, qz) && physicsWorld.withoutDynamic(`fleet_${p.key}`, () => physicsWorld.isSpaceFree(qx, y, qz, 0.2, 1.4)));
  let best: { x: number; z: number; yaw: number; d: number } | null = null;
  for (const e of net.graph.edges) {
    const off = e.oneway ? 0 : e.widthM / 4;
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.1) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (let t = 0; t <= L; t += 1) {
        const cx = a[0] + dx * t, cz = a[1] + dz * t;
        if (Math.hypot(cx - X, cz - Z) > RANGE + off + 1) continue;
        // either direction of travel: its own right-hand lane
        for (const sgn of [1, -1]) {
          if (e.oneway && sgn < 0) continue;
          const yaw = Math.atan2(dx * sgn, dz * sgn);
          const lx = cx - dz * sgn * off, lz = cz + dx * sgn * off;
          const d = Math.hypot(lx - X, lz - Z) + 3 * Math.abs(Math.atan2(Math.sin(yaw - yawA), Math.cos(yaw - yawA)));
          if (Math.hypot(lx - X, lz - Z) > RANGE || (best && d >= best.d)) continue;
          const [wx, wz] = fromAbuja(area, lx, lz);
          const wyaw = area === 'abuja-estate' ? abujaYawToEstate(yaw) : yaw;
          if (!fits(wx, wz, wyaw)) continue;
          // nothing solid between the car and the spot
          _o.set(p.world.x, y + 0.8, p.world.z); _d.set(wx - p.world.x, 0, wz - p.world.z);
          const len = _d.length();
          if (len > 0.01 && physicsWorld.raycast(_o, _d.normalize(), len) < len) continue;
          best = { x: wx, z: wz, yaw: wyaw, d };
        }
      }
    }
  }
  if (!best) return { ok: false, message: 'No clear spot on the road nearby. Try reversing or steering out.' };
  vehicleDriving.place(occ.instanceId, best.x, best.z, best.yaw);
  refreshFleetColliders();
  return { ok: true, message: 'Car moved back onto the road.' };
}
