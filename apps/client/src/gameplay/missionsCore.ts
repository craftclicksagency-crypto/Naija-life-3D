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
  | 'mama-chidi'
  | 'estate-road'
  | 'estate-staging'
  | 'ajesa-st'
  | 'kashim-way';

export interface MissionDestination {
  id: MissionTargetPlaceId;
  label: string;
  districtId: 'wuse-2' | 'abuja-estate';
  x: number;
  z: number;
}

/**
 * Verified playable world coordinates in Abuja Estate and Wuse II.
 */
export const MISSION_DESTINATIONS: Record<MissionTargetPlaceId, MissionDestination> = {
  'aminu-kano': { id: 'aminu-kano', label: 'Aminu Kano Crescent', districtId: 'wuse-2', x: -1832.57, z: -1122.63 },
  'monrovia-st': { id: 'monrovia-st', label: 'Monrovia Street', districtId: 'wuse-2', x: -1570.31, z: -1119.81 },
  'dokolo-close': { id: 'dokolo-close', label: 'Dokolo Close', districtId: 'wuse-2', x: -1819.64, z: -1012.40 },
  'estate-plaza': { id: 'estate-plaza', label: 'Abuja Estate Plaza', districtId: 'abuja-estate', x: 16.0, z: -40.0 },
  'mama-chidi': { id: 'mama-chidi', label: "Mama Chidi's Provisions", districtId: 'abuja-estate', x: -7.6, z: 24.0 },
  'estate-road': { id: 'estate-road', label: 'Abuja Estate Staging (Escort Car)', districtId: 'abuja-estate', x: 10.6, z: -12.0 },
  'estate-staging': { id: 'estate-staging', label: 'Candidate Convoy Formation', districtId: 'abuja-estate', x: -1.19, z: -18.0 },
  'ajesa-st': { id: 'ajesa-st', label: 'Ajesa Street', districtId: 'wuse-2', x: -1704.45, z: -1043.78 },
  'kashim-way': { id: 'kashim-way', label: 'Club Cubana · Wuse II VIP Stage', districtId: 'wuse-2', x: -1670.0, z: -1100.0 },
};

export type MissionStepKind =
  | 'enter_vehicle'
  | 'formation'
  | 'escort_convoy'
  | 'park_in_bay'
  | 'reach_location'
  | 'collect_item'
  | 'deliver_item'
  | 'stage_perform'
  | 'interact_objective';

export interface MissionObjectiveStep {
  id: string;
  kind: MissionStepKind;
  label: string;
  actionLabel?: string;
  placeId: MissionTargetPlaceId;
  radius: number;
  requireInVehicle?: boolean;
  /** Item id granted on `collect_item` or required on `deliver_item`. */
  itemId?: string;
  itemLabel?: string;
  /** Safe checkpoint to resume from on reload if a later mid-action step cannot safely resume. */
  checkpoint?: boolean;
}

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
  objectives: MissionObjectiveStep[];
  /** Optional ordered campaign metadata. Campaign missions unlock one at a time. */
  campaignId?: string;
  campaignOrder?: number;
  requiresMissionId?: string;
}

export interface ActiveMissionProgress {
  missionId: string;
  runId: string;
  stepIndex: number;
  checkpointStepIndex: number;
  carriedItem: { id: string; label: string } | null;
  convoyArrived: boolean;
}

export interface MissionsState {
  crew: PlayerCrew;
  missions: MissionSpec[];
  activeMissionId: string | null;
  activeProgress: ActiveMissionProgress | null;
  paidRunIds: string[];
}

export type MissionGameEvent =
  | { type: 'enter_vehicle'; vehicleId: string; districtId: string; x: number; z: number }
  | { type: 'formation_ready'; districtId: string; x: number; z: number; inVehicle: boolean }
  | { type: 'convoy_arrived'; districtId: string; x: number; z: number }
  | { type: 'park_in_bay'; districtId: string; x: number; z: number; inVehicle: boolean; speed: number }
  | { type: 'position'; districtId: string; x: number; z: number; inVehicle: boolean }
  | { type: 'stage_complete'; objectiveId?: string; districtId: string; x: number; z: number }
  | { type: 'interact'; objectiveId?: string; districtId: string; x: number; z: number; inVehicle: boolean };

export type MissionEventResult =
  | { ok: true; advanced: boolean; completed: boolean; stepIndex: number; payout?: number; message?: string }
  | {
      ok: false;
      reason:
        | 'no_active_mission'
        | 'step_locked'
        | 'wrong_district'
        | 'too_far'
        | 'vehicle_required'
        | 'must_stop'
        | 'convoy_not_arrived'
        | 'missing_item'
        | 'already_paid'
        | 'credit_failed';
      message: string;
    };

