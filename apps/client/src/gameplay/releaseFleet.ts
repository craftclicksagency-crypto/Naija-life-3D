/**
 * Which vehicles may appear in a release build's traffic and motorcades (F08.1, 17 Dec 2026).
 *
 * A vehicle is cleared for release only when its record in assets/licences/vehicles.json has the status
 * `verified` (the same rule as tools/release/check-licences.mjs). The Vite config reads that register at build
 * time and passes the cleared ids in as `__RELEASE_CLEARED_VEHICLES__`; `npm run build:release` builds with
 * `--mode release`. In development and in the ordinary build every vehicle stays available, so unresolved models
 * can still be worked on. The release gate itself is unchanged: it still refuses to package while any model is
 * unresolved. This filter is a second line: even a release build can never put an unresolved car into traffic.
 *
 * Painting out a badge never changes a status here; only the licence register does.
 */

/** Ambient traffic types (moved from traffic.ts unchanged). */
export const TRAFFIC_TYPES = ['city_car', 'car_4k', 'bike_city', 'city_jeep', 'w201_1982', 'bike_sport', 'gr_corolla_2023', 'm3_e36', 'firebird_1970'];

export interface LicenceRegister {
  vehicles?: Record<string, { status?: string }> | { id?: string; vehicleId?: string; status?: string }[];
  ownerMade?: Record<string, { status?: string }> | { id?: string; vehicleId?: string; status?: string }[];
}

/** The ids whose licence status is `verified`. */
export function clearedVehicles(register: LicenceRegister): string[] {
  const ids: string[] = [];
  for (const list of [register.vehicles, register.ownerMade]) {
    if (!list) continue;
    const entries = Array.isArray(list)
      ? list.map(r => [r.id ?? r.vehicleId ?? '', r] as const)
      : Object.entries(list);
    for (const [id, r] of entries) if (id && r?.status === 'verified') ids.push(id);
  }
  return ids.sort();
}

/** The traffic types a release build may spawn. */
export function releaseTypes(types: readonly string[], cleared: readonly string[]): string[] {
  const ok = new Set(cleared);
  return types.filter(t => ok.has(t));
}

/** A motorcade is shown in a release build only when every car in it is cleared (never a half convoy). */
export function formationCleared(members: readonly { type: string }[], cleared: readonly string[]): boolean {
  const ok = new Set(cleared);
  return members.every(m => ok.has(m.type));
}

declare const __RELEASE_CLEARED_VEHICLES__: string[] | undefined;

/** True only in `vite build --mode release`. */
export const RELEASE_MODE = (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'release';

/** The cleared ids baked in at build time (empty when the define is absent, e.g. under node --test). */
export const RELEASE_CLEARED: string[] =
  typeof __RELEASE_CLEARED_VEHICLES__ !== 'undefined' ? __RELEASE_CLEARED_VEHICLES__ : [];

/** The traffic types for this build. */
export const ACTIVE_TRAFFIC_TYPES: string[] = RELEASE_MODE ? releaseTypes(TRAFFIC_TYPES, RELEASE_CLEARED) : [...TRAFFIC_TYPES];

/** May this motorcade run in this build? */
export function formationAllowed(members: readonly { type: string }[]): boolean {
  return !RELEASE_MODE || formationCleared(members, RELEASE_CLEARED);
}
