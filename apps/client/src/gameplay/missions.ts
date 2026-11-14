import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { navigation } from '../world/navigation';
import {
  MISSION_DESTINATIONS,
  RECRUIT_COST,
  createMissionsStore,
  type CrewArchetype,
  type CrewMember,
  type CrewMemberRole,
  type MissionDestination,
  type MissionObjectiveType,
  type MissionSpec,
  type MissionTargetPlaceId,
  type MissionsState,
  type PlayerCrew,
} from './missionsCore';

export type {
  CrewArchetype,
  CrewMember,
  CrewMemberRole,
  MissionDestination,
  MissionObjectiveType,
  MissionSpec,
  MissionTargetPlaceId,
  MissionsState,
  PlayerCrew,
};
export { MISSION_DESTINATIONS, RECRUIT_COST };

export const missions = createMissionsStore({
  payFromWallet: (vendorId, vendorName, description, amount) => {
    const r = economy.payForService(vendorId, vendorName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  creditWallet: (sourceId, sourceName, description, amount) => {
    const r = economy.creditEarnings(sourceId, sourceName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  addClout: (amount, reason) => economy.addClout(amount, reason),
  addHeat: (amount, reason) => economy.addHeat(amount, reason),
  postGist: (input) => economy.postGist(input),
  onStartMissionNav: (dest, label) => {
    navigation.set({
      districtId: dest.districtId,
      mode: 'walk',
      label,
      points: [[dest.x, dest.z]],
      length: 0,
      target: { x: dest.x, z: dest.z },
    });
  },
  onClearMissionNav: () => {
    navigation.set(null);
  },
});

export function useMissions(): MissionsState {
  return useSyncExternalStore(missions.subscribe, missions.get, missions.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __missions: typeof missions }).__missions = missions;
}
