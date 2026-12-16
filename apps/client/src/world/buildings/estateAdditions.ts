import { HEIGHTS } from '../streetlife/layout.ts';
import { buildingColliders, interiorBox, isInside, type EnterableBuildingDef, type Fixture } from './enterable.ts';

/**
 * The owner's uploaded buildings (assets/models/buildings, Meshy AI Pro), standing as made on the
 * Estate street's extension past the original frontage (s 150 … 292). Nothing is cut out of them
 * and no door or gate is added: each model keeps its own proportions (one uniform scale) and its own
 * front door. "Enter" at that door takes the player to a furnished room inside the building's
 * footprint; "Exit" brings them back out to the same door. Pure data (no three.js, no React):
 * StreetContent (colliders), EstateBuildings (rendering), the interactables, the map and the tests use it.
 *
 * Street frame: s along the street, u across it (+u = right of travel). Each model faces +Z and is
 * centred on its footprint (tools/asset-pipeline/build-estate.mjs), so its front points at the street.
 */

export type Use = 'home' | 'shopping' | 'health' | 'work';

export interface EstateBuilding {
  id: string;
  name: string;
  use: Use;
  side: 'left' | 'right';
  /** Uniform scale of the upload (model units to metres). */
  k: number;
  /** Size in metres: along the street, across it, and tall. */
  frontage: number;
  depth: number;
  tall: number;
  /** Footprint in the street frame. */
  s0: number;
  s1: number;
  frontU: number;
  backU: number;
  /** Footprint centre (where the model's origin stands) and ground height under it. */
  s: number;
  centreU: number;
  baseY: number;
  /** The model's own front door, along s. */
  doorS: number;
  /** The furnished room inside the footprint (closed walls: it is reached through Enter). */
  room: EnterableBuildingDef;
  /** Where Enter is offered (pavement in front of the door) and where Exit puts the player inside. */
  outside: { s: number; u: number };
  inside: { s: number; u: number };
  /** Places-registry id of the counter inside (shops and health), see gameplay/services.ts. */
  placeId?: string;
  /** Counters with products (props/counter.glb), local to the room: x from the front wall inward, z along s. */
  counters: { x: number; z: number; turn: number }[];
}

/** Model extents in model units (build-estate-report.json, x = along the front, y = up, z = depth). */
const EXTENT: Record<string, [number, number, number]> = {
  clinic: [1.9013, 1.1774, 1.3149],
  market: [1.9044, 0.9756, 1.4627],
  supermarket: [1.9036, 0.8439, 1.6739],
  store: [1.8841, 1.1148, 1.0972],
  hospital: [1.9029, 1.2325, 1.1624],
  offices: [1.0099, 1.8997, 1.0067],
  villa: [1.9038, 1.1472, 1.5274],
  farmhouse: [1.8928, 0.8885, 1.7882],
  apartments: [1.9032, 0.999, 0.6071],
  'red-house': [1.2824, 0.7166, 1.8807],
  haven: [1.3463, 1.044, 1.8843],
  hearth: [1.7785, 1.2683, 1.8596],
};

/** Each model's own front door, as a fraction along its front from its -x end (measured on the renders). */
const DOOR: Record<string, number> = {
  clinic: 0.54, market: 0.46, supermarket: 0.5, store: 0.5, hospital: 0.5, offices: 0.5,
  villa: 0.26, farmhouse: 0.75, apartments: 0.48, 'red-house': 0.41, haven: 0.5, hearth: 0.22,
};

/** Front planes: homes stand back from the open left verge; shops keep the commercial frontage line. */
export const LEFT_FRONT_U = -14;
export const RIGHT_FRONT_U = 15.5;
/** Where the extension starts, and the gap between neighbours. */
export const EXTENSION_START = 154;
const GAP = 3;
const ROOM_HEIGHT = 3.32;

interface Spec { id: string; name: string; use: Use; k: number; placeId?: string }

