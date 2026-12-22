import cityFleet from './cityFleet.json';
import manifest from './fleetManifest.json';
import uploadedFleet from './uploadedFleet.json';
import { vehicleModels, type VehicleModelSpec } from './vehicleAdapter';
import { fleetSpec, type FleetManifestEntry } from './fleetSpecs';
import { vehicleRigOf } from './vehicleRigs';
import { SEAT_FITS } from './seatFits';
import { isWithheld } from './withheldVehicles';
import type { SeatGeometry } from '../../character/SeatedFigure';

/**
 * The approved vehicle collection (tools/asset-pipeline/fleet-config.mjs → build-fleet.mjs): six cars,
 * each registered through the vehicle adapter only if its spec passes validation (licence, measured
 * wheels, driving setup). The withdrawn models (vehicleRegistry.ts) are never registered; the Buick
 * Riviera, Toyota Corolla and Toyota Hiace files were dropped and are not built.
 * Then the city fleet (cityFleet.json) and the owner's uploaded cars of 16 Dec 2026 (uploadedFleet.json, built by
 * build-fleet.mjs --uploaded): for sale at the dealership, licences not yet recorded (release-blocked).
 * Vehicles whose files are not in this repository (withheldVehicles.ts) are left out here, and so everywhere.
 */
export const FLEET_MANIFEST = Object.fromEntries(
  Object.entries({ ...manifest, ...cityFleet, ...uploadedFleet }).filter(([id]) => !isWithheld(id)),
) as unknown as Record<string, FleetManifestEntry>;

/** Registration results (the readiness report and tests read them). */
export const fleetRegistration: Record<string, { ok: boolean; errors: string[] }> = {};
for (const m of Object.values(FLEET_MANIFEST)) {
  const spec = fleetSpec(m);
  if (!spec) { fleetRegistration[m.id] = { ok: false, errors: ['no game configuration'] }; continue; }
  const r = vehicleModels.register(spec);
  fleetRegistration[m.id] = r.ok ? { ok: true, errors: [] } : { ok: false, errors: r.errors };
}

/** Registered fleet cars, in dealership order. */
export const fleetCars = (): VehicleModelSpec[] => Object.keys(FLEET_MANIFEST).map((id) => vehicleModels.get(id)).filter((s): s is VehicleModelSpec => !!s);
export const fleetSpecOf = (typeId: string) => vehicleModels.get(typeId);
export const isFleetType = (typeId: string) => !!vehicleModels.get(typeId);
export const fleetManifestOf = (typeId: string) => FLEET_MANIFEST[typeId] ?? null;

/** Seat by id in a fleet car (local position), or the driver's seat. */
export function fleetSeat(spec: VehicleModelSpec, seat: string) {
  return spec.seats.find((s) => s.id === seat) ?? spec.seats[0];
}

if (import.meta.env?.DEV) (window as unknown as { __fleet: unknown }).__fleet = { spec: fleetSpecOf, cars: fleetCars };

const seatCache = new Map<string, SeatGeometry | null>();
/**
 * Where a seated figure goes in a car (character/SeatedFigure.tsx): the seat, the roof (the car's height), the
 * footwell floor (just under the wheel hubs) and, for the driver, the measured steering wheel. Cached: stable.
 */
export function seatGeometry(type: string, seat: string): SeatGeometry | null {
  const k = `${type}:${seat}`;
  if (seatCache.has(k)) return seatCache.get(k)!;
  const f = fleetSpecOf(type), m = fleetManifestOf(type), rig = vehicleRigOf(type);
  const s = f?.seats.find((x) => x.id === seat);
  const occ = rig?.occupants, moto = f?.vehicleClass === 'motorcycle';
  const g: SeatGeometry | null = f && s ? {
    seat: s.local,
    // a rig's measured roof skin and footwell floor (VR02), else the overall height and the wheel hubs
    roof: occ?.roof ?? (moto ? 2.2 : f.size.height),
    motorcycle: moto,
    fit: SEAT_FITS[type]?.[seat],
    floor: occ?.seats.find((x) => x.id === seat)?.floor ?? occ?.floor ?? Math.min(...f.wheels.map((w) => w.hub[1])) - 0.02,
    // the measured steering wheel, or a rigged car's steering pose target (vehicleRigs.ts); a rider holds the grips
    wheel: seat !== 'driver' || moto ? null
      : m?.steering ? { centre: m.steering.centre, axis: m.steering.axis, radius: m.steering.radius }
      : rig ? { centre: rig.steering.centre, axis: rig.steering.axis, radius: rig.steering.radius } : null,
    ...(moto && seat === 'driver' && occ?.rider ? { grips: occ.rider.grips, pegs: occ.rider.pegs } : {}),
  } : null;
  seatCache.set(k, g);
  return g;
}