export interface MissionsEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  addHeat: (amount: number, reason?: string) => number;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  onStartMissionNav?: (dest: MissionDestination, label: string, mode?: 'walk' | 'drive') => void;
  onClearMissionNav?: () => void;
}

export const RECRUIT_COST = 2000;

export function buildObjectivesForCustomMission(
  id: string,
  objectiveType: MissionObjectiveType,
  targetPlaceId: MissionTargetPlaceId,
): MissionObjectiveStep[] {
  const dest = MISSION_DESTINATIONS[targetPlaceId];
  if (objectiveType === 'escort' || objectiveType === 'heist-kidnap') {
    return [
      {
        id: `${id}_board`,
        kind: 'enter_vehicle',
        label: 'Board a vehicle for the operation',
        placeId: 'estate-road',
        radius: 12,
        checkpoint: true,
      },
      {
        id: `${id}_drive`,
        kind: 'reach_location',
        label: `Drive to ${dest.label}`,
        placeId: targetPlaceId,
        radius: 20,
        requireInVehicle: true,
        checkpoint: false,
      },
      {
        id: `${id}_finish`,
        kind: 'interact_objective',
        label: `Complete objective at ${dest.label}`,
        actionLabel: 'Complete Operation',
        placeId: targetPlaceId,
        radius: 18,
        checkpoint: true,
      },
    ];
  }
  if (objectiveType === 'delivery') {
    return [
      {
        id: `${id}_pickup`,
        kind: 'collect_item',
        label: 'Collect mission parcel at Abuja Estate Plaza',
        actionLabel: 'Collect Parcel',
        placeId: 'estate-plaza',
        radius: 14,
        itemId: `${id}_parcel`,
        itemLabel: 'Custom Mission Parcel',
        checkpoint: true,
      },
      {
        id: `${id}_arrive`,
        kind: 'reach_location',
        label: `Transport parcel to ${dest.label}`,
        placeId: targetPlaceId,
        radius: 20,
        checkpoint: true,
      },
      {
        id: `${id}_handoff`,
        kind: 'deliver_item',
        label: `Hand over parcel at ${dest.label}`,
        actionLabel: 'Hand Over Parcel',
        placeId: targetPlaceId,
        radius: 18,
        itemId: `${id}_parcel`,
        itemLabel: 'Custom Mission Parcel',
        checkpoint: true,
      },
    ];
  }
  return [
    {
      id: `${id}_arrive`,
      kind: 'reach_location',
      label: `Travel to ${dest.label}`,
      placeId: targetPlaceId,
      radius: 20,
      checkpoint: true,
    },
    {
      id: `${id}_perform`,
      kind: 'stage_perform',
      label: `Perform live set at ${dest.label}`,
      actionLabel: 'Start Stage Set',
      placeId: targetPlaceId,
      radius: 18,
      checkpoint: true,
    },
  ];
}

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
      objectives: [
        {
          id: 'fac_pol_escort_board',
          kind: 'enter_vehicle',
          label: 'Go to Abuja Estate staging & enter the marked escort car',
          placeId: 'estate-road',
          radius: 14,
          checkpoint: true,
        },
        {
          id: 'fac_pol_escort_form',
          kind: 'formation',
          label: "Pull into formation behind the Candidate's vehicle",
          placeId: 'estate-staging',
          radius: 10,
          requireInVehicle: true,
          checkpoint: false,
        },
        {
          id: 'fac_pol_escort_convoy',
          kind: 'escort_convoy',
          label: 'Escort Candidate across the Estate Link to Aminu Kano Crescent',
          placeId: 'aminu-kano',
          radius: 24,
          requireInVehicle: true,
          checkpoint: false,
        },
        {
          id: 'fac_pol_escort_park',
          kind: 'park_in_bay',
          label: 'Park and stop inside the marked escort bay at Aminu Kano',
          placeId: 'aminu-kano',
          radius: 16,
          requireInVehicle: true,
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_pol_efcc_arrive',
          kind: 'reach_location',
          label: 'Travel to Monrovia Street (Wuse II)',
          placeId: 'monrovia-st',
          radius: 22,
          checkpoint: true,
        },
        {
          id: 'fac_pol_efcc_seize',
          kind: 'interact_objective',
          label: 'Seize cartel stash on Monrovia Street',
          actionLabel: 'Seize Cartel Stash',
          placeId: 'monrovia-st',
          radius: 18,
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_cartel_drop_pickup',
          kind: 'collect_item',
          label: 'Collect sealed cartel package at Abuja Estate Plaza',
          actionLabel: 'Collect Cartel Package',
          placeId: 'estate-plaza',
          radius: 14,
          itemId: 'cartel_package',
          itemLabel: 'Sealed Cartel Package',
          checkpoint: true,
        },
        {
          id: 'fac_cartel_drop_deliver',
          kind: 'reach_location',
          label: 'Transport package to Aminu Kano Crescent (Wuse II)',
          placeId: 'aminu-kano',
          radius: 22,
          checkpoint: true,
        },
        {
          id: 'fac_cartel_drop_handoff',
          kind: 'deliver_item',
          label: 'Hand over sealed package at Aminu Kano Crescent',
          actionLabel: 'Hand Over Package',
          placeId: 'aminu-kano',
          radius: 18,
          itemId: 'cartel_package',
          itemLabel: 'Sealed Cartel Package',
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_cartel_kidnap_board',
          kind: 'enter_vehicle',
          label: 'Board getaway vehicle in Abuja Estate',
          placeId: 'estate-road',
          radius: 14,
          checkpoint: true,
        },
        {
          id: 'fac_cartel_kidnap_drive',
          kind: 'reach_location',
          label: 'Drive to Dokolo Close intercept point (Wuse II)',
          placeId: 'dokolo-close',
          radius: 22,
          requireInVehicle: true,
          checkpoint: false,
        },
        {
          id: 'fac_cartel_kidnap_ransom',
          kind: 'interact_objective',
          label: 'Secure ransom drop on Dokolo Close',
          actionLabel: 'Secure Ransom Drop',
          placeId: 'dokolo-close',
          radius: 18,
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_mogul_supply_shop',
          kind: 'collect_item',
          label: "Collect wholesale stock manifest at Mama Chidi's Provisions",
          actionLabel: 'Collect Stock Manifest',
          placeId: 'mama-chidi',
          radius: 14,
          itemId: 'wholesale_manifest',
          itemLabel: 'Wholesale Stock Manifest',
          checkpoint: true,
        },
        {
          id: 'fac_mogul_supply_plaza',
          kind: 'reach_location',
          label: 'Carry manifest to Abuja Estate Plaza dispatch desk',
          placeId: 'estate-plaza',
          radius: 16,
          checkpoint: true,
        },
        {
          id: 'fac_mogul_supply_signoff',
          kind: 'deliver_item',
          label: 'Hand over manifest & approve dispatch at Estate Plaza',
          actionLabel: 'Hand Over & Approve',
          placeId: 'estate-plaza',
          radius: 14,
          itemId: 'wholesale_manifest',
          itemLabel: 'Wholesale Stock Manifest',
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_mogul_plaza_arrive',
          kind: 'reach_location',
          label: 'Travel to Ajesa Street commercial plaza (Wuse II)',
          placeId: 'ajesa-st',
          radius: 22,
          checkpoint: true,
        },
        {
          id: 'fac_mogul_plaza_inspect',
          kind: 'interact_objective',
          label: 'Sign acquisition deed on Ajesa Street',
          actionLabel: 'Sign Acquisition Deed',
          placeId: 'ajesa-st',
          radius: 18,
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_celeb_rooftop_arrive',
          kind: 'reach_location',
          label: 'Arrive at Club Cubana · Wuse II VIP Stage',
          placeId: 'kashim-way',
          radius: 22,
          checkpoint: true,
        },
        {
          id: 'fac_celeb_rooftop_perform',
          kind: 'stage_perform',
          label: 'Take the stage and finish your VIP headline set',
          actionLabel: 'Perform VIP Set',
          placeId: 'kashim-way',
          radius: 18,
          checkpoint: true,
        },
      ],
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
      objectives: [
        {
          id: 'fac_sec_detail_board',
          kind: 'enter_vehicle',
          label: 'Board tactical escort vehicle in Abuja Estate',
          placeId: 'estate-road',
          radius: 14,
          checkpoint: true,
        },
        {
          id: 'fac_sec_detail_escort',
          kind: 'reach_location',
          label: 'Escort VIP vehicle to Aminu Kano Crescent (Wuse II)',
          placeId: 'aminu-kano',
          radius: 22,
          requireInVehicle: true,
          checkpoint: false,
        },
        {
          id: 'fac_sec_detail_clear',
          kind: 'interact_objective',
          label: 'Sweep perimeter & confirm VIP secure',
          actionLabel: 'Confirm VIP Secure',
          placeId: 'aminu-kano',
          radius: 18,
          checkpoint: true,
        },
      ],
    },
  ];
}

