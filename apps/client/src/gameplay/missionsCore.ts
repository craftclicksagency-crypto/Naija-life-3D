import type { CareerPillar } from '@naija-life/shared';

export type CrewArchetype =
  | 'government-cabinet'
  | 'drug-cartel'
  | 'business-conglomerate'
  | 'music-entourage'
  | 'tactical-squad';

export type CrewMemberRole =
  | 'Driver'
  | 'Bodyguard'
  | 'Enforcer'
  | 'Fixer'
  | 'Campaign Manager'
  | 'Cartel Runner';

export interface CrewMember {
  id: string;
  name: string;
  role: CrewMemberRole;
  skill: number;
}

export interface PlayerCrew {
  name: string;
  motto: string;
  archetype: CrewArchetype;
  members: CrewMember[];
}

export type MissionObjectiveType = 'delivery' | 'escort' | 'heist-kidnap' | 'rally-show';

export type MissionTargetPlaceId =
  | 'aminu-kano'
  | 'monrovia-st'
  | 'dokolo-close'
  | 'estate-plaza'
  | 'ajesa-st'
  | 'kashim-way';

export interface MissionDestination {
  id: MissionTargetPlaceId;
  label: string;
  districtId: 'wuse-2' | 'abuja-estate';
  x: number;
  z: number;
}

export const MISSION_DESTINATIONS: Record<MissionTargetPlaceId, MissionDestination> = {
  'aminu-kano': { id: 'aminu-kano', label: 'Aminu Kano Crescent', districtId: 'wuse-2', x: 18, z: -24 },
  'monrovia-st': { id: 'monrovia-st', label: 'Monrovia Street', districtId: 'wuse-2', x: -45, z: -32 },
  'dokolo-close': { id: 'dokolo-close', label: 'Dokolo Close', districtId: 'wuse-2', x: -12, z: 68 },
  'estate-plaza': { id: 'estate-plaza', label: 'Abuja Estate Plaza', districtId: 'abuja-estate', x: 16, z: 40 },
  'ajesa-st': { id: 'ajesa-st', label: 'Ajesa Street', districtId: 'wuse-2', x: 52, z: 14 },
  'kashim-way': { id: 'kashim-way', label: 'Kashim Ibrahim Way', districtId: 'wuse-2', x: -68, z: 18 },
};

export interface MissionSpec {
  id: string;
  title: string;
  category: CareerPillar;
  objectiveType: MissionObjectiveType;
  targetPlaceId: MissionTargetPlaceId;
  assignedMemberName?: string;
  rewardNaira: number;
  cloutDelta: number;
  heatDelta: number;
  isCustom: boolean;
  completedCount: number;
}

export interface MissionsState {
  crew: PlayerCrew;
  missions: MissionSpec[];
  activeMissionId: string | null;
}

export interface MissionsEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  addHeat: (amount: number, reason?: string) => number;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  onStartMissionNav?: (dest: MissionDestination, label: string) => void;
  onClearMissionNav?: () => void;
}

export const RECRUIT_COST = 2000;

export function seededFactionMissions(): MissionSpec[] {
  return [
    {
      id: 'fac_pol_escort',
      title: 'Presidential Motorcade Escort to Wuse II',
      category: 'politician',
      objectiveType: 'escort',
      targetPlaceId: 'aminu-kano',
      rewardNaira: 18000,
      cloutDelta: 45,
      heatDelta: -10,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_pol_efcc',
      title: 'EFCC Cartel Stash Seizure on Monrovia St',
      category: 'politician',
      objectiveType: 'escort',
      targetPlaceId: 'monrovia-st',
      rewardNaira: 22000,
      cloutDelta: 50,
      heatDelta: -15,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_cartel_drop',
      title: 'Midnight Cartel Package Drop (Aminu Kano)',
      category: 'cartel',
      objectiveType: 'delivery',
      targetPlaceId: 'aminu-kano',
      rewardNaira: 25000,
      cloutDelta: 30,
      heatDelta: 25,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_cartel_kidnap',
      title: 'VIP Kidnap & Ransom Intercept on Dokolo Close',
      category: 'cartel',
      objectiveType: 'heist-kidnap',
      targetPlaceId: 'dokolo-close',
      rewardNaira: 35000,
      cloutDelta: 40,
      heatDelta: 35,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_mogul_supply',
      title: 'Abuja Wholesale Supply Chain Executive Run',
      category: 'mogul',
      objectiveType: 'delivery',
      targetPlaceId: 'estate-plaza',
      rewardNaira: 16000,
      cloutDelta: 35,
      heatDelta: 0,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_mogul_plaza',
      title: 'Wuse II Commercial Plaza Acquisition Inspection',
      category: 'mogul',
      objectiveType: 'rally-show',
      targetPlaceId: 'ajesa-st',
      rewardNaira: 20000,
      cloutDelta: 40,
      heatDelta: 0,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_celeb_rooftop',
      title: 'Wuse II Rooftop VIP Headline Appearance',
      category: 'celebrity',
      objectiveType: 'rally-show',
      targetPlaceId: 'kashim-way',
      rewardNaira: 15000,
      cloutDelta: 60,
      heatDelta: 0,
      isCustom: false,
      completedCount: 0,
    },
    {
      id: 'fac_sec_detail',
      title: 'Armed Tactical VIP Protection Detail',
      category: 'security',
      objectiveType: 'escort',
      targetPlaceId: 'aminu-kano',
      rewardNaira: 19000,
      cloutDelta: 35,
      heatDelta: -15,
      isCustom: false,
      completedCount: 0,
    },
  ];
}

