import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { navigation } from '../world/navigation';
import { waypoint } from '../world/waypoint';
import {
  MISSION_DESTINATIONS,
  RECRUIT_COST,
  CUSTOM_MISSION_REWARD,
  createMissionsStore,
  type ActiveMissionProgress,
  type CrewArchetype,
  type CrewMember,
  type CrewMemberRole,
  type MissionDestination,
  type MissionEventResult,
  type MissionGameEvent,
  type MissionObjectiveStep,
  type MissionObjectiveType,
  type MissionSpec,
  type MissionStepKind,
  type MissionTargetPlaceId,
  type MissionsState,
  type PlayerCrew,
} from './missionsCore';

export type {
  ActiveMissionProgress,
  CrewArchetype,
  CrewMember,
  CrewMemberRole,
  MissionDestination,
  MissionEventResult,
  MissionGameEvent,
  MissionObjectiveStep,
  MissionObjectiveType,
  MissionSpec,
  MissionStepKind,
  MissionTargetPlaceId,
  MissionsState,
  PlayerCrew,
};
export { CUSTOM_MISSION_REWARD, MISSION_DESTINATIONS, RECRUIT_COST };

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
  onStartMissionNav: (dest, label, mode = 'walk') => {
    waypoint.set({
      districtId: dest.districtId,
      x: dest.x,
      z: dest.z,
      label,
    });
    navigation.set({
      districtId: dest.districtId,
      mode,
      label,
      points: [[dest.x, dest.z]],
      length: 0,
      target: { x: dest.x, z: dest.z },
    });
  },
  onClearMissionNav: () => {
    waypoint.set(null);
    navigation.set(null);
  },
});

export function useMissions(): MissionsState {
  return useSyncExternalStore(missions.subscribe, missions.get, missions.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __missions: typeof missions }).__missions = missions;
}
