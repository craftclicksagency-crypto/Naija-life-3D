/**
 * What stands in the room of a Wuse II place (modelSites.ts: banks, hotels, clubs, corner shops, property for sale: homes and
 * offices), worked out from the kind of
 * place and the room's size. Pure: the room component draws it and makes the solid pieces colliders, and the geo tests check it.
 *
 * Room frame: x across the room (-w/2 … w/2), z from the back wall (-d/2) to the door's wall (+d/2), y up from the floor.
 * A piece's yaw turns its front (+z) to (sin yaw, cos yaw): 0 faces the door, PI faces the back wall.
 * Furniture: Poly Haven models, CC0 1.0 (models/furniture, LICENCES.json; tools/asset-pipeline/build-furniture.mjs).
 * Counters, the ATM, the bar and the DJ booth are simple boxes. Lights are glowing panels (no light sources are added).
 */
export type XZ = [number, number];
export type Look = 'counter' | 'counterTop' | 'panel' | 'glass' | 'atm' | 'screen' | 'dance' | 'booth' | 'speaker' | 'dark' | 'wall';
export type Piece =
  | { kind: 'model'; model: string; at: XZ; yaw: number; y?: number; solid: boolean }
  | { kind: 'box'; look: Look; at: XZ; yaw: number; size: [number, number, number]; y?: number; solid: boolean };
export type RoomKind = 'bank' | 'hotel' | 'club' | 'shop' | 'home' | 'office' | 'market' | 'clinic';
/** A hinged door in an inside doorway: the leaf turns about `hinge` and points (sin angle, cos angle) from it, across the doorway
 *  at `closed`, into the room it opens into at `open`. It is not solid: it opens as the player comes near (SiteRoom.tsx). */
export type Door = { hinge: XZ; closed: number; open: number; width: number };
/** A place's room kind: property by its use (a clinic or hospital for sale has a reception, a waiting area and patients' beds). */
export function roomKindOf(s: { kind: string; property?: { use: string } }): RoomKind {
  if (s.kind === 'property') return s.property?.use === 'home' ? 'home' : s.property?.use === 'shop' ? 'shop' : s.property?.use === 'health' ? 'clinic' : 'office';
  return s.kind as RoomKind;
}
export interface RoomLayout {
  kind: RoomKind;
  w: number;
  d: number;
  height: number;
  /** wall, floor and ceiling colours */
  look: { wall: string; floor: string; ceiling: string; light: string };
  pieces: Piece[];
  /** The doors in a flat's inside doorways (bedrooms, bathroom); none elsewhere. */
  doors: Door[];
  /** Where the place's service is offered inside (the teller, the reception, the bar, the till); none in a home or an office. */
  counter: { at: XZ; label: string; icon: string } | null;
  /** Arrival: just inside the door, facing into the room. */
  entry: { at: XZ; yaw: number };
  /** The door you came in by: Leave. */
  exit: XZ;
  lights: XZ[];
}

/** Furniture sizes (x, y, z metres) from models/furniture/LICENCES.json (Poly Haven) and ORIGINAL.json (the kitchen and bathroom
 *  fittings made in code, tools/asset-pipeline/build-fixtures.mjs). */
export const FURNITURE: Record<string, [number, number, number]> = {
  armchair_01: [0.85, 1.07, 0.77],
  cashregister_01: [0.6, 0.62, 0.62],
  shelf_01: [1, 2.08, 0.26],
  sofa_01: [1.57, 0.8, 0.66],
  bar_chair_round_01: [0.48, 0.75, 0.49],
  coffee_table_round_01: [1.3, 0.49, 1.3],
  hanging_picture_frame_01: [0.59, 0.84, 0.02],
  metal_office_desk: [2, 0.79, 0.95],
  mid_century_lounge_chair: [1.01, 1.17, 1.19],
  modern_arm_chair_01: [0.82, 1.02, 0.99],
  modern_ceiling_lamp_01: [0.43, 0.95, 0.43],
  modern_coffee_table_01: [0.6, 0.39, 1.2],
  planter_box_01: [0.91, 0.42, 0.41],
  plastic_monobloc_chair_01: [0.64, 0.88, 0.63],
  gothicbed_01: [1.49, 1.53, 2.04],
  classicnightstand_01: [0.57, 0.7, 0.42],
  dining_table: [2.26, 0.88, 1.39],
  woodentable_01: [1.8, 0.55, 0.66],
  painted_wooden_nightstand: [0.5, 0.62, 0.51],
  electric_stove: [0.5, 0.86, 0.65],
  vintage_electric_kettle: [0.32, 0.3, 0.25],
  pot_enamel_01: [0.26, 0.18, 0.18],
  ornate_mirror_01: [0.49, 0.74, 0.03],
  toilet: [0.42, 0.83, 0.68],
  washbasin: [0.56, 1.02, 0.45],
  shower: [0.91, 1.98, 0.91],
  fridge: [0.68, 1.82, 0.68],
  kitchen_sink: [0.82, 1.21, 0.62],
  kitchen_counter: [0.82, 0.88, 0.62],
  // the market's stalls and the clinics (22 Dec 2026): Poly Haven, and three made in code (canopy, hospital bed, screen)
  bananas: [0.6, 0.18, 0.24],
  wicker_basket_01: [0.38, 0.12, 0.29],
  wooden_crate_01: [0.83, 0.35, 0.41],
  yellow_onion: [0.07, 0.09, 0.07],
  sweet_potato: [0.06, 0.1, 0.06],
  food_apple_01: [0.1, 0.09, 0.1],
  painted_wooden_table: [2.41, 0.96, 1.14],
  wooden_stool_01: [0.42, 0.44, 0.44],
  medical_box: [0.53, 0.1, 0.35],
  wheelchair_01: [0.82, 1.1, 1.09],
  market_canopy: [2.72, 2.39, 1.62],
  hospital_bed: [0.94, 1.03, 2.08],
  privacy_screen: [1.85, 1.83, 0.45],
};

