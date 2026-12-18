import { vehicleRigOf } from '../world/vehicles/vehicleRigs.ts';

/**
 * Isolated development pilot for a rigged vehicle (VR01, 17 Dec 2026; pure, tests/geo/vehicle-rig.test.ts).
 *
 * `?vehiclePilot=city_car` in a development build (`npm run dev`) parks one working City Hatch at the kerb beside the
 * Abuja Estate spawn, as a street car (world/vehicles/FleetVehicles.tsx): it is driven through the existing engine
 * (vehicleOccupancy, vehicleDriving, carPhysics) like the other street cars. It is not owned, not bought, not saved and
 * not charged for: no player record or wallet changes. In any other build, or for a type without a rig, it returns
 * null, so the pilot never exists in a production or release build and never clears a model for release.
 */
export const PILOT_KEY_PREFIX = 'pilot-';

/** The vehicle type to pilot, or null. `dev` is `import.meta.env.DEV` (false in every production build). */
export function pilotRequest(search: string, dev: boolean): string | null {
  if (!dev) return null;
  const id = new URLSearchParams(search).get('vehiclePilot');
  return id && vehicleRigOf(id) ? id : null;
}

/** Where the pilot car stands: Estate street frame (s, u) and world heading, beside the spawn's left pavement. */
export const PILOT_SPOT = { s: 14, u: -3.4, yaw: Math.PI };
