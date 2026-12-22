import { BUS_KEY, busPose, serviceStart, stepService, stops } from '../../client/src/gameplay/busService.ts';
import { estateToAbuja, estateYawToAbuja } from '../../client/src/world/link/abujaLink.ts';
import { streetPoint, streetYaw } from '../../client/src/world/streetlife/layout.ts';
import fleet from '../../client/src/world/vehicles/cityFleet.json' with { type: 'json' };
import { isWithheld } from '../../client/src/world/vehicles/withheldVehicles.ts';

// B1 runs on the server's 20 Hz traffic clock. The epoch is the first arrival
// at Estate Close. Indexing one repeating timetable makes restarts, concurrent
// workers and out-of-order physics retries independent of process uptime.
// This is the scheduled service, not the offline client's paused/blocked bus.
const hz = 20;
function timetable() {
  const { length, width } = fleet.bus_city?.size ?? {};
  if (isWithheld('bus_city') || ![length, width].every(n => Number.isFinite(n) && n > 0))
    throw new Error('invalid_estate_bus_spec');

  const service = serviceStart();
  const samples = [];
  // Bound startup if a route change makes a scheduled stop unreachable.
  for (let tick = 0; tick < 600 * hz; tick++) {
    const wasWaiting = service.dwell > 0;
    stepService(service, 1 / hz, false);
    const arrivedAtStart = !wasWaiting && service.dwell > 0 && service.next === 0;
    if (arrivedAtStart && samples.length) return samples;
    if (!arrivedAtStart && !samples.length) continue;

    const pose = busPose(service.distance);
    const point = streetPoint(pose.s, pose.u);
    const [x, z] = estateToAbuja(point.x, point.z);
    const yaw = estateYawToAbuja(streetYaw(pose.s) + pose.yaw);
    if (![x, z, yaw, service.speed].every(Number.isFinite)) throw new Error('invalid_estate_bus_pose');
    samples.push(Object.freeze({
      id: BUS_KEY, kind: 'bus', frame: 'abuja', x, z, yaw, length, width, speed: service.speed,
      ...(service.dwell > 0 ? { stop: 'bus_stop', platform: stops[service.next].name } : {}),
    }));
  }
  throw new Error('invalid_estate_bus_loop');
}

// Keep a disabled or unavailable bus isolated from unrelated server startup.
let schedule;

export function estateBusAt(unixSeconds) {
  if (!Number.isFinite(unixSeconds) || unixSeconds < 0 || unixSeconds > Number.MAX_SAFE_INTEGER / hz)
    throw new Error('invalid_estate_bus_clock');
  schedule ??= timetable();
  return schedule[Math.floor(unixSeconds * hz) % schedule.length];
}

// Only for the estate leg: fictional estate roads can overlap Wuse II in XZ.
// A circumscribed circle around a 10.5 m bus would block the opposite lane.
// Inflate the oriented footprint by the probing taxi's radius instead.
export function estateBusSensor(unixSeconds, taxiHalfWidth) {
  if (!Number.isFinite(taxiHalfWidth) || taxiHalfWidth <= 0) throw new Error('invalid_taxi_radius');
  const bus = estateBusAt(unixSeconds);
  const sin = Math.sin(bus.yaw), cos = Math.cos(bus.yaw);
  return (x, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new Error('invalid_taxi_probe');
    const dx = x - bus.x, dz = z - bus.z;
    const end = Math.max(0, Math.abs(dx * sin + dz * cos) - bus.length / 2);
    const side = Math.max(0, Math.abs(dx * cos - dz * sin) - bus.width / 2);
    if (end * end + side * side <= taxiHalfWidth * taxiHalfWidth) return bus;
  };
}
