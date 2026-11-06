import { districtById, playableDistricts } from '@naija-life/shared';
import { economy } from './demoEconomy';
import { dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { vehicleOwnership } from './vehicleOwnership';

/**
 * Versioned local save (this device, localStorage): active location, player position and heading,
 * the whole demo economy (wallet, transactions, inventory, wardrobe, job, home, receipts), the
 * player's display name, and the pose of each drivable vehicle in its location.
 *
 * Safety: every load is validated (version, shape, playable location, finite coordinates); an
 * unreadable or outdated save is never applied and is kept aside under BACKUP_KEY instead of being
 * overwritten. Older versions are migrated in `migrate` (only v1 exists).
 */
export const SAVE_KEY = 'naija-life-3d.save';
export const BACKUP_KEY = 'naija-life-3d.save.unreadable';
export const SAVE_VERSION = 1;

export interface SaveV1 {
  version: 1;
  savedAt: number;
  location: string;
  player: { x: number; y: number; z: number; yaw: number };
  displayName: string | null;
  economy: unknown;
  vehicles: Record<string, { x: number; y: number; z: number; yaw: number }>;
  /** Owned vehicles (added later in v1; absent in older saves = none owned). */
  owned?: unknown;
}

const finite = (...n: number[]) => n.every((v) => Number.isFinite(v));
const storage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

function migrate(raw: unknown): SaveV1 | null {
  const s = raw as Partial<SaveV1> | null;
  if (!s || typeof s !== 'object') return null;
  if (s.version === 1) return s as SaveV1;
  return null; // unknown (future or corrupt) versions are not applied
}

/** Read and validate the save; null when there is none or it can't be used. */
export function readSave(): SaveV1 | null {
  const st = storage();
  const text = st?.getItem(SAVE_KEY);
  if (!text) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  const s = migrate(parsed);
  const ok = !!s && typeof s.location === 'string' && !!districtById(s.location) && playableDistricts().some((d) => d.id === s.location)
    && !!s.player && finite(s.player.x, s.player.y, s.player.z, s.player.yaw) && typeof s.economy === 'object' && s.economy !== null;
  if (!ok) {
    // keep the unreadable save aside (never silently lose progress), then clear the slot
    try { st?.setItem(BACKUP_KEY, text); st?.removeItem(SAVE_KEY); } catch { /* storage full or blocked */ }
    return null;
  }
  return s;
}

export function writeSave(input: { location: string; player: SaveV1['player']; displayName: string | null }): boolean {
  const st = storage();
  if (!st || !finite(input.player.x, input.player.y, input.player.z, input.player.yaw)) return false;
  const vehicles: SaveV1['vehicles'] = {};
  for (const p of dynamicPlacementList()) if (p.world && p.location === input.location) vehicles[p.key] = { ...p.world };
  const save: SaveV1 = { version: SAVE_VERSION, savedAt: Date.now(), location: input.location, player: input.player, displayName: input.displayName, economy: economy.snapshot(), vehicles, owned: vehicleOwnership.snapshot() };
  try { st.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}

/** Apply a validated save's economy; returns false (state unchanged) if the economy part is invalid. */
export function applySaveEconomy(s: SaveV1): boolean {
  vehicleOwnership.hydrate(s.owned);
  return economy.hydrate(s.economy).ok;
}

export function clearSave() {
  try { storage()?.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

/** Saved vehicle poses for a location (applied by the world when it creates its vehicles). */
let pendingVehicles: SaveV1['vehicles'] = {};
export const savedVehiclePoses = {
  set: (v: SaveV1['vehicles']) => { pendingVehicles = { ...v }; },
  take: (key: string) => { const p = pendingVehicles[key]; delete pendingVehicles[key]; return p ?? null; },
};