/** Five-session starter campaign: each operation unlocks only after the previous payout. */
export function campaignMissions(): MissionSpec[] {
  return [
    {
      id: 'campaign_first_delivery',
      title: 'Abuja Rising 1: First Delivery',
      category: 'mogul',
      objectiveType: 'delivery',
      targetPlaceId: 'estate-plaza',
      rewardNaira: 5000,
      cloutDelta: 10,
      heatDelta: 0,
      isCustom: false,
      completedCount: 0,
      campaignId: 'abuja-rising',
      campaignOrder: 1,
      objectives: [
        { id: 'campaign_first_delivery_pickup', kind: 'collect_item', label: "Collect the starter parcel at Mama Chidi's Provisions", actionLabel: 'Collect Starter Parcel', placeId: 'mama-chidi', radius: 14, itemId: 'campaign_starter_parcel', itemLabel: 'Starter Parcel', checkpoint: true },
        { id: 'campaign_first_delivery_route', kind: 'reach_location', label: 'Carry the parcel to Abuja Estate Plaza', placeId: 'estate-plaza', radius: 16, checkpoint: true },
        { id: 'campaign_first_delivery_handoff', kind: 'deliver_item', label: 'Hand over the parcel at the plaza desk', actionLabel: 'Hand Over Parcel', placeId: 'estate-plaza', radius: 14, itemId: 'campaign_starter_parcel', itemLabel: 'Starter Parcel', checkpoint: true },
      ],
    },
    {
      id: 'campaign_street_network',
      title: 'Abuja Rising 2: Open the Street Network',
      category: 'security',
      objectiveType: 'escort',
      targetPlaceId: 'ajesa-st',
      rewardNaira: 9000,
      cloutDelta: 18,
      heatDelta: -3,
      isCustom: false,
      completedCount: 0,
      campaignId: 'abuja-rising',
      campaignOrder: 2,
      requiresMissionId: 'campaign_first_delivery',
      objectives: [
        { id: 'campaign_street_network_board', kind: 'enter_vehicle', label: 'Board a vehicle at the Estate Road staging point', placeId: 'estate-road', radius: 14, checkpoint: true },
        { id: 'campaign_street_network_drive', kind: 'reach_location', label: 'Drive to Ajesa Street in Wuse II', placeId: 'ajesa-st', radius: 22, requireInVehicle: true, checkpoint: true },
        { id: 'campaign_street_network_confirm', kind: 'interact_objective', label: 'Confirm the route is clear at Ajesa Street', actionLabel: 'Confirm Route', placeId: 'ajesa-st', radius: 18, checkpoint: true },
      ],
    },
    {
      id: 'campaign_secure_route',
      title: 'Abuja Rising 3: Secure the Aminu Kano Route',
      category: 'politician',
      objectiveType: 'escort',
      targetPlaceId: 'aminu-kano',
      rewardNaira: 14000,
      cloutDelta: 28,
      heatDelta: -8,
      isCustom: false,
      completedCount: 0,
      campaignId: 'abuja-rising',
      campaignOrder: 3,
      requiresMissionId: 'campaign_street_network',
      objectives: [
        { id: 'campaign_secure_route_board', kind: 'enter_vehicle', label: 'Take the marked security vehicle', placeId: 'estate-road', radius: 14, checkpoint: true },
        { id: 'campaign_secure_route_drive', kind: 'reach_location', label: 'Escort the route to Aminu Kano Crescent', placeId: 'aminu-kano', radius: 24, requireInVehicle: true, checkpoint: true },
        { id: 'campaign_secure_route_finish', kind: 'interact_objective', label: 'Report the route secure at Aminu Kano', actionLabel: 'Report Secure', placeId: 'aminu-kano', radius: 18, checkpoint: true },
      ],
    },
    {
      id: 'campaign_night_drop',
      title: 'Abuja Rising 4: Night Drop',
      category: 'cartel',
      objectiveType: 'delivery',
      targetPlaceId: 'dokolo-close',
      rewardNaira: 21000,
      cloutDelta: 32,
      heatDelta: 12,
      isCustom: false,
      completedCount: 0,
      campaignId: 'abuja-rising',
      campaignOrder: 4,
      requiresMissionId: 'campaign_secure_route',
      objectives: [
        { id: 'campaign_night_drop_pickup', kind: 'collect_item', label: 'Collect the sealed night package at Abuja Estate Plaza', actionLabel: 'Collect Package', placeId: 'estate-plaza', radius: 14, itemId: 'campaign_night_package', itemLabel: 'Sealed Night Package', checkpoint: true },
        { id: 'campaign_night_drop_route', kind: 'reach_location', label: 'Transport the package to Dokolo Close', placeId: 'dokolo-close', radius: 22, requireInVehicle: true, checkpoint: true },
        { id: 'campaign_night_drop_handoff', kind: 'deliver_item', label: 'Complete the night handoff on Dokolo Close', actionLabel: 'Complete Handoff', placeId: 'dokolo-close', radius: 18, itemId: 'campaign_night_package', itemLabel: 'Sealed Night Package', checkpoint: true },
      ],
    },
    {
      id: 'campaign_headliner',
      title: 'Abuja Rising 5: Own the Spotlight',
      category: 'celebrity',
      objectiveType: 'rally-show',
      targetPlaceId: 'kashim-way',
      rewardNaira: 30000,
      cloutDelta: 75,
      heatDelta: 0,
      isCustom: false,
      completedCount: 0,
      campaignId: 'abuja-rising',
      campaignOrder: 5,
      requiresMissionId: 'campaign_night_drop',
      objectives: [
        { id: 'campaign_headliner_arrive', kind: 'reach_location', label: 'Travel to the Club Cubana VIP stage on Kashim Way', placeId: 'kashim-way', radius: 22, checkpoint: true },
        { id: 'campaign_headliner_perform', kind: 'stage_perform', label: 'Finish your headline set and claim the city', actionLabel: 'Perform Headline Set', placeId: 'kashim-way', radius: 18, checkpoint: true },
      ],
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
    missions: [...seededFactionMissions(), ...campaignMissions()],
    activeMissionId: null,
    activeProgress: null,
    paidRunIds: [],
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

  const navForStep = (mission: MissionSpec, step: MissionObjectiveStep) => {
    const dest = MISSION_DESTINATIONS[step.placeId] ?? MISSION_DESTINATIONS[mission.targetPlaceId];
    const mode: 'walk' | 'drive' =
      step.requireInVehicle || step.kind === 'enter_vehicle' || step.kind === 'formation' || step.kind === 'escort_convoy' || step.kind === 'park_in_bay'
        ? 'drive'
        : 'walk';
    env.onStartMissionNav?.(dest, `${mission.title} — ${step.label}`, mode);
  };

  const finalizeMission = (
    mission: MissionSpec,
    runId: string,
  ): { ok: true; mission: MissionSpec; payout: number } | { ok: false; reason: 'already_paid' | 'credit_failed'; message: string } => {
    if (state.paidRunIds.includes(runId)) {
      return { ok: false, reason: 'already_paid', message: 'This mission run has already been paid.' };
    }
    const dest = MISSION_DESTINATIONS[mission.targetPlaceId];
    const credit = env.creditWallet(
      `mission_${mission.id}_${runId}`,
      `${state.crew.name} Ops`,
      `Mission Payout: ${mission.title}`,
      mission.rewardNaira,
    );
    if (!credit.ok) return { ok: false, reason: 'credit_failed', message: credit.message };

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

    const updatedPaid = [...state.paidRunIds.slice(-49), runId];
    commit({
      ...state,
      activeMissionId: null,
      activeProgress: null,
      paidRunIds: updatedPaid,
      missions: state.missions.map((m) =>
        m.id === mission.id ? { ...m, completedCount: m.completedCount + 1 } : m,
      ),
    });
    env.onClearMissionNav?.();
    return { ok: true, mission, payout: mission.rewardNaira };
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
    currentObjective(): { step: MissionObjectiveStep; index: number; total: number; dest: MissionDestination } | null {
      const mission = this.activeMission();
      if (!mission || !state.activeProgress || mission.objectives.length === 0) return null;
      const idx = Math.max(0, Math.min(state.activeProgress.stepIndex, mission.objectives.length - 1));
      const step = mission.objectives[idx];
      const dest = MISSION_DESTINATIONS[step.placeId] ?? MISSION_DESTINATIONS[mission.targetPlaceId];
      return { step, index: idx, total: mission.objectives.length, dest };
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
      if (!name) return { ok: false, message: 'Enter a name for your new team member.' };
      const cost = input.cost ?? RECRUIT_COST;
      const pay = env.payFromWallet('crew_recruitment', 'Abuja Crew Recruitment', `Recruited ${name} (${input.role})`, cost);
      if (!pay.ok) return pay;

      const member: CrewMember = {
        id: nextId('mem'),
        name,
        role: input.role,
        skill: 75 + ((name.length * 7) % 21),
      };
      env.addClout(15, `Recruited ${name}`);
      commit({ ...state, crew: { ...state.crew, members: [...state.crew.members, member] } });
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
      if (!title) return { ok: false, message: 'Enter a title for your custom mission.' };
      const rewardNaira = Math.max(5000, Math.min(30000, Math.round(input.rewardNaira ?? 15000)));
      const heatDelta = input.category === 'cartel' || input.objectiveType === 'heist-kidnap' ? 20 : input.category === 'security' || input.category === 'politician' ? -5 : 0;
      const cloutDelta = Math.round(rewardNaira / 500);
      const id = nextId('cust');
      const objectives = buildObjectivesForCustomMission(id, input.objectiveType, input.targetPlaceId);

      const mission: MissionSpec = {
        id,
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
        objectives,
      };

      const startNow = input.autoStart !== false;
      const activeMissionId = startNow ? mission.id : state.activeMissionId;
      const activeProgress: ActiveMissionProgress | null = startNow
        ? { missionId: mission.id, runId: nextId('run'), stepIndex: 0, checkpointStepIndex: 0, carriedItem: null, convoyArrived: false }
        : state.activeProgress;
      commit({ ...state, missions: [mission, ...state.missions], activeMissionId, activeProgress });
      if (startNow && objectives[0]) navForStep(mission, objectives[0]);
      return { ok: true, mission };
    },

    startMission(missionId: string): { ok: true; mission: MissionSpec } | { ok: false; message: string } {
      const mission = state.missions.find((m) => m.id === missionId);
      if (!mission) return { ok: false, message: 'Mission not found.' };
      if (state.activeMissionId && state.activeMissionId !== missionId) return { ok: false, message: 'Finish or abort your active mission first.' };
      if (mission.requiresMissionId) {
        const prerequisite = state.missions.find((m) => m.id === mission.requiresMissionId);
        if (!prerequisite || prerequisite.completedCount < 1) {
          return { ok: false, message: 'Complete the previous Abuja Rising operation first.' };
        }
      }
      const progress: ActiveMissionProgress = {
        missionId: mission.id,
        runId: nextId('run'),
        stepIndex: 0,
        checkpointStepIndex: 0,
        carriedItem: null,
        convoyArrived: false,
      };
      commit({ ...state, activeMissionId: mission.id, activeProgress: progress });
      if (mission.objectives[0]) navForStep(mission, mission.objectives[0]);
      return { ok: true, mission };
    },

    cancelActiveMission() {
      if (!state.activeMissionId) return;
      commit({ ...state, activeMissionId: null, activeProgress: null });
      env.onClearMissionNav?.();
    },

    /**
     * Advances the active mission strictly in objective order from real game events.
     * Out-of-order attempts, missing items, or unparked convoy stops are rejected.
     */
    recordEvent(event: MissionGameEvent): MissionEventResult {
      const mission = this.activeMission();
      const prog = state.activeProgress;
      if (!mission || !prog || prog.missionId !== mission.id) {
        return { ok: false, reason: 'no_active_mission', message: 'No active mission.' };
      }
      const step = mission.objectives[prog.stepIndex];
      if (!step) {
        return { ok: false, reason: 'no_active_mission', message: 'No remaining objective.' };
      }
      const dest = MISSION_DESTINATIONS[step.placeId] ?? MISSION_DESTINATIONS[mission.targetPlaceId];
      let nextCarriedItem = prog.carriedItem;
      let nextConvoyArrived = prog.convoyArrived;

      if (event.type === 'enter_vehicle') {
        if (step.kind !== 'enter_vehicle') {
          return { ok: true, advanced: false, completed: false, stepIndex: prog.stepIndex };
        }
      } else if (event.type === 'formation_ready') {
        if (step.kind !== 'formation') {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (!event.inVehicle) {
          return { ok: false, reason: 'vehicle_required', message: 'Pull into formation in your escort vehicle.' };
        }
        if (event.districtId !== dest.districtId) {
          return { ok: false, reason: 'wrong_district', message: `Head to ${dest.label} first.` };
        }
        if (Math.hypot(event.x - dest.x, event.z - dest.z) > step.radius) {
          return { ok: false, reason: 'too_far', message: `Pull within ${step.radius}m of the Candidate's car.` };
        }
      } else if (event.type === 'convoy_arrived') {
        if (step.kind !== 'escort_convoy') {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (event.districtId !== dest.districtId) {
          return { ok: false, reason: 'wrong_district', message: `Escort the Candidate to ${dest.label}.` };
        }
        nextConvoyArrived = true;
      } else if (event.type === 'park_in_bay') {
        if (step.kind !== 'park_in_bay') {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (!prog.convoyArrived) {
          return { ok: false, reason: 'convoy_not_arrived', message: "Wait for the Candidate's vehicle to arrive first." };
        }
        if (!event.inVehicle) {
          return { ok: false, reason: 'vehicle_required', message: 'Park your escort vehicle inside the marked bay.' };
        }
        if (event.districtId !== dest.districtId) {
          return { ok: false, reason: 'wrong_district', message: `Park at ${dest.label}.` };
        }
        if (Math.hypot(event.x - dest.x, event.z - dest.z) > step.radius) {
          return { ok: false, reason: 'too_far', message: `Pull into the marked escort bay at ${dest.label}.` };
        }
        if (Math.abs(event.speed) > 0.8) {
          return { ok: false, reason: 'must_stop', message: 'Come to a complete stop inside the escort bay.' };
        }
      } else if (event.type === 'position') {
        if (step.kind !== 'reach_location') {
          return { ok: true, advanced: false, completed: false, stepIndex: prog.stepIndex };
        }
        if (event.districtId !== dest.districtId || Math.hypot(event.x - dest.x, event.z - dest.z) > step.radius) {
          return { ok: true, advanced: false, completed: false, stepIndex: prog.stepIndex };
        }
        if (step.requireInVehicle && !event.inVehicle) {
          return { ok: false, reason: 'vehicle_required', message: `Drive a vehicle to ${dest.label}.` };
        }
      } else if (event.type === 'stage_complete') {
        if (event.objectiveId && event.objectiveId !== step.id) {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (step.kind !== 'stage_perform') {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (event.districtId !== dest.districtId) {
          return { ok: false, reason: 'wrong_district', message: `Head to ${dest.label} first.` };
        }
        if (Math.hypot(event.x - dest.x, event.z - dest.z) > step.radius) {
          return { ok: false, reason: 'too_far', message: `Take the stage at ${dest.label}.` };
        }
      } else if (event.type === 'interact') {
        if (event.objectiveId && event.objectiveId !== step.id) {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (step.kind !== 'interact_objective' && step.kind !== 'collect_item' && step.kind !== 'deliver_item') {
          return { ok: false, reason: 'step_locked', message: `Complete current objective first: ${step.label}` };
        }
        if (event.districtId !== dest.districtId) {
          return { ok: false, reason: 'wrong_district', message: `Head to ${dest.label} first.` };
        }
        if (Math.hypot(event.x - dest.x, event.z - dest.z) > step.radius) {
          return { ok: false, reason: 'too_far', message: `Move within ${step.radius}m of ${dest.label}.` };
        }
        if (step.kind === 'collect_item' && step.itemId) {
          nextCarriedItem = { id: step.itemId, label: step.itemLabel ?? 'Mission Item' };
        } else if (step.kind === 'deliver_item' && step.itemId) {
          if (!prog.carriedItem || prog.carriedItem.id !== step.itemId) {
            return { ok: false, reason: 'missing_item', message: `Collect ${step.itemLabel ?? 'the mission item'} first.` };
          }
          nextCarriedItem = null;
        }
      }

      const nextIndex = prog.stepIndex + 1;
      if (nextIndex >= mission.objectives.length) {
        const fin = finalizeMission(mission, prog.runId);
        if (!fin.ok) return { ok: false, reason: fin.reason, message: fin.message };
        return {
          ok: true,
          advanced: true,
          completed: true,
          stepIndex: nextIndex,
          payout: fin.payout,
          message: `Operation Complete! +₦${fin.payout.toLocaleString()} paid to Wallet.`,
        };
      }

      const nextStep = mission.objectives[nextIndex];
      const nextCheckpoint = nextStep.checkpoint ? nextIndex : prog.checkpointStepIndex;
      commit({
        ...state,
        activeProgress: {
          ...prog,
          stepIndex: nextIndex,
          checkpointStepIndex: nextCheckpoint,
          carriedItem: nextCarriedItem,
          convoyArrived: nextConvoyArrived,
        },
      });
      navForStep(mission, nextStep);
      return {
        ok: true,
        advanced: true,
        completed: false,
        stepIndex: nextIndex,
        message: `Next objective: ${nextStep.label}`,
      };
    },

    /**
     * Completes the active mission ONLY after all required objectives are verified.
     * Legacy `withTeamExecute` bypass is closed for any mission that has required objectives.
     */
    completeActiveMission(
      opts?: { x?: number; z?: number; districtId?: string; withTeamExecute?: boolean },
    ): { ok: true; mission: MissionSpec; payout: number } | { ok: false; message: string } {
      const mission = this.activeMission();
      const prog = state.activeProgress;
      if (!mission || !prog) {
        return { ok: false, message: 'No active mission to complete.' };
      }

      const lastIdx = mission.objectives.length - 1;
      if (prog.stepIndex < lastIdx) {
        const cur = mission.objectives[prog.stepIndex];
        return { ok: false, message: `Complete current objective first: ${cur?.label ?? 'prior step'}` };
      }
      const finalStep = mission.objectives[lastIdx];
      if (finalStep?.kind === 'park_in_bay' && !prog.convoyArrived) {
        return { ok: false, message: "Wait for the Candidate's convoy to arrive and park in the escort bay." };
      }
      if (finalStep?.kind === 'deliver_item' && finalStep.itemId && prog.carriedItem?.id !== finalStep.itemId) {
        return { ok: false, message: `Collect ${finalStep.itemLabel ?? 'the mission item'} before delivering.` };
      }
      const dest = MISSION_DESTINATIONS[finalStep?.placeId ?? mission.targetPlaceId];
      if (opts?.districtId && opts.districtId !== dest.districtId) {
        return { ok: false, message: `Head to ${dest.label} first.` };
      }
      if (
        typeof opts?.x === 'number' &&
        typeof opts?.z === 'number' &&
        Math.hypot(opts.x - dest.x, opts.z - dest.z) > (finalStep?.radius ?? 18)
      ) {
        return {
          ok: false,
          message: `Head to ${dest.label} (within ${finalStep?.radius ?? 18}m) to complete the objective.`,
        };
      }

      const fin = finalizeMission(mission, prog.runId);
      if (!fin.ok) return { ok: false, message: fin.message };
      return fin;
    },

    snapshot(): {
      crew: PlayerCrew;
      customMissions: MissionSpec[];
      completedCounts: Record<string, number>;
      activeMissionId: string | null;
      activeProgress: ActiveMissionProgress | null;
      paidRunIds: string[];
    } {
      const completedCounts: Record<string, number> = {};
      for (const m of state.missions) {
        if (!m.isCustom && m.completedCount > 0) completedCounts[m.id] = m.completedCount;
      }
      return {
        crew: JSON.parse(JSON.stringify(state.crew)) as PlayerCrew,
        customMissions: JSON.parse(JSON.stringify(state.missions.filter((m) => m.isCustom))) as MissionSpec[],
        completedCounts,
        activeMissionId: state.activeMissionId,
        activeProgress: state.activeProgress ? { ...state.activeProgress } : null,
        paidRunIds: [...state.paidRunIds],
      };
    },

    hydrate(saved: unknown) {
      const s = saved as {
        crew?: PlayerCrew;
        customMissions?: MissionSpec[];
        completedCounts?: Record<string, number>;
        activeMissionId?: string | null;
        activeProgress?: Partial<ActiveMissionProgress> | null;
        paidRunIds?: string[];
      } | null | undefined;
      if (!s || typeof s !== 'object') return;
      const crew = s.crew && typeof s.crew === 'object' && Array.isArray(s.crew.members) ? s.crew : defaultCrew();
      const customRaw = Array.isArray(s.customMissions) ? s.customMissions : [];
      const custom: MissionSpec[] = customRaw.map((m) => ({
        ...m,
        objectives:
          Array.isArray(m.objectives) && m.objectives.length > 0
            ? m.objectives
            : buildObjectivesForCustomMission(m.id, m.objectiveType, m.targetPlaceId),
      }));
      const counts = s.completedCounts && typeof s.completedCounts === 'object' ? s.completedCounts : {};
      const seeded = [...seededFactionMissions(), ...campaignMissions()].map((m) => {
        const n = counts[m.id];
        return typeof n === 'number' && Number.isInteger(n) && n > 0 ? { ...m, completedCount: n } : m;
      });
      const allMissions = [...custom, ...seeded];
      const paidRunIds = Array.isArray(s.paidRunIds)
        ? s.paidRunIds.filter((id): id is string => typeof id === 'string').slice(-50)
        : [];
      const activeMissionId =
        typeof s.activeMissionId === 'string' && allMissions.some((m) => m.id === s.activeMissionId)
          ? s.activeMissionId
          : null;

      let activeProgress: ActiveMissionProgress | null = null;
      if (activeMissionId) {
        const active = allMissions.find((m) => m.id === activeMissionId)!;
        const rawP = s.activeProgress;
        if (rawP && rawP.missionId === activeMissionId && (!rawP.runId || !paidRunIds.includes(rawP.runId))) {
          const maxIdx = Math.max(0, active.objectives.length - 1);
          const savedStepIdx = Math.max(0, Math.min(Math.floor(rawP.stepIndex ?? 0), maxIdx));
          const savedCpIdx = Math.max(0, Math.min(Math.floor(rawP.checkpointStepIndex ?? 0), savedStepIdx));
          const savedStep = active.objectives[savedStepIdx];
          const safeIndex = savedStep && savedStep.checkpoint === false ? savedCpIdx : savedStepIdx;
          const carriedItem =
            rawP.carriedItem && typeof rawP.carriedItem.id === 'string'
              ? { id: rawP.carriedItem.id, label: String(rawP.carriedItem.label ?? 'Mission Item') }
              : null;
          activeProgress = {
            missionId: activeMissionId,
            runId: typeof rawP.runId === 'string' && rawP.runId ? rawP.runId : nextId('run'),
            stepIndex: safeIndex,
            checkpointStepIndex: savedCpIdx,
            carriedItem,
            convoyArrived: Boolean(rawP.convoyArrived && safeIndex === savedStepIdx),
          };
        } else if (!rawP) {
          activeProgress = {
            missionId: activeMissionId,
            runId: nextId('run'),
            stepIndex: 0,
            checkpointStepIndex: 0,
            carriedItem: null,
            convoyArrived: false,
          };
        }
      }

      commit({
        crew,
        missions: allMissions,
        activeMissionId: activeProgress ? activeMissionId : null,
        activeProgress,
        paidRunIds,
      });

      if (activeProgress) {
        const active = allMissions.find((m) => m.id === activeProgress!.missionId);
        const step = active?.objectives[activeProgress.stepIndex];
        if (active && step) navForStep(active, step);
      } else {
        env.onClearMissionNav?.();
      }
    },

    reset() {
      env.onClearMissionNav?.();
      commit(initialMissionsState());
    },
  };
}