const HEIGHT: Record<RoomKind, number> = { bank: 4.6, hotel: 5, club: 5.5, shop: 3.4, home: 3.2, office: 3.4, market: 6, clinic: 3.4 };
const LOOK: Record<RoomKind, RoomLayout['look']> = {
  bank: { wall: '#e9e6df', floor: '#b9b2a6', ceiling: '#f6f5f1', light: '#fff6e0' },
  hotel: { wall: '#efe2cc', floor: '#6e4a31', ceiling: '#f8f1e4', light: '#ffe9c2' },
  club: { wall: '#1c1a24', floor: '#141318', ceiling: '#0d0c12', light: '#b05cff' },
  shop: { wall: '#f3f1ea', floor: '#d9d4c8', ceiling: '#fbfaf6', light: '#fffaf0' },
  home: { wall: '#efe6d8', floor: '#8a6243', ceiling: '#faf6ef', light: '#fff1d6' },
  office: { wall: '#e8ecef', floor: '#9aa3ab', ceiling: '#f7f9fa', light: '#f4f8ff' },
  market: { wall: '#e6d8bf', floor: '#8c8478', ceiling: '#f2ede4', light: '#fff4dc' },
  clinic: { wall: '#eef4f5', floor: '#c9d1d3', ceiling: '#fbfdfd', light: '#f4fbff' },
};
const LABEL: Record<RoomKind, [string, string] | null> = { bank: ['Teller', '🏦'], hotel: ['Reception', '🛎️'], club: ['Bar', '🍸'], shop: ['Till', '🛒'], home: null, office: null, market: ['Market stalls', '🛒'], clinic: null };

const model = (m: string, x: number, z: number, yaw: number, solid = true, y?: number): Piece => ({ kind: 'model', model: m, at: [x, z], yaw, solid, ...(y != null ? { y } : {}) });
const box = (look: Look, x: number, z: number, size: [number, number, number], yaw = 0, solid = true, y?: number): Piece => ({ kind: 'box', look, at: [x, z], yaw, size, solid, ...(y != null ? { y } : {}) });
/** Inside wall thickness (a flat's rooms). */
const WT = 0.15;

/** The door's height; above it, up to the ceiling, the wall carries on over the doorway (a lintel, not solid). */
export const DOOR_HEIGHT = 2.1;
/** door: hinged at the end of the wall on one side of its doorway, as wide as the doorway. The pivot is set 2.5 cm into the
 *  doorway (the leaf, 4 cm thick, then stands clear of the wall's end when open) and the leaf is as much narrower. */
function addDoor(pieces: Piece[], doors: Door[], door: Door, height: number) {
  const dx = Math.sin(door.closed), dz = Math.cos(door.closed), along = Math.abs(dx) > 0.5, k = 0.025;
  doors.push({ ...door, hinge: [door.hinge[0] + dx * k, door.hinge[1] + dz * k], width: door.width - k });
  const c: XZ = [door.hinge[0] + (dx * door.width) / 2, door.hinge[1] + (dz * door.width) / 2];
  pieces.push(box('wall', c[0], c[1], along ? [door.width, height - DOOR_HEIGHT, WT] : [WT, height - DOOR_HEIGHT, door.width], 0, false, DOOR_HEIGHT));
}

/** A bathroom in a flat's front left corner: bw wide from x0, bd deep back from the front wall zf. Its doorway (0.9 m) is in
 *  its wall toward the parlour, near its inner side; inside, the shower in the back corner and the toilet against the side wall,
 *  both opening toward the middle, and the basin (a mirror above it) against the front wall. */
