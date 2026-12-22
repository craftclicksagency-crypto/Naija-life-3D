import { BUS_KEY } from './busService';
import type { CharacterAppearance } from '@naija-life/shared';
import { economy } from './demoEconomy';
import { dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { vehicleOwnership } from './vehicleOwnership';
import { properties } from './propertyOwnership';
import { naijaBeats } from './naijaBeats';
import { government } from './government';
import { missions } from './missions';
import { armory } from './armory';
import { underworld } from './underworld';
import { romance } from './romance';
import { sky } from '../engine/sky/sky';

import { finite, SAVE_KEY, SAVE_VERSION, saveStorage, storeAccountSave, type SaveV1 } from './saveStorage';
export { readSave, readCurrentSave, SAVE_KEY, SAVE_VERSION, FAMILY_SAVE_KEY, BACKUP_KEY, type SaveV1 } from './saveStorage';

const startingEconomy = economy.snapshot();

export function writeSave(input: {
  location: string;
  player: SaveV1['player'];
  displayName: string | null;
  appearance?: CharacterAppearance;
  roleTitle?: string;
}, accountId: string): SaveV1 | null {
  if (!finite(input.player.x, input.player.y, input.player.z, input.player.yaw)) return null;
  const vehicles: SaveV1['vehicles'] = {};
  for (const p of dynamicPlacementList()) if (p.key !== BUS_KEY && p.world && p.location === input.location) vehicles[p.key] = { ...p.world };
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
    properties: properties.snapshot(),
    music: naijaBeats.snapshot(),
    government: government.snapshot(),
    missions: missions.snapshot(),
    armory: armory.snapshot(),
    underworld: underworld.snapshot(),
    romance: romance.snapshot(),
    sky: sky.snapshot(),
    city: 2,
  };
  storeAccountSave(accountId, save);
  return save;
}

/** Apply a validated save's economy; returns false (state unchanged) if the economy part is invalid. */
export function applySaveEconomy(s: Pick<SaveV1, 'economy' | 'owned' | 'properties' | 'music' | 'government' | 'missions' | 'armory' | 'underworld' | 'romance' | 'sky'>): boolean {
  if (!economy.hydrate(s.economy).ok) return false;
  vehicleOwnership.hydrate(s.owned);
  properties.hydrate(s.properties);
  naijaBeats.hydrate(s.music);
  government.hydrate(s.government);
  missions.hydrate(s.missions);
  armory.hydrate(s.armory);
  underworld.hydrate(s.underworld);
  romance.hydrate(s.romance);
  sky.hydrate(s.sky);
  return true;
}

export function resetGameProgress() {
  applySaveEconomy({ economy: startingEconomy });
  savedVehiclePoses.set({});
}

export function clearSave() {
  try { saveStorage()?.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

/** Saved vehicle poses for a location (applied by the world when it creates its vehicles). */
let pendingVehicles: SaveV1['vehicles'] = {};
export const savedVehiclePoses = {
  set: (v: SaveV1['vehicles']) => { pendingVehicles = { ...v }; },
  take: (key: string) => { const p = pendingVehicles[key]; delete pendingVehicles[key]; return p ?? null; },
};
