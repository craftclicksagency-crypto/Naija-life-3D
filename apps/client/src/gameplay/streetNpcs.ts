import { districtById } from '@naija-life/shared';
import { streetPoint, streetYaw } from '../world/streetlife/layout';
import { PARKING_AISLES, dynamicPlacementList } from '../world/vehicles/vehiclePlacements';
import { fleetSpecOf } from '../world/vehicles/fleet';
import { carMotion } from './vehicleDriving';
import { BOUNDS, D, ROAD_GRAPH, onLayer } from '../world/wuse2/wuse2Data';
import { routeBetween } from '../world/wuse2/geo/routing';
import { distToRing } from '../world/wuse2/geo/streetFurniture';
import { wuse2PlaceSites } from '../world/wuse2/wuse2Places';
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
  let curS = from.s;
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

/** Builds the Abuja Estate active street NPCs (Amina, Zainab, + small group near the shops). */
export function buildEstateNpcSpecs(): NpcSpec[] {
  const mamaAnchor = streetPoint(-24.0, LEFT_WALK_U, 0);
  const plazaAnchor = streetPoint(24.0, RIGHT_WALK_U, 0);

  return [
    // 1. Amina: starts near her classic Estate sidewalk spot, browses Mama Chidi's, crosses at zebra crossing to greet Zainab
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
        { id: 'amina_mama_chidi', label: "Mama Chidi's Provisions", s: -22.2, u: -8.6, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 5.0 },
        { id: 'amina_greet_zainab', label: 'Shops sidewalk', s: 4.0, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI * 0.15, activity: 'greet_npc', pauseSec: 4.5 },
        { id: 'amina_estate_gate', label: 'No. 12 Estate Close', s: 8.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: -Math.PI * 0.4, activity: 'stroll_pause', pauseSec: 3.5 },
      ],
    ),

    // 2. Zainab: greets near the shops, walks through the parking aisle to check Iya Bisi's Kitchen, waits for a ride
    makeEstateNpc(
      {
        id: 'npc_estate_zainab',
        name: 'Zainab',
        assetId: 'woman_muslim',
        gender: 'female',
        skinTone: '#824d35',
        clothColor: '#542c78',
        walkSpeed: 1.82,
        startDelaySec: 2.0,
        greetingLine: 'Zainab: "Sannu! Iya Bisi\'s jollof smells amazing today."',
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
        assetId: 'business_mogul',
        gender: 'male',
        skinTone: '#6b3e26',
        clothColor: '#2c3e50',
        walkSpeed: 1.92,
        startDelaySec: 1.4,
        greetingLine: 'Chidi: "How far! Checking stock outside Mama Chidi\'s before my ride arrives."',
        missionZone: { placeIds: ['mama-chidi'], anchorX: mamaAnchor.x, anchorZ: mamaAnchor.z, maxRadius: 10 },
      },
      [
        { id: 'chidi_mama_chidi', label: "Mama Chidi's window", s: -26.2, u: -8.6, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 4.8 },
        { id: 'chidi_mid_walk', label: 'Estate sidewalk', s: -11.5, u: LEFT_WALK_U, zone: 'left', faceOffsetYaw: Math.PI * 0.45, activity: 'stroll_pause', pauseSec: 3.2 },
        { id: 'chidi_wait_ride', label: 'Left kerbside pickup', s: -2.0, u: -7.6, zone: 'left', faceOffsetYaw: Math.PI * 0.5, activity: 'wait_ride', pauseSec: 5.8 },
      ],
    ),

    // 4. Tunde: near Iya Bisi's Kitchen and Estate Plaza arcade
    makeEstateNpc(
      {
        id: 'npc_estate_tunde',
        name: 'Tunde',
        assetId: 'politician_agbada',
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
        assetId: 'musician_star',
        gender: 'male',
        skinTone: '#70412b',
        clothColor: '#2b5876',
        walkSpeed: 1.95,
        startDelaySec: 4.0,
        greetingLine: 'Sadiq: "Respect! Just waiting on a cab to Wuse II for a studio session."',
      },
      [
        { id: 'sadiq_south_wait', label: 'South shops kerbside', s: -8.0, u: 4.6, zone: 'right', faceOffsetYaw: -Math.PI * 0.5, activity: 'wait_ride', pauseSec: 5.4 },
        { id: 'sadiq_mama_chidi', label: "Mama Chidi's Provisions", s: -21.2, u: -8.5, zone: 'left', faceOffsetYaw: -Math.PI * 0.5, activity: 'browse_shop', pauseSec: 4.5 },
        { id: 'sadiq_south_stroll', label: 'South commercial walk', s: -2.5, u: RIGHT_WALK_U, zone: 'right', faceOffsetYaw: Math.PI * 0.5, activity: 'stroll_pause', pauseSec: 3.6 },
      ],
    ),
  ];
}