function bathroomCorner(pieces: Piece[], doors: Door[], x0: number, zf: number, bw: number, bd: number, height: number) {
  const zw = zf - bd, xi = x0 + bw;
  for (const [a, b] of [[x0, xi - 1.05], [xi - 0.15, xi + WT / 2]]) pieces.push(box('wall', (a + b) / 2, zw, [b - a, height, WT]));
  // the door hinged on the doorway's inner side, opening into the bathroom alongside the side wall (clear of the basin)
  addDoor(pieces, doors, { hinge: [xi - 0.15, zw], closed: -Math.PI / 2, open: 0, width: 0.9 }, height);
  pieces.push(box('wall', xi, (zw + WT / 2 + zf) / 2, [WT, height, zf - zw - WT / 2]));
  const bx = x0 + Math.min(1.6, bw - 0.45);
  pieces.push(model('shower', x0 + 0.455, zw + WT / 2 + 0.455, Math.PI / 2), model('toilet', x0 + 0.34, zf - 0.45, Math.PI / 2));
  pieces.push(model('washbasin', bx, zf - 0.225, Math.PI), model('ornate_mirror_01', bx, zf - 0.02, Math.PI, false, 1.2));
  pieces.push(model('modern_ceiling_lamp_01', x0 + bw / 2, zf - bd / 2, 0, false, height - 0.95));
}

/** An open kitchen along the front wall zf, from xe leftward and no further than xs: the fridge, the sink unit, the stove (a
 *  pot on it) and a worktop (a kettle on it), as many as fit, facing into the room. */
function kitchenAlongFront(pieces: Piece[], xs: number, xe: number, zf: number, height: number) {
  let x = xe - 0.02, stove: number | null = null, counter: number | null = null;
  for (const id of ['fridge', 'kitchen_sink', 'electric_stove', 'kitchen_counter']) {
    const [sx, , sz] = FURNITURE[id];
    if (x - sx < xs) break;
    pieces.push(model(id, x - sx / 2, zf - sz / 2 - 0.02, Math.PI));
    if (id === 'electric_stove') stove = x - sx / 2;
    if (id === 'kitchen_counter') counter = x - sx / 2;
    x -= sx + 0.02;
  }
  if (stove != null) pieces.push(model('pot_enamel_01', stove, zf - 0.3, 0, false, 0.86));
  if (counter != null) pieces.push(model('vintage_electric_kettle', counter, zf - 0.3, Math.PI, false, 0.88));
  pieces.push(model('modern_ceiling_lamp_01', (Math.max(xs, x) + xe) / 2, zf - 1.2, 0, false, height - 0.95));
}

