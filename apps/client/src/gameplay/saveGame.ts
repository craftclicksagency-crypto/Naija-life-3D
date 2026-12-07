import { districtById, playableDistricts, type CharacterAppearance } from '@naija-life/shared';
import { economy } from './demoEconomy';
import { dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { vehicleOwnership } from './vehicleOwnership';
import { naijaBeats } from './naijaBeats';
import { government } from './government';
import { missions } from './missions';
import { armory } from './armory';
import { underworld } from './underworld';
import { romance } from './romance';

/**
 * Versioned local save (this device, localStorage): active location, player position and heading,
 * the whole demo economy (wallet, transactions, inventory, wardrobe, job, home, receipts), the
 * player's display name, appearance, roleTitle, and the pose of each drivable vehicle in its location.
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
  appearance?: CharacterAppearance;
  roleTitle?: string;
  economy: unknown;
  vehicles: Record<string, { x: number; y: number; z: number; yaw: number }>;
  /** Owned vehicles (added later in v1; absent in older saves = none owned). */
  owned?: unknown;
  /** Player-created/uploaded NaijaBeats tracks & unclaimed royalties. */
  music?: unknown;
  /** Federal Government & Aso Rock Presidency state. */
  government?: unknown;
  /** Player crew roster & custom missions. */
  missions?: unknown;
  /** Firearm license, owned & equipped weapons. */
  armory?: unknown;
  /** Active street threat & encounter log. */
  underworld?: unknown;
  /** Companions, marriage & Family Dynasty. */
  romance?: unknown;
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
  let text: string | null | undefined;
  try { text = st?.getItem(SAVE_KEY); } catch { return null; }
  if (!text) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  const s = migrate(parsed);
  const ok = !!s && typeof s.location === 'string' && !!districtById(s.location) && playableDistricts().some((d) => d.id === s.location)
    && !!s.player && finite(s.player.x, s.player.y, s.player.z, s.player.yaw) && typeof s.economy === 'object' && s.economy !== null
    && (s.appearance === undefined || (typeof s.appearance === 'object' && s.appearance !== null))
    && (s.roleTitle === undefined || typeof s.roleTitle === 'string');
  if (!ok) {
    // keep the unreadable save aside (never silently lose progress), then clear the slot
    try { st?.setItem(BACKUP_KEY, text); st?.removeItem(SAVE_KEY); } catch { /* storage full or blocked */ }
    return null;
  }
  return s;
}

export function writeSave(input: {
  location: string;
  player: SaveV1['player'];
  displayName: string | null;
  appearance?: CharacterAppearance;
  roleTitle?: string;
}): boolean {
  const st = storage();
  if (!st || !finite(input.player.x, input.player.y, input.player.z, input.player.yaw)) return false;
  const vehicles: SaveV1['vehicles'] = {};
  for (const p of dynamicPlacementList()) if (p.world && p.location === input.location) vehicles[p.key] = { ...p.world };
  const save: SaveV1 = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    location: input.location,
    player: input.player,
    displayName: input.displayName,
    ...(input.appearance !== undefined ? { appearance: { ...input.appearance } } : {}),
    ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle } : {}),
    economy: economy.snapshot(),
    vehicles,
    owned: vehicleOwnership.snapshot(),
    music: naijaBeats.snapshot(),
    government: government.snapshot(),
    missions: missions.snapshot(),
    armory: armory.snapshot(),
    underworld: underworld.snapshot(),
    romance: romance.snapshot(),
  };
  try { st.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}

/** Apply a validated save's economy; returns false (state unchanged) if the economy part is invalid. */
export function applySaveEconomy(s: SaveV1): boolean {
  if (!economy.hydrate(s.economy).ok) return false;
  vehicleOwnership.hydrate(s.owned);
  naijaBeats.hydrate(s.music);
  government.hydrate(s.government);
  missions.hydrate(s.missions);
  armory.hydrate(s.armory);
  underworld.hydrate(s.underworld);
  romance.hydrate(s.romance);
  return true;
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