function fixturesFor(use: Use, w: number, d: number): Fixture[] {
  // local x: front wall at -w/2 → back wall at +w/2; z along the street, -d/2 … d/2
  const hw = w / 2, hd = d / 2;
  switch (use) {
    case 'home':
      return [
        { id: 'sofa', solid: true, height: 0.9, rect: { x0: hw - 1.15, x1: hw - 0.2, z0: -Math.min(1.6, hd - 0.5), z1: Math.min(1.6, hd - 0.5) } },
        { id: 'cabinet', solid: true, height: 0.6, rect: { x0: -0.7, x1: 0.7, z0: hd - 0.7, z1: hd - 0.2 } },
      ];
    case 'shopping':
      // shelves along both side walls; the counters with products stand in the room (see counters)
      return [
        { id: 'shelves', solid: true, height: 2, rect: { x0: -hw + 0.9, x1: hw - 0.5, z0: -hd + 0.2, z1: -hd + 0.8 } },
        { id: 'shelves', solid: true, height: 2, rect: { x0: -hw + 0.9, x1: hw - 0.5, z0: hd - 0.8, z1: hd - 0.2 } },
      ];
    case 'health':
      return [
        { id: 'reception', solid: true, height: 1.05, rect: { x0: hw - 1.3, x1: hw - 0.6, z0: -1.3, z1: 1.3 } },
        { id: 'bench', solid: true, height: 0.9, rect: { x0: -0.6, x1: 0.6, z0: hd - 0.75, z1: hd - 0.2 } },
      ];
    case 'work':
      return [
        { id: 'reception', solid: true, height: 1.05, rect: { x0: hw - 1.3, x1: hw - 0.6, z0: -1.3, z1: 1.3 } },
        { id: 'bench', solid: true, height: 0.9, rect: { x0: -0.6, x1: 0.6, z0: -hd + 0.2, z1: -hd + 0.75 } },
      ];
  }
}

/** The counter prop with products (scaled to 1.9 × 1.05 × 0.75 m), in rows down a shop room. */
export const COUNTER_SIZE = { length: 1.9, depth: 0.75, height: 1.05 };
function countersFor(id: string, w: number, d: number): EstateBuilding['counters'] {
  if (id === 'supermarket') {
    // two aisles of counters across the room, plus the till counter by the back wall
    const out: EstateBuilding['counters'] = [];
    for (const x of [-0.6, 1.3]) for (const z of [-1.4, 1.4]) if (Math.abs(z) + 0.95 < d / 2 - 1.0) out.push({ x, z, turn: 0 });
    out.push({ x: w / 2 - 0.75, z: 0, turn: 0 });
    return out;
  }
  if (id === 'market' || id === 'store') return [{ x: w / 2 - 0.75, z: 0, turn: 0 }];
  return [];
}

function place(spec: Spec, side: 'left' | 'right', s0: number): EstateBuilding {
  const [ex, ey, ez] = EXTENT[spec.id];
  const frontage = ex * spec.k, depth = ez * spec.k, tall = ey * spec.k;
  const s1 = s0 + frontage;
  const dir = side === 'left' ? -1 : 1; // u direction into the building
  const frontU = side === 'left' ? LEFT_FRONT_U : RIGHT_FRONT_U;
  const backU = frontU + dir * depth;
  const centreU = (frontU + backU) / 2;
  const s = (s0 + s1) / 2;
  // The model's +x runs toward +s on the left side and toward -s on the right (it faces the street).
  const frac = DOOR[spec.id];
  const doorS = side === 'left' ? s0 + frac * frontage : s1 - frac * frontage;
  // The room: centred in the depth, kept well inside the walls, at the door where there is space.
  const roomW = Math.max(3, Math.min(depth * 0.55, 8));
  const roomL = Math.max(4, Math.min(frontage * 0.6, 10));
  const slack = Math.max(0, frontage / 2 - roomL / 2 - 1);
  const roomS = Math.min(s + slack, Math.max(s - slack, doorS));
  const baseY = side === 'left' ? HEIGHTS.sidewalkLeft : HEIGHTS.apron;
  const room: EnterableBuildingDef = {
    id: 'estate_' + spec.id,
    name: spec.name,
    anchor: { s: roomS, u: centreU },
    side,
    width: roomW,
    depth: roomL,
    height: ROOM_HEIGHT,
    wall: 0.16,
    ceiling: 3.12,
    openings: [],
    fixtures: fixturesFor(spec.use, roomW, roomL),
    interiorLoadRadius: 12,
  };
  // inside: 0.9 m in from the room's front wall (toward the street), at the room's middle
  const frontWallU = centreU - dir * roomW / 2;
  return {
    id: spec.id, name: spec.name, use: spec.use, side, k: spec.k,
    frontage, depth, tall, s0, s1, frontU, backU, s, centreU, baseY, doorS, room,
    outside: { s: doorS, u: frontU - dir * 1.3 },
    inside: { s: roomS, u: frontWallU + dir * 0.9 },
    placeId: spec.placeId,
    counters: countersFor(spec.id, roomW, roomL),
  };
}

function row(side: 'left' | 'right', specs: Spec[]): EstateBuilding[] {
  let s = EXTENSION_START + (side === 'left' ? 2 : 0);
  return specs.map((spec) => {
    const b = place(spec, side, s);
    s = b.s1 + GAP;
    return b;
  });
}