/** n items evenly spread over [a, b] (centres), at most one per `step`. */
function spread(a: number, b: number, step: number, max = 99) {
  const n = Math.max(0, Math.min(max, Math.floor((b - a) / step) + 1));
  if (n === 0) return [];
  if (n === 1) return [(a + b) / 2];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

/** How a home is laid out as a flat with two bedrooms and a parlour (owner, 22 Dec 2026: "2 room and simple parlor", then
 *  "do the other homes too"): 'large' (the penthouse, with a dining table and a reading corner), 'back' (the bedrooms side by
 *  side at the back, the parlour toward the door), 'row' (a shallow room: a bedroom at each end, the parlour between), or null
 *  (too small for walls: one furnished room). */
export function flatPlan(kind: RoomKind, w: number, d: number): 'large' | 'back' | 'row' | null {
  if (kind !== 'home') return null;
  if (w >= 16 && d >= 14) return 'large';
  if (w >= 6 && d >= 7.5) return 'back';
  if (w >= 12 && d >= 4) return 'row';
  return null;
}
export const isFlat = (kind: RoomKind, w: number, d: number) => flatPlan(kind, w, d) != null;

/** maxHeight: the most the ceiling may have (under the building's own roof where its generated look is drawn), at least 2.8 m. */
export function roomLayout(kind: RoomKind, w: number, d: number, maxHeight = Infinity): RoomLayout {
  const hw = w / 2, hd = d / 2, height = Math.max(2.8, Math.min(HEIGHT[kind], maxHeight)), pieces: Piece[] = [], doors: Door[] = [];
  const entry = { at: [0, hd - Math.min(2.8, d * 0.3)] as XZ, yaw: Math.PI }, exit: XZ = [0, hd - 0.7];
  let counter: XZ = [0, -hd + 2.6];
  // pictures on the side walls and planters by the door, in every room but the club
  const dressing = () => {
    if (d >= 6) for (const s of [-1, 1]) pieces.push(model('hanging_picture_frame_01', s * (hw - 0.02), -d * 0.1, s < 0 ? Math.PI / 2 : -Math.PI / 2, false, 1.3));
    if (w >= 6) for (const s of [-1, 1]) pieces.push(model('planter_box_01', s * (hw - 0.6), hd - 0.35, 0));
  };
  if (kind === 'bank') {
    const cw = Math.min(w - 3, 12);
    pieces.push(box('counter', 0, -hd + 1.8, [cw, 1.1, 0.8]), box('glass', 0, -hd + 1.8, [cw, 0.7, 0.04], 0, false, 1.1));
    for (const x of spread(-cw / 2 + 1, cw / 2 - 1, 3, 4)) pieces.push(model('cashregister_01', x, -hd + 1.75, Math.PI, false, 1.1));
    pieces.push(box('panel', 0, -hd + 0.06, [Math.min(w - 2, 14), 2.8, 0.1], 0, false));
    counter = [0, -hd + 2.8];
    // waiting chairs facing the counter, a gap in the middle of each row for the walk to it
    const rows = d >= 14 ? [-hd + 5.6, -hd + 7.2] : d >= 9 ? [-hd + 5.2] : [];
    for (const z of rows) for (const x of spread(-hw + 1.6, hw - 1.6, 1.0, 10)) if (Math.abs(x) > 1.3) pieces.push(model('modern_arm_chair_01', x, z, Math.PI));
    // a desk on each side wall when the hall is wide enough, a chair at it
    if (w >= 12 && d >= 10) for (const s of w >= 16 ? [-1, 1] : [-1]) {
      pieces.push(model('metal_office_desk', s * (hw - 0.6), 1, s < 0 ? Math.PI / 2 : -Math.PI / 2));
      pieces.push(model('plastic_monobloc_chair_01', s * (hw - 1.65), 1, s < 0 ? -Math.PI / 2 : Math.PI / 2));
    }
    pieces.push(box('atm', hw - 0.45, hd - 2.4, [0.8, 1.7, 0.6], -Math.PI / 2), box('screen', hw - 0.76, hd - 2.4, [0.5, 0.35, 0.02], -Math.PI / 2, false, 1.15));
    dressing();
  } else if (kind === 'hotel') {
    const rw = Math.min(w * 0.4, 6);
    pieces.push(box('counter', 0, -hd + 2.0, [rw, 1.1, 0.9]), box('counterTop', 0, -hd + 2.0, [rw + 0.1, 0.05, 1.0], 0, false, 1.1));
    pieces.push(model('cashregister_01', rw / 2 - 0.6, -hd + 1.95, Math.PI, false, 1.15));
    pieces.push(box('panel', 0, -hd + 0.06, [rw + 2, 3.2, 0.1], 0, false));
    for (const x of [-rw / 4, rw / 4]) pieces.push(model('hanging_picture_frame_01', x, -hd + 0.13, 0, false, 1.6));
    counter = [0, -hd + 3.1];
    // seating: a sofa and two armchairs round a table on the left, lounge chairs on the right (when the lobby is that wide)
    const sz = Math.min(0.5, hd - 4.5);
    if (w >= 9 && d >= 8) {
      const lx = -hw + Math.min(3, hw * 0.45);
      pieces.push(model('coffee_table_round_01', lx, sz, 0), model('sofa_01', lx, sz - 1.45, 0), model('armchair_01', lx - 1.55, sz, Math.PI / 2), model('armchair_01', lx + 1.55, sz, -Math.PI / 2));
      if (w >= 14) {
        const rx = hw - Math.min(3, hw * 0.45);
        pieces.push(model('modern_coffee_table_01', rx, sz, 0), model('mid_century_lounge_chair', rx - 1.2, sz, Math.PI / 2), model('mid_century_lounge_chair', rx + 1.2, sz, -Math.PI / 2));
      }
    }
    for (const x of spread(-hw + 2, hw - 2, 4, 4)) pieces.push(model('modern_ceiling_lamp_01', x, 0, 0, false, height - 0.95));
    dressing();
  } else if (kind === 'club') {
    // the bar along the left wall, stools in front of it (a gap at its middle: the place to order), shelves behind
    const bl = Math.min(d - 4, 8), bz = -hd + 1.5 + bl / 2, bx = -hw + 1.3;
    pieces.push(box('counter', bx, bz, [bl, 1.1, 0.8], Math.PI / 2), box('counterTop', bx, bz, [bl + 0.1, 0.05, 0.9], Math.PI / 2, false, 1.1));
    for (const z of spread(bz - bl / 2, bz + bl / 2, 1.3, 3)) pieces.push(model('shelf_01', -hw + 0.16, z, Math.PI / 2));
    for (const z of spread(bz - bl / 2 + 0.4, bz + bl / 2 - 0.4, 0.85, 9)) if (Math.abs(z - bz) > 0.6) pieces.push(model('bar_chair_round_01', bx + 1.0, z, -Math.PI / 2));
    counter = [bx + 1.5, bz];
    // the DJ booth and speakers at the back, the dance floor in the middle
    pieces.push(box('booth', 0, -hd + 0.9, [Math.min(3, w * 0.3), 1.1, 1.0]));
    for (const s of [-1, 1]) pieces.push(box('speaker', s * Math.min(3, w * 0.3), -hd + 0.6, [0.9, 1.8, 0.7]));
    const fw = Math.min(w - 6, 8), fd = Math.min(d - 6, 8);
    if (fw > 2 && fd > 2) pieces.push(box('dance', 1, -hd + 2.2 + fd / 2, [fw, 0.02, fd], 0, false));
    // lounge chairs and tables along the right wall
    if (w >= 9) for (const z of spread(-hd + 3, hd - 3.5, 4, 4)) { // 4 m apart: each set (two chairs, 1.2 m deep, and a table) is 3.7 m long
      pieces.push(model('modern_coffee_table_01', hw - 1.0, z, 0), model('mid_century_lounge_chair', hw - 1.0, z - 1.25, 0), model('mid_century_lounge_chair', hw - 1.0, z + 1.25, Math.PI));
    }
  } else if (flatPlan(kind, w, d) === 'back' || flatPlan(kind, w, d) === 'large') {
    // two bedrooms side by side at the back (each with its own doorway); toward the front door the parlour, a bathroom in the
    // front left corner and an open kitchen along the front wall right of the door (owner, 22 Dec 2026: "2 room and simple
    // parlor", "add kitchen and bathroom to the homes"). Inside walls are solid boxes as tall as the room.
    const large = flatPlan(kind, w, d) === 'large';
    const G = large ? 1.2 : 1.0, wz = -hd + (large ? Math.min(9, d * 0.45) : Math.max(3.4, Math.min(9, d * 0.45)));
    for (const [x0, x1] of [[-hw, -hw / 2 - G / 2], [-hw / 2 + G / 2, hw / 2 - G / 2], [hw / 2 + G / 2, hw]]) pieces.push(box('wall', (x0 + x1) / 2, wz, [x1 - x0, height, WT]));
    pieces.push(box('wall', 0, (-hd + wz - WT / 2) / 2, [WT, height, wz - WT / 2 + hd]));
    // each bedroom's door hinged on its doorway's side toward the middle wall, opening into the bedroom (clear of the bed)
    for (const s of [-1, 1]) addDoor(pieces, doors, { hinge: [s * (hw / 2 - G / 2), wz], closed: (s * Math.PI) / 2, open: s * Math.PI, width: G }, height);
    for (const s of [-1, 1]) {
      const bx = (s * hw) / 2; // the bed against the back wall, a nightstand each side where it fits, the wardrobe on the side wall
      pieces.push(model('gothicbed_01', bx, -hd + 1.07, 0));
      if (hw / 2 + 1.1 + 0.29 <= hw - 0.05) pieces.push(model('classicnightstand_01', s * (hw / 2 + 1.1), -hd + 0.26, 0));
      if (hw / 2 - 1.1 - 0.29 >= WT / 2 + 0.05) pieces.push(model('painted_wooden_nightstand', s * (hw / 2 - 1.1), -hd + 0.3, 0));
      if (wz - (-hd + 3.0) >= 0.6) pieces.push(model('shelf_01', s * (hw - 0.16), -hd + 3.0, s < 0 ? Math.PI / 2 : -Math.PI / 2));
      pieces.push(model('hanging_picture_frame_01', bx, -hd + 0.02, 0, false, 1.65)); // above the bed's headboard
      pieces.push(model('modern_ceiling_lamp_01', bx, (-hd + wz) / 2, 0, false, height - 0.95));
    }
    const [bw, bd] = large ? [2.6, 2.4] : [2.2, 2.1];
    bathroomCorner(pieces, doors, -hw, hd, bw, bd, height);
    kitchenAlongFront(pieces, 0.95, hw, hd, height);
    if (large) {
      // the penthouse's parlour: a sofa and two armchairs round a table, the television by the left wall, a shelf, a dining table
      const pz = (wz + hd) / 2 - 1.5;
      pieces.push(model('coffee_table_round_01', 0, pz, 0), model('sofa_01', 0, pz - 1.45, 0), model('armchair_01', -1.55, pz, Math.PI / 2), model('armchair_01', 1.55, pz, -Math.PI / 2));
      pieces.push(model('woodentable_01', -hw + 0.4, pz, Math.PI / 2), box('dark', -hw + 0.2, pz, [1.4, 0.8, 0.06], Math.PI / 2, false, 0.6));
      pieces.push(model('shelf_01', -hw + 0.16, pz + 3, Math.PI / 2));
      pieces.push(model('dining_table', hw - 1.0, pz + 0.5, Math.PI / 2));
      for (const dz of [-0.55, 0.55]) pieces.push(model('plastic_monobloc_chair_01', hw - 2.05, pz + 0.5 + dz, Math.PI / 2));
      for (const s of [-1, 1]) pieces.push(model('modern_ceiling_lamp_01', (s * hw) / 3, pz + 1, 0, false, height - 0.95));
    } else {
      // the sofa against the right wall, clear of the kitchen; the television on the left wall between the bedrooms and the bathroom
      const zs = Math.min((wz + hd - 1.6) / 2, hd - 2.39), zt = (wz + hd - bd) / 2;
      pieces.push(model('sofa_01', hw - 0.4, zs, -Math.PI / 2), model('modern_coffee_table_01', hw - 1.45, zs, 0));
      if (hw >= 3.6) pieces.push(model('armchair_01', hw - 2.6, zs, Math.PI / 2));
      pieces.push(model('woodentable_01', -hw + 0.4, zt, Math.PI / 2), box('dark', -hw + 0.2, zt, [1.4, 0.8, 0.06], Math.PI / 2, false, 0.6));
      pieces.push(model('modern_ceiling_lamp_01', 0, (wz + hd) / 2 - 0.3, 0, false, height - 0.95));
    }
  } else if (flatPlan(kind, w, d) === 'row') {
    // a shallow home, in a row from the left: the bathroom (its door into the first bedroom), a bedroom, the parlour with the
    // kitchen along its front wall, a bedroom. Each doorway is toward the front.
    const G = 1.0, zd = hd - 0.6 - G / 2, bw = 3.2, bath = 2.0;
    const wall = (wx: number) => pieces.push(box('wall', wx, (-hd + zd - G / 2) / 2, [WT, height, zd - G / 2 + hd]), box('wall', wx, (zd + G / 2 + hd) / 2, [WT, height, hd - zd - G / 2]));
    const xl = -hw + bath + bw, xr = hw - bw; // the parlour's walls
    wall(-hw + bath); wall(xl); wall(xr);
    // the doors hinged at their doorway's front side: into the bathroom and the left bedroom (leftward), into the right bedroom
    for (const [wx, s] of [[-hw + bath, -1], [xl, -1], [xr, 1]]) addDoor(pieces, doors, { hinge: [wx, zd + G / 2], closed: s * Math.PI, open: (s * Math.PI) / 2, width: G }, height);
    for (const bx of [-hw + bath + bw / 2, hw - bw / 2]) {
      pieces.push(model('gothicbed_01', bx, -hd + 1.07, 0), model('classicnightstand_01', bx - 1.1, -hd + 0.26, 0), model('painted_wooden_nightstand', bx + 1.1, -hd + 0.3, 0));
      pieces.push(model('hanging_picture_frame_01', bx, -hd + 0.02, 0, false, 1.65));
      pieces.push(model('modern_ceiling_lamp_01', bx, 0, 0, false, height - 0.95));
    }
    // the bathroom: the shower in the back corner, the toilet against the back wall, the basin and mirror on the end wall
    pieces.push(model('shower', -hw + 0.455, -hd + 0.455, 0), model('toilet', -hw + 1.5, -hd + 0.34, 0));
    pieces.push(model('washbasin', -hw + 0.225, 0.3, Math.PI / 2), model('ornate_mirror_01', -hw + 0.02, 0.3, Math.PI / 2, false, 1.2));
    pieces.push(model('modern_ceiling_lamp_01', -hw + bath / 2, 0, 0, false, height - 0.95));
    // the parlour: the sofa against the back wall, an armchair each side of a low table; the kitchen along the front wall
    const pc = (xl + xr) / 2;
    pieces.push(model('sofa_01', pc, -hd + 0.4, 0), model('modern_coffee_table_01', pc, -hd + 1.45, Math.PI / 2));
    for (const s of [-1, 1]) pieces.push(model('armchair_01', pc + s * 1.6, -hd + 1.45, s < 0 ? Math.PI / 2 : -Math.PI / 2));
    kitchenAlongFront(pieces, 0.95, xr - WT / 2, hd, height);
    pieces.push(model('modern_ceiling_lamp_01', pc, 0, 0, false, height - 0.95));
  } else if (kind === 'home') {
    // the bedroom corner at the back left: the bed against the back wall, a nightstand beside it, a wardrobe shelf further along
    if (w >= 5 && d >= 4) {
      const bx = -hw + 0.6 + 0.745;
      pieces.push(model('gothicbed_01', bx, -hd + 1.07, 0));
      if (bx + 1.1 + 0.3 < -0.9) pieces.push(model('classicnightstand_01', bx + 1.1, -hd + 0.26, 0));
      if (d >= 7) pieces.push(model('shelf_01', -hw + 0.16, -hd + 3.0, Math.PI / 2));
    }
    // dining at the back right: the table turned along the side wall, chairs on its open side
    let livingZ = -hd + 1.2;
    if (w >= 8 && d >= 5) {
      const tx = hw - 0.3 - 0.7, tz = -hd + 0.3 + 1.13;
      pieces.push(model('dining_table', tx, tz, Math.PI / 2));
      for (const dz of [-0.55, 0.55]) pieces.push(model('plastic_monobloc_chair_01', tx - 1.05, tz + dz, Math.PI / 2));
      livingZ = tz + 1.13 + 1.6;
    }
    // the sitting room by the right wall, toward the door: a sofa facing the room and a low table
    if (w >= 6 && livingZ + 0.9 < hd - 1.2) {
      pieces.push(model('sofa_01', hw - 0.4, livingZ, -Math.PI / 2), model('modern_coffee_table_01', hw - 1.45, livingZ, 0));
      if (w >= 9) pieces.push(model('armchair_01', hw - 2.6, livingZ, Math.PI / 2));
    }
    for (const x of spread(-hw + 2, hw - 2, 4, 3)) pieces.push(model('modern_ceiling_lamp_01', x, 0, 0, false, height - 0.95));
    dressing();
  } else if (kind === 'market') {
    // the market hall (Wuse Market, inside the owner's market model): rows of stalls facing the door, each a table under a
    // striped canopy with produce on it and the seller's stool behind; a middle aisle and side aisles; buying at the stalls
    const TD = FURNITURE.painted_wooden_table[2], pitch = 2.95, aisle = 2.2;
    const cols: number[] = [];
    for (let x = 1.1 + 1.36; x + 1.36 <= hw - 1.0; x += pitch) cols.push(x, -x);
    const rows: number[] = [];
    for (let z = -hd + 1.3 + TD / 2; z + TD / 2 + aisle <= hd - 3.6; z += TD + 0.9 + aisle) rows.push(z);
    rows.forEach((zt, ri) => cols.forEach((xc, ci) => {
      pieces.push(model('painted_wooden_table', xc, zt, 0), model('market_canopy', xc, zt - 0.2, 0, false));
      pieces.push(model('wooden_stool_01', xc + 0.5, zt - TD / 2 - 0.4, 0, false));
      const top = FURNITURE.painted_wooden_table[1], v = (ri * 5 + ci) % 4;
      if (v === 0) pieces.push(model('bananas', xc - 0.6, zt + 0.15, 0, false, top), model('bananas', xc + 0.5, zt + 0.1, 0.4, false, top));
      else if (v === 1) {
        for (const [bx, item] of [[-0.6, 'yellow_onion'], [0.55, 'sweet_potato']] as [number, string][]) {
          pieces.push(model('wicker_basket_01', xc + bx, zt + 0.15, 0, false, top));
          for (const [dx, dz] of [[-0.07, 0], [0.07, 0.03], [0, -0.06]]) pieces.push(model(item, xc + bx + dx, zt + 0.15 + dz, dx * 9, false, top + 0.04));
        }
      } else if (v === 2) {
        pieces.push(model('wicker_basket_01', xc - 0.5, zt + 0.15, 0, false, top));
        for (const [dx, dz] of [[-0.08, 0], [0.08, 0.02], [0, -0.07], [0.02, 0.07]]) pieces.push(model('food_apple_01', xc - 0.5 + dx, zt + 0.15 + dz, 0, false, top + 0.04));
        pieces.push(model('bananas', xc + 0.55, zt + 0.1, -0.3, false, top));
      } else pieces.push(model('wooden_crate_01', xc - 0.45, zt + 0.05, 0, false, top), model('wooden_crate_01', xc + 0.5, zt, 0.08, false, top));
    }));
    for (const z of rows) for (const x of [-hw / 2, hw / 2]) pieces.push(model('modern_ceiling_lamp_01', x, z + TD / 2 + aisle / 2, 0, false, height - 0.95));
    // the service point: in the aisle in front of the stalls nearest the door
    if (rows.length && cols.length) counter = [cols[0], rows[rows.length - 1] + TD / 2 + 0.9];
  } else if (kind === 'clinic') {
    // a clinic or a hospital for sale: the reception desk facing the door (the medical box on it), waiting chairs; in a large
    // one a ward behind a wall with a door, beds along its back wall with screens between them; in a small one a bed in the
    // back corner behind a screen
    const BD = FURNITURE.hospital_bed[2];
    if (d >= 12 && w >= 10) {
      const wz = -hd + Math.min(8.5, d * 0.45), G = 1.4;
      for (const [x0, x1] of [[-hw, -G / 2], [G / 2, hw]]) pieces.push(box('wall', (x0 + x1) / 2, wz, [x1 - x0, height, WT]));
      addDoor(pieces, doors, { hinge: [G / 2, wz], closed: -Math.PI / 2, open: -Math.PI, width: G }, height);
      const xs = spread(-hw + 1.0, hw - 1.0, 2.7, 8);
      xs.forEach((x, i) => {
        pieces.push(model('hospital_bed', x, -hd + BD / 2 + 0.08, 0));
        if (i < xs.length - 1) pieces.push(model('privacy_screen', (x + xs[i + 1]) / 2, -hd + 1.1, Math.PI / 2));
      });
      pieces.push(model('wheelchair_01', hw - 1.0, wz - 1.2, -Math.PI / 2));
      for (const x of spread(-hw + 3, hw - 3, 6, 3)) pieces.push(model('modern_ceiling_lamp_01', x, (-hd + wz) / 2, 0, false, height - 0.95));
      // the front: the reception on the left, rows of waiting chairs on the right facing it
      const rz = wz + 2.4;
      pieces.push(model('metal_office_desk', -hw / 2, rz, 0), model('plastic_monobloc_chair_01', -hw / 2, rz - 0.95, 0), model('medical_box', -hw / 2 + 0.5, rz, 0.2, false, 0.79));
      for (const z of [rz, rz + 1.6]) for (const x of spread(2.2, hw - 1.2, 0.75, 9)) pieces.push(model('plastic_monobloc_chair_01', x, z, -Math.PI / 2));
      for (const x of spread(-hw + 3, hw - 3, 6, 3)) pieces.push(model('modern_ceiling_lamp_01', x, (wz + hd) / 2, 0, false, height - 0.95));
    } else {
      // small: the desk at the back left, chairs along the left wall, the bed at the back right behind a screen
      pieces.push(model('metal_office_desk', -hw + 1.15, -hd + 1.3, 0), model('plastic_monobloc_chair_01', -hw + 1.15, -hd + 0.4, 0), model('medical_box', -hw + 1.55, -hd + 1.3, 0.2, false, 0.79));
      for (const z of spread(-hd + 2.4, hd - 1.0, 0.75, 6)) pieces.push(model('plastic_monobloc_chair_01', -hw + 0.4, z, Math.PI / 2));
      if (w >= 7) {
        pieces.push(model('hospital_bed', hw - 0.6, -hd + BD / 2 + 0.08, 0));
        pieces.push(model('privacy_screen', hw - 0.6 - 0.47 - 0.3, -hd + 1.0, Math.PI / 2));
      }
      pieces.push(model('modern_ceiling_lamp_01', 0, 0, 0, false, height - 0.95));
    }
  } else if (kind === 'office') {
    // the front desk facing the door, its chair behind it; desks along the side walls; shelves on the back wall
    if (d >= 5) pieces.push(model('metal_office_desk', 0, -hd + 1.6, 0), model('plastic_monobloc_chair_01', 0, -hd + 0.75, 0));
    if (w >= 7) for (const s of w >= 10 ? [-1, 1] : [1]) for (const z of spread(-hd + 3.2, hd - 2.6, 2.4, 4)) {
      pieces.push(model('metal_office_desk', s * (hw - 0.55), z, s < 0 ? Math.PI / 2 : -Math.PI / 2));
      pieces.push(model('plastic_monobloc_chair_01', s * (hw - 1.45), z, s < 0 ? -Math.PI / 2 : Math.PI / 2));
    }
    if (w >= 6) for (const s of [-1, 1]) pieces.push(model('shelf_01', s * (hw - 0.9), -hd + 0.16, 0));
    for (const x of spread(-hw + 2, hw - 2, 4, 4)) pieces.push(model('modern_ceiling_lamp_01', x, 0, 0, false, height - 0.95));
    dressing();
  } else {
    // the till at the back, shelves along both side walls
    const cw = Math.min(w - 3, 3);
    pieces.push(box('counter', 0, -hd + 1.3, [cw, 1.0, 0.7]), model('cashregister_01', cw / 2 - 0.45, -hd + 1.25, Math.PI, false, 1.0));
    pieces.push(model('shelf_01', 0, -hd + 0.16, 0));
    counter = [0, -hd + 2.3];
    for (const s of [-1, 1]) for (const z of spread(-hd + 0.8, hd - 2.0, 1.05, 6)) pieces.push(model('shelf_01', s * (hw - 0.16), z, s < 0 ? Math.PI / 2 : -Math.PI / 2));
    if (w >= 6) pieces.push(model('planter_box_01', hw - 1.0, hd - 0.35, 0));
  }
  const lights: XZ[] = [];
  for (const x of spread(-hw + 2, hw - 2, 4, 6)) for (const z of spread(-hd + 2, hd - 2, 4, 6)) lights.push([x, z]);
  const lab = LABEL[kind];
  return { kind, w, d, height, look: LOOK[kind], pieces, doors, counter: lab ? { at: counter, label: lab[0], icon: lab[1] } : null, entry, exit, lights };
}

/** A piece's footprint corners in the room frame (for colliders and the tests). */
export function pieceCorners(p: Piece): XZ[] {
  const [sx, , sz] = p.kind === 'box' ? p.size : FURNITURE[p.model] ?? [0.5, 1, 0.5];
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const u = (a * sx) / 2, v = (b * sz) / 2;
    return [p.at[0] + u * c + v * s, p.at[1] - u * s + v * c] as XZ;
  });
}