// ---------------------------------------------------------------------------
// Wuse II sidewalk + designated-crossing path builder (reusing ROAD_GRAPH & POIs)
// ---------------------------------------------------------------------------

function isClearOfWuse2Buildings(x: number, z: number, margin = 0.7): boolean {
  if (x < BOUNDS.min[0] + 10 || x > BOUNDS.max[0] - 10 || z < BOUNDS.min[1] + 10 || z > BOUNDS.max[1] - 10) {
    return false;
  }
  for (const b of D.buildings) {
    if (distToRing([x, z], b.footprint) < margin) return false;
  }
  return true;
}

function pickWuse2Sidewalk(bx: number, bz: number): [number, number] {
  if (onLayer('sidewalk', bx, bz) && isClearOfWuse2Buildings(bx, bz)) return [bx, bz];
  if (!onLayer('asphalt', bx, bz) && isClearOfWuse2Buildings(bx, bz)) return [bx, bz];
  for (let rad = 1.2; rad <= 12; rad += 1.2) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = bx + Math.cos(a) * rad;
      const z = bz + Math.sin(a) * rad;
      if (onLayer('sidewalk', x, z) && isClearOfWuse2Buildings(x, z)) return [x, z];
    }
  }
  for (let rad = 1.5; rad <= 14; rad += 1.5) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = bx + Math.cos(a) * rad;
      const z = bz + Math.sin(a) * rad;
      if (!onLayer('asphalt', x, z) && isClearOfWuse2Buildings(x, z)) return [x, z];
    }
  }
  return [bx, bz];
}

/**
 * Builds a sidewalk-hugging pedestrian path between two Wuse II points using the verified
 * OSM ROAD_GRAPH walking route, offsetting onto sidewalks and inserting designated crossings
 * whenever switching sides of a street.
 */
function buildWuse2Leg(from: NpcStop, to: NpcStop): NpcWaypoint[] {
  const route = routeBetween(ROAD_GRAPH, from.x, from.z, to.x, to.z, 'walk', 45);
  if (!route || route.points.length < 2) {
    // Short local sidewalk connection
    return [{ x: to.x, z: to.z }];
  }

  const out: NpcWaypoint[] = [];
  let currentSide: 1 | -1 | 0 = 0;

  for (let i = 0; i < route.points.length - 1; i++) {
    const a = route.points[i];
    const b = route.points[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.4) continue;

    const edge = ROAD_GRAPH.edges[route.edgeAt[i]];
    const halfW = (edge?.widthM ?? 7) * 0.5;
    // Right-hand perpendicular
    const rx = -dz / len;
    const rz = dx / len;

    // Decide preferred sidewalk side from start point on first segment
    if (currentSide === 0) {
      const sideDot = (from.x - a[0]) * rx + (from.z - a[1]) * rz;
      currentSide = sideDot >= 0 ? 1 : -1;
    }

    const pickOffsetPoint = (px: number, pz: number, side: 1 | -1): [number, number] | null => {
      for (const extra of [1.4, 1.9, 1.0, 2.4]) {
        const off = halfW + extra;
        const cx = px + rx * side * off;
        const cz = pz + rz * side * off;
        if (!onLayer('asphalt', cx, cz) && isClearOfWuse2Buildings(cx, cz, 0.6)) {
          return [cx, cz];
        }
      }
      return null;
    };

    const segSteps = Math.max(1, Math.ceil(len / 8));
    for (let s = 0; s <= segSteps; s++) {
      const t = s / segSteps;
      const mx = a[0] + dx * t;
      const mz = a[1] + dz * t;
      let pt = pickOffsetPoint(mx, mz, currentSide);
      if (!pt) {
        const otherSide: 1 | -1 = currentSide === 1 ? -1 : 1;
        const alt = pickOffsetPoint(mx, mz, otherSide);
        if (alt) {
          // Insert a designated perpendicular crossing to the opposite sidewalk
          const prev = out[out.length - 1];
          if (prev) prev.crossingEntry = true;
          out.push({ x: alt[0], z: alt[1], isCrossing: true });
          currentSide = otherSide;
          continue;
        }
      }
      if (pt) {
        const prev = out[out.length - 1];
        if (!prev || Math.hypot(pt[0] - prev.x, pt[1] - prev.z) > 1.2) {
          out.push({ x: pt[0], z: pt[1] });
        }
      }
    }
  }

  // If the final sidewalk point is across asphalt from `to`, mark the final crossing cleanly
  const last = out[out.length - 1];
  if (last) {
    const midX = (last.x + to.x) * 0.5;
    const midZ = (last.z + to.z) * 0.5;
    if (onLayer('asphalt', midX, midZ)) {
      last.crossingEntry = true;
      out.push({ x: to.x, z: to.z, isCrossing: true });
    } else {
      out.push({ x: to.x, z: to.z });
    }
  } else {
    out.push({ x: to.x, z: to.z });
  }

  return out;
}

