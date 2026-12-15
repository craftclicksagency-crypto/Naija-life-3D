import { MAMA_CHIDI, SHOP_STATIONS } from '../world/buildings/mamaChidi';
import { toStreet } from '../world/buildings/enterable';
import { streetPoint, streetYaw } from '../world/streetlife/layout';
import { PARKING_AISLES, dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { carMotion } from './vehicleDriving';
import type { NpcRuntime, NpcSpec, NpcStop, NpcWaypoint, VehicleObstacle } from './streetNpcsCore';

/** Designated pedestrian crossings along the Abuja Estate street (street-frame `s` metres). */
export const ESTATE_CROSSINGS = [-16.5, 24.0] as const;

const LEFT_WALK_U = -8.2;
const LEFT_KERB_U = -5.8;
const RIGHT_KERB_U = 3.2;
const RIGHT_WALK_U = 4.9;
const ARCADE_WALK_U = 14.8;

/** Live registry of active street NPCs (used by traffic yielding and dev diagnostics). */
export interface LiveNpcRecord {
  spec: NpcSpec;
  runtime: NpcRuntime;
  visible: boolean;
  animStride: number;
  greet: (playerX: number, playerZ: number) => void;
}

const liveNpcs = new Map<string, LiveNpcRecord>();

export function registerLiveNpc(rec: LiveNpcRecord): () => void {
  liveNpcs.set(rec.spec.id, rec);
  return () => {
    if (liveNpcs.get(rec.spec.id) === rec) liveNpcs.delete(rec.spec.id);
  };
}

/** Active pedestrians currently traversing a road crossing in `district` (so AI traffic yields). */
export function activeCrossingPedestrians(district: string): { id: string; x: number; z: number; speed: number }[] {
  const out: { id: string; x: number; z: number; speed: number }[] = [];
  for (const rec of liveNpcs.values()) {
    if (rec.spec.district !== district) continue;
    if (!rec.runtime.onCrossing) continue;
    out.push({
      id: rec.spec.id,
      x: rec.runtime.x,
      z: rec.runtime.z,
      speed: Math.hypot(rec.runtime.vx, rec.runtime.vz),
    });
  }
  return out;
}

/** Read-only snapshot of live street NPCs for diagnostics and automated playtests. */
export function getStreetNpcSnapshots() {
  return [...liveNpcs.values()].map(({ spec, runtime, visible, animStride }) => ({
    id: spec.id,
    name: spec.name,
    district: spec.district,
    assetId: spec.assetId,
    x: runtime.x,
    y: runtime.y,
    z: runtime.z,
    yaw: runtime.yaw,
    speed: Math.hypot(runtime.vx, runtime.vz),
    walkSpeed: spec.walkSpeed,
    phase: runtime.phase,
    animation: runtime.animation,
    stopId: spec.stops[runtime.stopIndex]?.id ?? null,
    stopLabel: spec.stops[runtime.stopIndex]?.label ?? null,
    destination: spec.stops[(runtime.stopIndex + 1) % spec.stops.length]?.label,
    activity: spec.stops[runtime.stopIndex]?.activity ?? null,
    onCrossing: runtime.onCrossing,
    visible,
    animStride,
  }));
}

/** Collects live moving and dynamic vehicles in `district` into `out` (reused to avoid GC). */
export function collectVehicleObstacles(district: string, out: VehicleObstacle[]): VehicleObstacle[] {
  out.length = 0;
  for (const p of dynamicPlacementList()) {
    if (!p.world || p.location !== district) continue;
    const spec = fleetSpecOf(p.type);
    if (!spec) continue;
    out.push({
      id: p.key,
      x: p.world.x,
      z: p.world.z,
      yaw: p.world.yaw,
      length: spec.collision.length,
      width: spec.collision.width,
      speed: carMotion(p.key)?.speed ?? 0,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Abuja Estate sidewalk + designated-crossing path builder
// ---------------------------------------------------------------------------

type EstateZone = 'left' | 'right' | 'arcade';
interface EstateStopDef {
  insideShop?: boolean;
  id: string;
  label: string;
  s: number;
  u: number;
  zone: EstateZone;
  faceOffsetYaw: number; // relative to streetYaw(s): 0 = -s, PI = +s, -PI/2 = -u (fence), +PI/2 = +u (road/arcade)
  activity: NpcStop['activity'];
  pauseSec: number;
}

function estateWp(s: number, u: number, opts?: { isCrossing?: boolean; crossingEntry?: boolean }): NpcWaypoint {
  const p = streetPoint(s, u, 0);
  return { x: p.x, z: p.z, ...opts };
}

function nearestCrossing(s0: number, s1: number): number {
  const mid = (s0 + s1) * 0.5;
  let best: number = ESTATE_CROSSINGS[0];
  let bestD = Infinity;
  for (const c of ESTATE_CROSSINGS) {
    const d = Math.abs(c - mid);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function nearestAisle(s: number): number {
  let best = PARKING_AISLES[0];
  let bestD = Infinity;
  for (const a of PARKING_AISLES) {
    const d = Math.abs(a - s);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

/**
 * Routes between two Abuja Estate sidewalk/arcade stops, strictly staying on sidewalks,
 * using `PARKING_AISLES` to pass the parked car row, and using `ESTATE_CROSSINGS` to cross the road.
 */
function buildEstateLeg(from: EstateStopDef, to: EstateStopDef): NpcWaypoint[] {
  const pts: NpcWaypoint[] = [];
  // Keep both approaches centred in the opening, clear of the open door leaf.
  const door = toStreet(MAMA_CHIDI, -MAMA_CHIDI.width / 2, 1.72);
  const passage = [estateWp(door.s, LEFT_WALK_U), estateWp(door.s, door.u), estateWp(door.s, door.u - 1.9)];
  if (from.insideShop) pts.push(...passage.slice().reverse());
  let curS = from.insideShop ? door.s : from.s;
  let curZone: EstateZone = from.zone;

  // 1. If starting on the commercial arcade, exit through the nearest parking aisle to right sidewalk
  if (curZone === 'arcade' && to.zone !== 'arcade') {
    const aisle = nearestAisle(curS);
    if (Math.abs(curS - aisle) > 0.6) pts.push(estateWp(aisle, ARCADE_WALK_U));
    pts.push(estateWp(aisle, RIGHT_WALK_U));
    curS = aisle;
    curZone = 'right';
  }

  // 2. If crossing between left and right sides of the street, route via a designated crossing
  const needCross = (curZone === 'left' && to.zone !== 'left') || (curZone !== 'left' && to.zone === 'left');
  if (needCross) {
    const crossS = nearestCrossing(curS, to.s);
    if (curZone === 'left') {
      pts.push(estateWp(crossS, LEFT_WALK_U));
      pts.push(estateWp(crossS, LEFT_KERB_U, { crossingEntry: true }));
      pts.push(estateWp(crossS, RIGHT_KERB_U, { isCrossing: true }));
      pts.push(estateWp(crossS, RIGHT_WALK_U));
      curS = crossS;
      curZone = 'right';
    } else {
      pts.push(estateWp(crossS, RIGHT_WALK_U));
      pts.push(estateWp(crossS, RIGHT_KERB_U, { crossingEntry: true }));
      pts.push(estateWp(crossS, LEFT_KERB_U, { isCrossing: true }));
      pts.push(estateWp(crossS, LEFT_WALK_U));
      curS = crossS;
      curZone = 'left';
    }
  }

  // 3. If entering the commercial arcade from the right sidewalk, walk through the nearest parking aisle
  if (curZone === 'right' && to.zone === 'arcade') {
    const aisle = nearestAisle(to.s);
    if (Math.abs(curS - aisle) > 0.6) pts.push(estateWp(aisle, RIGHT_WALK_U));
    pts.push(estateWp(aisle, ARCADE_WALK_U));
    curS = aisle;
    curZone = 'arcade';
  }

  // 4. Walk along the destination corridor to the stop (with intermediate points on long stretches so curvature stays on sidewalk)
  const corridorU = to.zone === 'left' ? LEFT_WALK_U : to.zone === 'right' ? RIGHT_WALK_U : ARCADE_WALK_U;
  const deltaS = to.s - curS;
  if (Math.abs(deltaS) > 12) {
    const steps = Math.ceil(Math.abs(deltaS) / 10);
    for (let i = 1; i < steps; i++) {
      pts.push(estateWp(curS + (deltaS * i) / steps, corridorU));
    }
  }
  if (to.insideShop) pts.push(...passage);
  pts.push(estateWp(to.s, to.u));
  return pts;
}

function makeEstateNpc(
  base: Omit<NpcSpec, 'district' | 'stops' | 'legPaths'>,
  stopDefs: EstateStopDef[],
): NpcSpec {
  const stops: NpcStop[] = stopDefs.map((d) => {
    const p = streetPoint(d.s, d.u, 0);
    return {
      id: d.id,
      label: d.label,
      x: p.x,
      z: p.z,
      faceYaw: streetYaw(d.s) + d.faceOffsetYaw,
      activity: d.activity,
      pauseSec: d.pauseSec,
    };
  });
  const legPaths = stopDefs.map((from, i) => buildEstateLeg(from, stopDefs[(i + 1) % stopDefs.length]));
  return { ...base, district: 'abuja-estate', stops, legPaths };
}

/** Builds the Abuja Estate active street NPCs (Amina, Funke, + small group near the shops). */
export function buildEstateNpcSpecs(): NpcSpec[] {
  const snacks = SHOP_STATIONS.shelves[0];
  const shopping = { ...toStreet(MAMA_CHIDI, snacks.x, snacks.z), insideShop: true };
  const mamaAnchor = streetPoint(-24.0, LEFT_WALK_U, 0);
  const plazaAnchor = streetPoint(24.0, RIGHT_WALK_U, 0);

  return [
    // Kayode, Mama Chidi's delivery runner (Young Hustler model): runs between the Close, No. 12 and the gate.
    makeEstateNpc(
      { id: 'npc_estate_kayode', name: 'Kayode', assetId: 'young_hustler', gender: 'male',
        walkSpeed: 2.0, startDelaySec: 1.6, greetingLine: "Kayode: Morning! Running deliveries for Mama Chidi. The hustle doesn't stop." },
      [
        { id: 'kayode_close', label: 'Estate Close sidewalk', s: -4.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 2 },
        { id: 'kayode_no12', label: 'No. 12 Estate Close', s: 8.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: -Math.PI / 2, activity: 'stroll_pause', pauseSec: 4 },
        { id: 'kayode_gate', label: 'Estate gate', s: 14, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
      ],
    ),
    // Nkechi, a young woman hustler (owner upload, 15 Dec 2026): sells recharge cards and chargers along the
    // plaza sidewalk, on the opposite side of the road from Kayode. (Not Ngozi: a Wuse II resident has that name.)
    makeEstateNpc(
      { id: 'npc_estate_nkechi', name: 'Nkechi', assetId: 'woman_hustler', gender: 'female',
        walkSpeed: 1.8, startDelaySec: 2.2, greetingLine: 'Nkechi: Recharge cards, chargers, earphones! I dey the plaza every day.' },
      [
        { id: 'nkechi_plaza', label: 'Plaza sidewalk', s: 22, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: -Math.PI / 2, activity: 'stroll_pause', pauseSec: 4 },
        { id: 'nkechi_close', label: 'Estate Close sidewalk', s: 6, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: -Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
        { id: 'nkechi_north', label: 'North shops', s: 36, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
      ],
    ),
    // Dayo, a young man in streetwear (the owner's Shadow model, 15 Dec 2026): walks the Estate Close sidewalk between
    // the shop end of the road and the Close. A personal name, because "Shadow" is the name of the playable look.
    makeEstateNpc(
      { id: 'npc_estate_dayo', name: 'Dayo', assetId: 'shadow_figure', gender: 'male',
        walkSpeed: 1.9, startDelaySec: 2.8, greetingLine: "Dayo: How far! Just going to buy credit at Mama Chidi's." },
      [
        { id: 'dayo_south', label: 'Estate Close sidewalk', s: -17, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
        { id: 'dayo_mid', label: 'Estate Close sidewalk', s: -8, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: -Math.PI / 2, activity: 'stroll_pause', pauseSec: 2 },
        { id: 'dayo_close', label: 'Estate Close', s: 2, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
      ],
    ),
    makeEstateNpc(
      { id: 'npc_estate_amara', name: 'Amara', assetId: 'amara', gender: 'female',
        walkSpeed: 1.72, startDelaySec: 0.4, greetingLine: 'Amara: Just picking up a few things!' },
      [
        { id: 'amara_close', label: 'Estate Close', s: 1.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: 0, activity: 'stroll_pause', pauseSec: 1.5 },
        { id: 'amara_shop', label: "Mama Chidi's Provisions", ...shopping, zone: 'left', faceOffsetYaw: -Math.PI / 2, activity: 'browse_shop', pauseSec: 5 },
        { id: 'amara_gate', label: 'Estate gate', s: 14, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI / 2, activity: 'stroll_pause', pauseSec: 3 },
      ],
    ),
    makeEstateNpc(
      { id: 'npc_estate_zara', name: 'Zara', assetId: 'zara', gender: 'female',
        walkSpeed: 1.84, startDelaySec: 1.2, greetingLine: 'Zara: Good afternoon! Waiting for my ride.' },
      [
        { id: 'zara_plaza', label: 'Plaza sidewalk', s: 17, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: 0, activity: 'stroll_pause', pauseSec: 2 },
        { id: 'zara_ride', label: 'Estate kerbside', s: -4, u: 4.6, zone: 'right', faceOffsetYaw: -Math.PI / 2, activity: 'wait_ride', pauseSec: 7 },
        { id: 'zara_shops', label: 'North shops', s: 31, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI / 2, activity: 'browse_shop', pauseSec: 4 },
      ],
    ),
    // 1. Amina: starts near her classic Estate sidewalk spot, browses Mama Chidi's, crosses at zebra crossing to greet Funke
    makeEstateNpc(
      {
        id: 'npc_estate_amina',
        name: 'Amina',
        assetId: 'woman_muslim',
        gender: 'female',
        skinTone: undefined,
        clothColor: null,
        walkSpeed: 1.85,
        startDelaySec: 0.8,
        greetingLine: 'Amina: "Good day! Heading to Mama Chidi\'s for fresh snacks."',
        missionZone: { placeIds: ['mama-chidi'], anchorX: mamaAnchor.x, anchorZ: mamaAnchor.z, maxRadius: 12 },
      },
      [
        { id: 'amina_home_walk', label: 'Estate Close sidewalk', s: -6.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI * 0.5, activity: 'stroll_pause', pauseSec: 2.2 },
        { id: 'amina_mama_chidi', label: "Mama Chidi's Provisions", ...shopping, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 5.0 },
        { id: 'amina_greet_zainab', label: 'Shops sidewalk', s: 4.0, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI * 0.15, activity: 'greet_npc', pauseSec: 4.5 },
        { id: 'amina_estate_gate', label: 'No. 12 Estate Close', s: 8.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: -Math.PI * 0.4, activity: 'stroll_pause', pauseSec: 3.5 },
      ],
    ),

    // 2. Funke (id kept from when she was Zainab): she wears the Christian variant, so a Yoruba name and greeting
    // rather than a Hausa one (Amina wears the Muslim variant). Greets near the shops, walks through the parking aisle to check Iya Bisi's Kitchen, waits for a ride
    makeEstateNpc(
      {
        id: 'npc_estate_zainab',
        name: 'Funke',
        assetId: 'woman_ankara',
        gender: 'female',
        skinTone: undefined,
        clothColor: null,
        walkSpeed: 1.82,
        startDelaySec: 2.0,
        greetingLine: 'Funke: "E kaasan! Iya Bisi\'s jollof smells amazing today."',
      },
      [
        { id: 'zainab_shops', label: 'Shops sidewalk', s: 4.5, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: -Math.PI * 0.7, activity: 'greet_npc', pauseSec: 3.8 },
        { id: 'zainab_iya_bisi', label: "Iya Bisi's Kitchen", s: 22.8, u: ARCADE_WALK_U, zone: 'arcade', faceOffsetYaw: Math.PI * 0.5, activity: 'check_menu', pauseSec: 5.5 },
        { id: 'zainab_ride_wait', label: 'Estate kerbside', s: 11.5, u: 4.5, zone: 'right', faceOffsetYaw: -Math.PI * 0.5, activity: 'wait_ride', pauseSec: 6.0 },
      ],
    ),

    // 3. Chidi: browses outside Mama Chidi's Provisions, strolls north, waits for a ride
    makeEstateNpc(
      {
        id: 'npc_estate_chidi',
        name: 'Chidi',
        assetId: 'street_resident',
        gender: 'male',
        skinTone: '#6b3e26',
        clothColor: '#2c3e50',
        walkSpeed: 1.92,
        startDelaySec: 1.4,
        greetingLine: 'Chidi: "How far! Checking stock inside Mama Chidi\'s before my ride arrives."',
        missionZone: { placeIds: ['mama-chidi'], anchorX: mamaAnchor.x, anchorZ: mamaAnchor.z, maxRadius: 10 },
      },
      [
        { id: 'chidi_mama_chidi', label: "Mama Chidi's snack shelf", ...shopping, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 4.8 },
        { id: 'chidi_mid_walk', label: 'Estate sidewalk', s: -11.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI * 0.45, activity: 'stroll_pause', pauseSec: 3.2 },
        { id: 'chidi_wait_ride', label: 'Left kerbside pickup', s: -2.0, u: -7.6, zone: 'left', faceOffsetYaw: Math.PI * 0.5, activity: 'wait_ride', pauseSec: 5.8 },
      ],
    ),

    // 4. Tunde: near Iya Bisi's Kitchen and Estate Plaza arcade
    makeEstateNpc(
      {
        id: 'npc_estate_tunde',
        name: 'Tunde',
        assetId: 'street_resident',
        gender: 'male',
        skinTone: '#5c3324',
        clothColor: '#d9d2c5',
        walkSpeed: 1.9,
        startDelaySec: 3.1,
        greetingLine: 'Tunde: "Welcome to Abuja Estate! Everything is moving smoothly at the plaza."',
        missionZone: { placeIds: ['estate-plaza', 'estate-road'], anchorX: plazaAnchor.x, anchorZ: plazaAnchor.z, maxRadius: 14 },
      },
      [
        { id: 'tunde_plaza_walk', label: 'Plaza sidewalk', s: 24.0, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: -Math.PI * 0.5, activity: 'stroll_pause', pauseSec: 3.4 },
        { id: 'tunde_iya_bisi', label: "Iya Bisi's Kitchen", s: 24.2, u: ARCADE_WALK_U, zone: 'arcade', faceOffsetYaw: Math.PI * 0.5, activity: 'check_menu', pauseSec: 5.2 },
        { id: 'tunde_north_shops', label: 'North shops sidewalk', s: 36.5, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI * 0.4, activity: 'browse_shop', pauseSec: 4.6 },
      ],
    ),

    // 5. Sadiq: near south commercial shops, crosses at Crossing 1 to browse Mama Chidi's
    makeEstateNpc(
      {
        id: 'npc_estate_sadiq',
        name: 'Sadiq',
        assetId: 'street_resident',
        gender: 'male',
        skinTone: '#70412b',
        clothColor: '#2b5876',
        walkSpeed: 1.95,
        startDelaySec: 8.0,
        greetingLine: 'Sadiq: "Respect! Just waiting on a cab to Wuse II for a studio session."',
      },
      [
        { id: 'sadiq_south_wait', label: 'South shops kerbside', s: -8.0, u: 4.6, zone: 'right', faceOffsetYaw: -Math.PI * 0.5, activity: 'wait_ride', pauseSec: 5.4 },
        { id: 'sadiq_mama_chidi', label: "Mama Chidi's Provisions", ...shopping, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 4.5 },
        { id: 'sadiq_south_stroll', label: 'South commercial walk', s: -2.5, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI * 0.5, activity: 'stroll_pause', pauseSec: 3.6 },
      ],
    ),
  ];
}

export function nearestNeighbour(district: string, x: number, z: number): string | null {
  let best = 3, name: string | null = null;
  for (const { visible, spec, runtime } of liveNpcs.values()) {
    if (!visible || spec.district !== district) continue;
    const distance = Math.hypot(runtime.x - x, runtime.z - z);
    if (distance < best) { best = distance; name = spec.name; }
  }
  return name;
}

export function greetNeighbour(district: string, name: string, x: number, z: number): boolean {
  for (const npc of liveNpcs.values()) {
    if (npc.visible && npc.spec.name === name && npc.spec.district === district &&
        Math.hypot(npc.runtime.x - x, npc.runtime.z - z) <= 3.5) {
      npc.greet(x, z);
      return true;
    }
  }
  return false;
}

/** Short walks along a single pavement, clear of driveways and road crossings. */
export function estatePromenade(assetId: NpcSpec['assetId'], name: string, gender: NpcSpec['gender'], walkSpeed: number, index: number) {
  const id = 'npc_estate_' + assetId;
  const left = index % 2 === 0;
  const start = [-12, 9, 3, -14, 22][index];
  const end = [13, 32, -18, 7, 5][index];
  return makeEstateNpc({
    id, name, gender, assetId, walkSpeed, startDelaySec: 0.55 * index,
    greetingLine: name + ': ' + (assetId === 'street_guy' ? 'Heading to the plaza with my board.' : 'Hello! See you around the estate!'),
  }, [start, end].map((s, i) => ({
    id: id + '_' + i, label: left ? 'Estate Close' : 'Shops sidewalk', s,
    u: (left ? LEFT_WALK_U : RIGHT_WALK_U) + (index % 3 - 1) * 0.45,
    zone: left ? 'left' : 'right', faceOffsetYaw: (left ? 1 : -1) * Math.PI / 2,
    activity: i ? 'greet_npc' : 'stroll_pause', pauseSec: 2 + index * 0.5,
  })));
}
