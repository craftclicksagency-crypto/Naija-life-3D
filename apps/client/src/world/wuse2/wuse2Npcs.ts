import { districtById } from '@naija-life/shared';
import { BOUNDS, D, ROAD_GRAPH, ROAD_META, nearBuilding, onLayer } from './wuse2Data';
import { routeBetween } from './geo/routing';
import { wuse2PlaceSites } from './wuse2Places';
import type { NpcSpec, NpcStop, NpcWaypoint } from '../../gameplay/streetNpcsCore';

function isClearOfWuse2Buildings(x: number, z: number, margin = 0.7): boolean {
  if (x < BOUNDS.min[0] + 10 || x > BOUNDS.max[0] - 10 || z < BOUNDS.min[1] + 10 || z > BOUNDS.max[1] - 10) {
    return false;
  }
  return !nearBuilding(x, z, margin);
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
    const rx = -dz / len;
    const rz = dx / len;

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
      const pt = pickOffsetPoint(mx, mz, currentSide);
      if (!pt) {
        const otherSide: 1 | -1 = currentSide === 1 ? -1 : 1;
        const alt = pickOffsetPoint(mx, mz, otherSide);
        if (alt) {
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

const prints = [
  ['Grace', '#116555', '#ffd662'], ['Adaeze', '#842256', '#ffcad4'],
  ['Esther', '#39266f', '#64f1cf'], ['Ngozi', '#ac3028', '#ffe69a'],
  ['Blessing', '#146fa4', '#f5faff'], ['Joy', '#ea9940', '#4a1636'],
  ['Chidinma', '#583390', '#f99f55'], ['Faith', '#087880', '#f8bece'],
  ['Ruth', '#b53168', '#ffdf55'], ['Mercy', '#213729', '#acde65'],
  ['Deborah', '#81221d', '#82deed'], ['Amaka', '#b283db', '#301952'],
  ['Gloria', '#202335', '#f4ddba'], ['Ifeoma', '#e16b54', '#184253'],
  ['Mary', '#51823e', '#fff2bf'], ['Eunice', '#313582', '#ee76ad'],
  ['Miracle', '#efd6ae', '#782630'], ['Chiamaka', '#932882', '#7cecb9'],
  ['Rose', '#88cbc1', '#482758'], ['Victoria', '#502822', '#ffa459'],
] as const;

// Start on distinct sidewalks and continue to errands along the walking graph.
function ankaraWalkers(spawn: { x: number; z: number }, destinations: Omit<NpcStop, "id">[]): NpcSpec[] {
  const widths = new Map(ROAD_META.map(r => [r.osmId, r.widthM]));
  const candidates = [];
  for (const road of D.roads) {
    const width = widths.get(road.osmId);
    if (!width) continue;
    for (let j = 1; j < road.points.length; j++) {
      const [x, z] = road.points[j - 1];
      const [endX, endZ] = road.points[j];
      const length = Math.hypot(endX - x, endZ - z);
      const dx = (endX - x) / length, dz = (endZ - z) / length;
      for (let t = 10; t <= length - 10; t += 26) {
        for (const side of [-1, 1]) {
          const offset = side * (width / 2 + 2);
          const cx = x + dx * t - dz * offset, cz = z + dz * t + dx * offset;
          const distance = Math.hypot(cx - spawn.x, cz - spawn.z);
          if (distance > 25) candidates.push({ cx, cz, dx, dz, distance });
        }
      }
    }
  }
  const walkers: NpcSpec[] = [];
  for (const { cx, cz, dx, dz } of candidates.sort((a, b) => a.distance - b.distance)) {
    if (walkers.some(w => Math.hypot(w.stops[0].x - cx, w.stops[0].z - cz) < 22)) continue;
    const path = Array.from({ length: 17 }, (_, k) => ({ x: cx + dx * (k - 8), z: cz + dz * (k - 8) }));
    if (!path.every(p => onLayer('sidewalk', p.x, p.z) && !onLayer('asphalt', p.x, p.z))) continue;
    if (!path.every(p => isClearOfWuse2Buildings(p.x, p.z))) continue;
    const i = walkers.length;
    const [name, clothColor, accent] = prints[i];
    const id = 'npc_wuse2_' + name.toLowerCase();
    const stops: NpcStop[] = [path[0], path[16]].map((point, k) => ({
      ...point, id: id + '_' + k, label: 'Wuse II sidewalk', activity: 'stroll_pause',
      faceYaw: Math.atan2(dx, dz) + k * Math.PI, pauseSec: 2 + (i + k) % 4,
    }));
    const target = destinations[i % destinations.length];
    stops.push({ ...target, id: id + '_errand', pauseSec: target.pauseSec + (i % 4) });
    walkers.push({
      id, name, district: 'wuse-2', gender: 'female', assetId: 'ankara_elegance',
      clothColor, print: { accent, pattern: i % 5 },
      walkSpeed: 1.76 + (i % 6) * 0.04, startDelaySec: i * 0.27,
      greetingLine: name + ': ' + ['Good afternoon!', 'How far?', 'How is your day going?', 'Welcome to Wuse II!', 'Nice to meet you!'][i % 5],
      stops, legPaths: [[path[16]], buildWuse2Leg(stops[1], stops[2]), buildWuse2Leg(stops[2], stops[0])],
    });
    if (walkers.length === prints.length) break;
  }
  return walkers;
}

/** Builds active street NPCs in Wuse II using real POIs, sidewalks, and OSM road-graph routing. */
let npcSpecs: NpcSpec[] | null = null;
/** Worked out once (their state in play is kept elsewhere, gameplay/streetNpcsCore.ts). */
export const buildWuse2NpcSpecs = (): NpcSpec[] => (npcSpecs ??= planWuse2Npcs());
function planWuse2Npcs(): NpcSpec[] {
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
    makeWuse2Npc(
      {
        id: 'npc_wuse2_hauwa',
        name: 'Hauwa',
        assetId: 'woman_muslim',
        gender: 'female',
        skinTone: '#824d35',
        clothColor: '#6f1d2f',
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
    makeWuse2Npc(
      {
        id: 'npc_wuse2_chioma',
        name: 'Chioma',
        assetId: 'ankara_elegance',
        gender: 'female',
        clothColor: null,
        walkSpeed: 1.82,
        startDelaySec: 2.1,
        greetingLine: 'Chioma: "Good afternoon! Best suya in Wuse II is just down this sidewalk."',
      },
      [
        { id: 'chioma_spawn', label: 'Wuse II sidewalk', x: spawnWestX, z: spawnWestZ, faceYaw: 0.7, activity: 'greet_npc', pauseSec: 3.4 },
        { id: 'chioma_suya', label: 'Suya Grill Stall', x: suyaX, z: suyaZ, faceYaw: -0.5, activity: 'browse_shop', pauseSec: 5.2 },
        { id: 'chioma_north', label: 'Wuse II promenade', x: spawnNorthX, z: spawnNorthZ, faceYaw: 1.1, activity: 'stroll_pause', pauseSec: 4.0 },
      ],
    ),
    makeWuse2Npc(
      {
        id: 'npc_wuse2_musa',
        name: 'Musa',
        assetId: 'street_resident',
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
    makeWuse2Npc(
      {
        id: 'npc_wuse2_ibrahim',
        name: 'Ibrahim',
        assetId: 'street_resident',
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
    makeWuse2Npc(
      {
        id: 'npc_wuse2_yusuf',
        name: 'Yusuf',
        assetId: 'street_resident',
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
    ...ankaraWalkers(spawn, [
      { label: 'Taxi rank', x: taxiX, z: taxiZ, activity: 'wait_ride', faceYaw: -1.2, pauseSec: 13 },
      { label: 'Kiosk', x: kioskX, z: kioskZ, activity: 'browse_shop', faceYaw: 0.6, pauseSec: 6 },
      { label: 'Suya stall', x: suyaX, z: suyaZ, activity: 'check_menu', faceYaw: -0.5, pauseSec: 8 },
      { label: 'Pharmacy', x: pharmX, z: pharmZ, activity: 'browse_shop', faceYaw: -0.9, pauseSec: 9 },
      { label: 'ATM', x: atmX, z: atmZ, activity: 'stroll_pause', faceYaw: 0.4, pauseSec: 7 },
    ]),
  ];
}