function defaultCrew(): PlayerCrew {
  return {
    name: 'Abuja Apex Syndicate',
    motto: 'Power, Drip & Influence',
    archetype: 'music-entourage',
    members: [
      { id: 'mem_seed_1', name: 'Tunde "Wheelman" Bello', role: 'Driver', skill: 84 },
      { id: 'mem_seed_2', name: 'Musa Tactical', role: 'Bodyguard', skill: 88 },
    ],
  };
}

function initialMissionsState(): MissionsState {
  return {
    crew: defaultCrew(),
    missions: seededFactionMissions(),
    activeMissionId: null,
  };
}

export function createMissionsStore(env: MissionsEnv) {
  let seq = 0;
  const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${(++seq).toString(36)}`;
  let state: MissionsState = initialMissionsState();
  const listeners = new Set<() => void>();

  const commit = (next: MissionsState) => {
    state = next;
    listeners.forEach((l) => l());
  };

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    activeMission(): MissionSpec | null {
      if (!state.activeMissionId) return null;
      return state.missions.find((m) => m.id === state.activeMissionId) ?? null;
    },

    updateCrew(input: { name?: string; motto?: string; archetype?: CrewArchetype }): PlayerCrew {
      const crew: PlayerCrew = {
        ...state.crew,
        name: input.name !== undefined ? (input.name.trim() || state.crew.name) : state.crew.name,
        motto: input.motto !== undefined ? input.motto.trim() : state.crew.motto,
        archetype: input.archetype ?? state.crew.archetype,
      };
      commit({ ...state, crew });
      return crew;
    },

    recruitTeamMember(input: {
      name: string;
      role: CrewMemberRole;
      cost?: number;
    }): { ok: true; member: CrewMember } | { ok: false; message: string } {
      const name = input.name.trim();
      if (!name) {
        return { ok: false, message: 'Enter a name for your new team member.' };
      }
      const cost = input.cost ?? RECRUIT_COST;
      const pay = env.payFromWallet(
        'crew_recruitment',
        'Abuja Crew Recruitment',
        `Recruited ${name} (${input.role})`,
        cost,
      );
      if (!pay.ok) return pay;

      const member: CrewMember = {
        id: nextId('mem'),
        name,
        role: input.role,
        skill: 75 + ((name.length * 7) % 21),
      };
      env.addClout(15, `Recruited ${name}`);
      commit({
        ...state,
        crew: {
          ...state.crew,
          members: [...state.crew.members, member],
        },
      });
      return { ok: true, member };
    },

    createCustomMission(input: {
      title: string;
      category: CareerPillar;
      objectiveType: MissionObjectiveType;
      targetPlaceId: MissionTargetPlaceId;
      assignedMemberName?: string;
      rewardNaira?: number;
      autoStart?: boolean;
    }): { ok: true; mission: MissionSpec } | { ok: false; message: string } {
      const title = input.title.trim();
      if (!title) {
        return { ok: false, message: 'Enter a title for your custom mission.' };
      }
      const rewardNaira = Math.max(5000, Math.min(30000, Math.round(input.rewardNaira ?? 15000)));
      const heatDelta = input.category === 'cartel' || input.objectiveType === 'heist-kidnap' ? 20 : input.category === 'security' || input.category === 'politician' ? -5 : 0;
      const cloutDelta = Math.round(rewardNaira / 500);

      const mission: MissionSpec = {
        id: nextId('cust'),
        title,
        category: input.category,
        objectiveType: input.objectiveType,
        targetPlaceId: input.targetPlaceId,
        assignedMemberName: input.assignedMemberName?.trim() || state.crew.members[0]?.name || 'Solo',
        rewardNaira,
        cloutDelta,
        heatDelta,
        isCustom: true,
        completedCount: 0,
      };

      const activeMissionId = input.autoStart !== false ? mission.id : state.activeMissionId;
      commit({
        ...state,
        missions: [mission, ...state.missions],
        activeMissionId,
      });
      if (activeMissionId === mission.id) {
        env.onStartMissionNav?.(MISSION_DESTINATIONS[mission.targetPlaceId], mission.title);
      }
      return { ok: true, mission };
    },

    startMission(missionId: string): { ok: true; mission: MissionSpec } | { ok: false; message: string } {
      const mission = state.missions.find((m) => m.id === missionId);
      if (!mission) return { ok: false, message: 'Mission not found.' };
      commit({ ...state, activeMissionId: mission.id });
      env.onStartMissionNav?.(MISSION_DESTINATIONS[mission.targetPlaceId], mission.title);
      return { ok: true, mission };
    },

    cancelActiveMission() {
      if (!state.activeMissionId) return;
      commit({ ...state, activeMissionId: null });
      env.onClearMissionNav?.();
    },

    completeActiveMission(
      opts?: { x?: number; z?: number; withTeamExecute?: boolean },
    ): { ok: true; mission: MissionSpec; payout: number } | { ok: false; message: string } {
      const mission = state.missions.find((m) => m.id === state.activeMissionId);
      if (!mission) {
        return { ok: false, message: 'No active mission to complete.' };
      }
      const dest = MISSION_DESTINATIONS[mission.targetPlaceId];
      if (
        !opts?.withTeamExecute &&
        typeof opts?.x === 'number' &&
        typeof opts?.z === 'number' &&
        Math.hypot(opts.x - dest.x, opts.z - dest.z) > 18
      ) {
        return {
          ok: false,
          message: `Head to ${dest.label} (within 18m) or click "Execute Operation with Team".`,
        };
      }

      const credit = env.creditWallet(
        `mission_${mission.id}`,
        `${state.crew.name} Ops`,
        `Mission Payout: ${mission.title}`,
        mission.rewardNaira,
      );
      if (!credit.ok) return credit;

      if (mission.cloutDelta !== 0) env.addClout(mission.cloutDelta, mission.title);
      if (mission.heatDelta !== 0) env.addHeat(mission.heatDelta, mission.title);

      const tag =
        mission.category === 'cartel'
          ? 'CRIME'
          : mission.category === 'politician'
            ? 'POLITICS'
            : mission.category === 'mogul'
              ? 'WHIP'
              : 'CLOUT';
      env.postGist({
        tag,
        headline: `${mission.category === 'cartel' ? '🕶️' : '⚡'} Operation Complete: "${mission.title}"`,
        body: `${state.crew.name} executed the op at ${dest.label} for ₦${mission.rewardNaira.toLocaleString()} (+${mission.cloutDelta} ⭐ Clout).`,
        cloutDelta: mission.cloutDelta,
      });

      commit({
        ...state,
        activeMissionId: null,
        missions: state.missions.map((m) =>
          m.id === mission.id ? { ...m, completedCount: m.completedCount + 1 } : m,
        ),
      });
      env.onClearMissionNav?.();
      return { ok: true, mission, payout: mission.rewardNaira };
    },

    snapshot(): { crew: PlayerCrew; customMissions: MissionSpec[] } {
      return {
        crew: JSON.parse(JSON.stringify(state.crew)) as PlayerCrew,
        customMissions: JSON.parse(
          JSON.stringify(state.missions.filter((m) => m.isCustom)),
        ) as MissionSpec[],
      };
    },

    hydrate(saved: unknown) {
      const s = saved as { crew?: PlayerCrew; customMissions?: MissionSpec[] } | null | undefined;
      if (!s || typeof s !== 'object') return;
      const crew = s.crew && typeof s.crew === 'object' && Array.isArray(s.crew.members) ? s.crew : defaultCrew();
      const custom = Array.isArray(s.customMissions) ? s.customMissions : [];
      commit({
        crew,
        missions: [...custom, ...seededFactionMissions()],
        activeMissionId: null,
      });
    },

    reset() {
      env.onClearMissionNav?.();
      commit(initialMissionsState());
    },
  };
}