/** Builds active street NPCs in Wuse II using real POIs, sidewalks, and OSM road-graph routing. */
export function buildWuse2NpcSpecs(): NpcSpec[] {
  const spawn = districtById('wuse-2')!.spawns[0];
  const sites = wuse2PlaceSites();
  const siteOf = (id: string) => sites.find((s) => s.placeId === id);

  const [spawnEastX, spawnEastZ] = pickWuse2Sidewalk(spawn.x + 4.5, spawn.z - 3.5);
  const [spawnWestX, spawnWestZ] = pickWuse2Sidewalk(spawn.x - 5.2, spawn.z - 7.0);
  const [spawnNorthX, spawnNorthZ] = pickWuse2Sidewalk(spawn.x + 12.0, spawn.z - 16.0);
  const [spawnSouthX, spawnSouthZ] = pickWuse2Sidewalk(spawn.x - 10.0, spawn.z + 10.0);

  const kiosk = siteOf('w2-kiosk');
  const suya = siteOf('w2-suya');
  const pharmacy = siteOf('w2-pharmacy');
  const atm = siteOf('w2-atm');
  const taxi = siteOf('w2-taxi');

  const ptOr = (site: { x: number; z: number } | undefined, fx: number, fz: number): [number, number] =>
    site ? pickWuse2Sidewalk(site.x, site.z) : pickWuse2Sidewalk(fx, fz);

  const [kioskX, kioskZ] = ptOr(kiosk, spawn.x + 14, spawn.z - 12);
  const [suyaX, suyaZ] = ptOr(suya, spawn.x - 14, spawn.z - 14);
  const [pharmX, pharmZ] = ptOr(pharmacy, spawn.x + 22, spawn.z + 6);
  const [atmX, atmZ] = ptOr(atm, spawn.x - 18, spawn.z + 8);
  const [taxiX, taxiZ] = ptOr(taxi, spawn.x + 8, spawn.z - 4);

  const makeWuse2Npc = (
    base: Omit<NpcSpec, 'district' | 'stops' | 'legPaths'>,
    stops: NpcStop[],
  ): NpcSpec => ({
    ...base,
    district: 'wuse-2',
    stops,
    legPaths: stops.map((from, i) => buildWuse2Leg(from, stops[(i + 1) % stops.length])),
  });

  return [
    // 1. Hauwa: starts near spawn sidewalk, walks to Kiosk to browse, waits at Taxi Rank
    makeWuse2Npc(
      {
        id: 'npc_wuse2_hauwa',
        name: 'Hauwa',
        assetId: 'woman_muslim',
        gender: 'female',
        skinTone: undefined,
        clothColor: null,
        walkSpeed: 1.85,
        startDelaySec: 0.9,
        greetingLine: 'Hauwa: "Welcome to Wuse II! The kiosk and taxi rank are right along this walk."',
        missionZone: { placeIds: ['ajesa-st', 'dokolo-close'], anchorX: spawnEastX, anchorZ: spawnEastZ, maxRadius: 28 },
      },
      [
        { id: 'hauwa_spawn', label: 'Ajesa sidewalk', x: spawnEastX, z: spawnEastZ, faceYaw: -0.8, activity: 'stroll_pause', pauseSec: 2.8 },
        { id: 'hauwa_kiosk', label: 'Wuse II Kiosk', x: kioskX, z: kioskZ, faceYaw: 0.6, activity: 'browse_shop', pauseSec: 5.0 },
        { id: 'hauwa_taxi', label: 'Wuse II Taxi Rank', x: taxiX, z: taxiZ, faceYaw: -1.2, activity: 'wait_ride', pauseSec: 5.5 },
      ],
    ),

    // 2. Fatima: starts on opposite sidewalk, visits Suya stall and greets near Kiosk
    makeWuse2Npc(
      {
        id: 'npc_wuse2_fatima',
        name: 'Fatima',
        assetId: 'woman_muslim',
        gender: 'female',
        skinTone: '#a66949',
        clothColor: '#6f1d2f',
        walkSpeed: 1.82,
        startDelaySec: 2.1,
        greetingLine: 'Fatima: "Good afternoon! Best suya in Wuse II is just down this sidewalk."',
      },
      [
        { id: 'fatima_spawn', label: 'Wuse II sidewalk', x: spawnWestX, z: spawnWestZ, faceYaw: 0.7, activity: 'greet_npc', pauseSec: 3.4 },
        { id: 'fatima_suya', label: 'Suya Grill Stall', x: suyaX, z: suyaZ, faceYaw: -0.5, activity: 'browse_shop', pauseSec: 5.2 },
        { id: 'fatima_north', label: 'Wuse II promenade', x: spawnNorthX, z: spawnNorthZ, faceYaw: 1.1, activity: 'stroll_pause', pauseSec: 4.0 },
      ],
    ),

    // 3. Musa: walks between ATM and Pharmacy along sidewalks
    makeWuse2Npc(
      {
        id: 'npc_wuse2_musa',
        name: 'Musa',
        assetId: 'business_mogul',
        gender: 'male',
        skinTone: '#5c3324',
        clothColor: '#34495e',
        walkSpeed: 1.92,
        startDelaySec: 1.5,
        greetingLine: 'Musa: "Busy afternoon in Wuse II — stopping by the ATM and pharmacy."',
      },
      [
        { id: 'musa_atm', label: 'Wuse II ATM', x: atmX, z: atmZ, faceYaw: 0.4, activity: 'browse_shop', pauseSec: 4.8 },
        { id: 'musa_pharmacy', label: 'Wuse II Pharmacy', x: pharmX, z: pharmZ, faceYaw: -0.9, activity: 'browse_shop', pauseSec: 5.0 },
        { id: 'musa_south', label: 'South sidewalk', x: spawnSouthX, z: spawnSouthZ, faceYaw: 0.2, activity: 'stroll_pause', pauseSec: 3.6 },
      ],
    ),

    // 4. Ibrahim: waits for a ride at the Taxi Rank and strolls past the Pharmacy
    makeWuse2Npc(
      {
        id: 'npc_wuse2_ibrahim',
        name: 'Ibrahim',
        assetId: 'politician_agbada',
        gender: 'male',
        skinTone: '#6b3e26',
        clothColor: '#dfd8c8',
        walkSpeed: 1.88,
        startDelaySec: 3.2,
        greetingLine: 'Ibrahim: "Barka da rana! Waiting for a quick ride over to Aminu Kano."',
      },
      [
        { id: 'ibrahim_taxi', label: 'Wuse II Taxi Rank', x: taxiX, z: taxiZ, faceYaw: -1.0, activity: 'wait_ride', pauseSec: 5.6 },
        { id: 'ibrahim_pharmacy', label: 'Wuse II Pharmacy', x: pharmX, z: pharmZ, faceYaw: 0.5, activity: 'browse_shop', pauseSec: 4.5 },
        { id: 'ibrahim_spawn', label: 'Ajesa corner', x: spawnEastX, z: spawnEastZ, faceYaw: 1.4, activity: 'stroll_pause', pauseSec: 3.8 },
      ],
    ),

    // 5. Yusuf: strolls between Suya stall and Kiosk
    makeWuse2Npc(
      {
        id: 'npc_wuse2_yusuf',
        name: 'Yusuf',
        assetId: 'musician_star',
        gender: 'male',
        skinTone: '#7a4930',
        clothColor: '#2e6b5e',
        walkSpeed: 1.94,
        startDelaySec: 4.1,
        greetingLine: 'Yusuf: "Wuse II stays active! Catching a bite before heading to the studio."',
      },
      [
        { id: 'yusuf_suya', label: 'Suya Grill Stall', x: suyaX, z: suyaZ, faceYaw: 0.3, activity: 'check_menu', pauseSec: 4.8 },
        { id: 'yusuf_kiosk', label: 'Wuse II Kiosk', x: kioskX, z: kioskZ, faceYaw: -0.7, activity: 'browse_shop', pauseSec: 4.4 },
        { id: 'yusuf_west', label: 'West sidewalk', x: spawnWestX, z: spawnWestZ, faceYaw: 0.9, activity: 'stroll_pause', pauseSec: 3.5 },
      ],
    ),
  ];
}
