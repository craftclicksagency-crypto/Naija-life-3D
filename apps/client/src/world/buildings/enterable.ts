import type { Box } from '../streetlife/architecture';

/**
 * Reusable foundation for enterable buildings (shop now; restaurant and starter
 * home later). A building is data: a rectangular footprint in its own local frame,
 * wall thickness, openings (doorways and windows) and solid interior fixtures.
 * Collision, the camera ceiling, inside-tests and the rendered shell are all
 * derived from the same definition, so they cannot drift apart.
 *
 * Local frame: x runs from the front wall (x = -width/2, facing the street) to the
 * back wall; z runs along the street. Buildings sit square to the street frame:
 *   left side of the street:  u = anchor.u - x,   s = anchor.s + z
 *   right side (rotated 180°): u = anchor.u + x,   s = anchor.s - z
 * so interiors are authored the same way on either side.
 *
 * Only buildings with a definition are enterable; decorative buildings stay solid.
 */

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface Opening {
  kind: 'door' | 'window';
  /** Opening span along the front wall (local z). */
  z0: number;
  z1: number;
  /** Bottom and top of the opening (local y). */
  y0: number;
  y1: number;
}

export interface Fixture {
  id: string;
  rect: Rect;
  height: number;
  /** Solid fixtures block movement; decorative ones do not. */
  solid: boolean;
}

export interface EnterableBuildingDef {
  id: string;
  name: string;
  anchor: { s: number; u: number };
  width: number; // local x extent
  depth: number; // local z extent
  height: number;
  wall: number;
  ceiling: number; // interior ceiling height (local y)
  /** Openings in the front wall only (enough for shops, restaurant fronts, house doors). */
  openings: Opening[];
  fixtures: Fixture[];
  /** Distance (m) within which interior detail is mounted. */
  interiorLoadRadius: number;
  /** Side of the street the building stands on (default 'left'). */
  side?: 'left' | 'right';
}

/** +1 on the left side, -1 on the right (local x/z are mirrored through the anchor). */
const sign = (def: EnterableBuildingDef) => (def.side === 'right' ? -1 : 1);

export function toStreet(def: EnterableBuildingDef, x: number, z: number) {
  const k = sign(def);
  return { u: def.anchor.u - k * x, s: def.anchor.s + k * z };
}

/** Inverse of toStreet: street frame to the building's local x/z. */
export function toLocal(def: EnterableBuildingDef, s: number, u: number) {
  const k = sign(def);
  return { x: k * (def.anchor.u - u), z: k * (s - def.anchor.s) };
}

/** Street-frame box for a local rectangle. */
export function rectToBox(def: EnterableBuildingDef, r: Rect, h: number, label: string): Box {
  const a = toStreet(def, r.x0, r.z0);
  const b = toStreet(def, r.x1, r.z1);
  return { u0: Math.min(a.u, b.u), u1: Math.max(a.u, b.u), s0: Math.min(a.s, b.s), s1: Math.max(a.s, b.s), h, label };
}

/**
 * Wall colliders with real gaps at doorways (windows stay solid: you can see in,
 * not walk in), plus solid interior fixtures.
 */
export function buildingColliders(def: EnterableBuildingDef): Box[] {
  const hw = def.width / 2;
  const hd = def.depth / 2;
  const t = def.wall;
  const label = def.name;
  const boxes: Box[] = [];
  // Back and side walls
  boxes.push(rectToBox(def, { x0: hw - t, x1: hw, z0: -hd, z1: hd }, def.height, label));
  boxes.push(rectToBox(def, { x0: -hw, x1: hw, z0: -hd, z1: -hd + t }, def.height, label));
  boxes.push(rectToBox(def, { x0: -hw, x1: hw, z0: hd - t, z1: hd }, def.height, label));
  // Front wall split around doorways
  const doors = def.openings.filter((o) => o.kind === 'door').sort((a, b) => a.z0 - b.z0);
  let z = -hd;
  for (const d of doors) {
    if (d.z0 > z) boxes.push(rectToBox(def, { x0: -hw, x1: -hw + t, z0: z, z1: d.z0 }, def.height, label));
    z = d.z1;
  }
  if (z < hd) boxes.push(rectToBox(def, { x0: -hw, x1: -hw + t, z0: z, z1: hd }, def.height, label));
  for (const f of def.fixtures) if (f.solid) boxes.push(rectToBox(def, f.rect, f.height, `${def.name} ${f.id}`));
  return boxes;
}

/** True when a street-frame point is inside the walls. */
export function isInside(def: EnterableBuildingDef, s: number, u: number, margin = 0): boolean {
  const { x, z } = toLocal(def, s, u);
  const hw = def.width / 2 - def.wall + margin;
  const hd = def.depth / 2 - def.wall + margin;
  return x > -hw && x < hw && z > -hd && z < hd;
}

/** Street-frame rectangle of the interior, for the camera ceiling clamp. */
export function interiorBox(def: EnterableBuildingDef) {
  const hw = def.width / 2;
  const hd = def.depth / 2;
  return rectToBox(def, { x0: -hw, x1: hw, z0: -hd, z1: hd }, def.ceiling, def.name);
}