export const ESTATE_ADDITIONS: EstateBuilding[] = [
  ...row('right', [
    { id: 'clinic', name: 'Estate Clinic', use: 'health', k: 6.8, placeId: 'estate-clinic' },
    { id: 'market', name: 'Corner Market', use: 'shopping', k: 8.2, placeId: 'estate-market' },
    { id: 'supermarket', name: 'Estate Supermarket', use: 'shopping', k: 8.3, placeId: 'estate-supermarket' },
    { id: 'store', name: 'Estate Mini Mart', use: 'shopping', k: 5.4, placeId: 'estate-store' },
    { id: 'hospital', name: 'Estate General Hospital', use: 'health', k: 19.5, placeId: 'estate-hospital' },
    { id: 'offices', name: 'Capital Offices', use: 'work', k: 30 },
  ]),
  ...row('left', [
    { id: 'villa', name: 'Estate Villa', use: 'home', k: 8.7 },
    { id: 'farmhouse', name: 'Modern Farmhouse', use: 'home', k: 9 },
    { id: 'apartments', name: 'Tama Apartments', use: 'home', k: 9.5 },
    { id: 'red-house', name: 'Red House', use: 'home', k: 8.3 },
    { id: 'haven', name: 'Modern Haven', use: 'home', k: 7.2 },
    { id: 'hearth', name: 'Hearth House', use: 'home', k: 7.5 },
  ]),
];

/** End of the built extension; the playable street ends just past it (layout.ts PLAYABLE.sMax). */
export const EXTENSION_END = Math.max(...ESTATE_ADDITIONS.map((d) => d.s1));

export const additionById = (id: string) => ESTATE_ADDITIONS.find((d) => d.id === id) ?? null;

/** The building whose room contains a street-frame point, if any. */
export function roomAt(s: number, u: number): EstateBuilding | null {
  return ESTATE_ADDITIONS.find((d) => isInside(d.room, s, u, 0.2)) ?? null;
}

type ColliderBox = { s0: number; s1: number; u0: number; u1: number; h: number; label: string };

/**
 * Solid building: the footprint (inset 0.4 m so overhangs and porches are not walls in mid-air) as a
 * ring around the room, the room's own closed walls, and its furniture.
 */
export function estateCollision(def: EstateBuilding): { boxes: ColliderBox[]; rooms: ColliderBox[] } {
  const inset = 0.4;
  const fs0 = def.s0 + inset, fs1 = def.s1 - inset;
  const fu0 = Math.min(def.frontU, def.backU) + inset, fu1 = Math.max(def.frontU, def.backU) - inset;
  const r = interiorBox(def.room);
  const h = def.tall, label = def.name;
  const boxes: ColliderBox[] = [
    { s0: fs0, s1: r.s0, u0: fu0, u1: fu1, h, label },
    { s0: r.s1, s1: fs1, u0: fu0, u1: fu1, h, label },
    { s0: r.s0, s1: r.s1, u0: fu0, u1: r.u0, h, label },
    { s0: r.s0, s1: r.s1, u0: r.u1, u1: fu1, h, label },
    ...buildingColliders(def.room),
  ];
  // counters with products are solid too
  for (const c of def.counters) {
    const p = roomPoint(def, c.x, c.z);
    const hl = COUNTER_SIZE.length / 2, hd = COUNTER_SIZE.depth / 2;
    boxes.push({ s0: p.s - hl, s1: p.s + hl, u0: p.u - hd, u1: p.u + hd, h: COUNTER_SIZE.height, label: def.name + ' counter' });
  }
  return { boxes, rooms: [r] };
}

/** A point in the room's local frame (x from the front wall inward, z along s) in the street frame. */
export function roomPoint(def: EstateBuilding, x: number, z: number) {
  const k = def.side === 'right' ? -1 : 1;
  return { u: def.room.anchor.u - k * x, s: def.room.anchor.s + k * z };
}

/** Where the counter's customer stands: in front of the till (or reception desk), toward the door. */
export function counterSpot(def: EstateBuilding) {
  if (def.use === 'shopping') {
    const till = def.counters[def.counters.length - 1];
    return roomPoint(def, till.x - 0.95, till.z);
  }
  const desk = def.room.fixtures.find((f) => f.id === 'reception');
  if (!desk) return null;
  return roomPoint(def, desk.rect.x0 - 0.5, (desk.rect.z0 + desk.rect.z1) / 2);
}

/** Street props from the same uploads, on the extension's pavement. */
export const STREET_PROPS = [
  { model: 'props/wheelie', s: 168.4, u: 14.6, length: 0.65, depth: 0.64, height: 1.2 },
  { model: 'props/bin', s: 205.9, u: 14.6, length: 1.8, depth: 1.1, height: 1.15 },
  { model: 'props/bench', s: 189.5, u: 14.3, length: 2.2, depth: 0.68, height: 1 },
  { model: 'vehicles/golf-cart', s: 232, u: 11.8, length: 2.55, depth: 1.32, height: 1.95 },
];
