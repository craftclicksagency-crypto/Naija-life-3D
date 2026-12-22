import { districtById, playableDistricts, type CharacterAppearance } from '@naija-life/shared';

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
export const FAMILY_SAVE_KEY = SAVE_KEY + '.family';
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
  /** Property bought in the Estate app (added later in v1; absent = none owned). */
  properties?: unknown;
  /** Day, clock and weather (added later in v1; absent = the first morning). */
  sky?: unknown;
  /** 2 = made since Abuja Estate stands in Wuse II; absent = older (world/link/movedCity.ts). */
  city?: 2;
}

export const finite = (...n: number[]) => n.every((v) => Number.isFinite(v));
export const saveStorage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

function migrate(raw: unknown): SaveV1 | null {
  const s = raw as Partial<SaveV1> | null;
  if (!s || typeof s !== 'object') return null;
  if (s.version === 1) return s as SaveV1;
  return null; // unknown (future or corrupt) versions are not applied
}

/** Read and validate the save; null when there is none or it can't be used. */
export function readSave(family = false): SaveV1 | null {
  const key = family ? FAMILY_SAVE_KEY : SAVE_KEY;
  return readSaveSlot(key, family ? key + '.unreadable' : BACKUP_KEY);
}

function readSaveSlot(key: string, backupKey: string): SaveV1 | null {
  const st = saveStorage();
  let text: string | null | undefined;
  try { text = st?.getItem(key); } catch { return null; }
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
    try { st?.setItem(backupKey, text); st?.removeItem(key); } catch { /* storage full or blocked */ }
    return null;
  }
  return s;
}

/** The former exploration slot remains readable for installations without a primary save. */
export const readCurrentSave = () => readSave() ?? readSave(true);

const accountSaveKey = (accountId: string) => SAVE_KEY + '.account.' + accountId;

export function readAccountSave(accountId: string) {
  const key = accountSaveKey(accountId);
  return readSaveSlot(key, key + '.unreadable');
}

export function storeAccountSave(accountId: string, save: SaveV1) {
  try { saveStorage()?.setItem(accountSaveKey(accountId), JSON.stringify(save)); } catch { /* The server copy can still be saved. */ }
}

/**
 * Guest conversion: hands this device's progress from a guest or offline profile to an account just made, which the
 * launcher then uploads like any newer local save. Only when the new account has no save on this device, and the guest
 * copy is removed only after the account's copy reads back. True when progress moved.
 */
export function moveAccountSave(fromId: string, toId: string): boolean {
  if (fromId === toId) return false;
  const save = readAccountSave(fromId);
  if (!save || readAccountSave(toId)) return false;
  storeAccountSave(toId, save);
  if (!readAccountSave(toId)) return false;
  try { saveStorage()?.removeItem(accountSaveKey(fromId)); } catch { /* both copies stay; nothing is lost */ }
  return true;
}
