import * as THREE from 'three';
import { GeometryBatcher, atlasPlane, localMatrix, meterBox, streetMatrix } from './batcher';
import { HEIGHTS, SECTION, seededRandom } from './layout';

/**
 * Parametric buildings for the Wuse 2 Street Life reference.
 *
 * Each builder works in a local frame whose front façade lies on x = 0 facing +X
 * and spans z ∈ [-L/2, L/2]; left-side houses use the street frame as-is (facing
 * the road), right-side commercial blocks are rotated 180° to face the road.
 */

export type Box = { s0: number; s1: number; u0: number; u1: number; h: number; label: string };

const FLOOR = 3.3;
const box = (b: GeometryBatcher, key: string, m: THREE.Matrix4, w: number, h: number, d: number, x: number, y: number, z: number) =>
  b.add(key, meterBox(w, h, d), localMatrix(m, x, y, z));

/** Framed window on a façade facing +X at local (x, y, z). `variant` picks an atlas cell. */
function windowFacadeX(b: GeometryBatcher, m: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, variant: number, frameKey = 'darkTrim') {
  b.add('windows', atlasPlane(w, h, variant * 0.25, 0, variant * 0.25 + 0.25, 1), localMatrix(m, x + 0.015, y, z, 0, Math.PI / 2, 0));
  const t = 0.07;
  box(b, frameKey, m, 0.1, t, w + t * 2, x + 0.04, y + h / 2, z);
  box(b, frameKey, m, 0.1, t, w + t * 2, x + 0.04, y - h / 2, z);
  box(b, frameKey, m, 0.1, h, t, x + 0.04, y, z - w / 2 - t / 2);
  box(b, frameKey, m, 0.1, h, t, x + 0.04, y, z + w / 2 + t / 2);
  // Sill
  box(b, 'plasterWhite', m, 0.2, 0.06, w + 0.2, x + 0.1, y - h / 2 - 0.05, z);
}

/** Framed window on a side wall facing +Z (dir = 1) or -Z (dir = -1). */
function windowFacadeZ(b: GeometryBatcher, m: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, variant: number, dir: 1 | -1 = 1) {
  b.add('windows', atlasPlane(w, h, variant * 0.25, 0, variant * 0.25 + 0.25, 1), localMatrix(m, x, y, z + dir * 0.015, 0, dir > 0 ? 0 : Math.PI, 0));
  const t = 0.07;
  const fz = z + dir * 0.04;
  box(b, 'darkTrim', m, w + t * 2, t, 0.1, x, y + h / 2, fz);
  box(b, 'darkTrim', m, w + t * 2, t, 0.1, x, y - h / 2, fz);
  box(b, 'darkTrim', m, t, h, 0.1, x - w / 2 - t / 2, y, fz);
  box(b, 'darkTrim', m, t, h, 0.1, x + w / 2 + t / 2, y, fz);
}

export interface HouseSpec {
  s: number;
  length: number;
  depth: number;
  frontU: number;
  floors: number;
  roof: 'slab' | 'hipped';
  wall: 'plasterCream' | 'plasterWarm' | 'plasterWhite';
  seed: number;
  detail: boolean;
}

/** Left-side residence: cream walls, framed windows, balconies, deep eaves. */
export function buildHouse(b: GeometryBatcher, spec: HouseSpec, colliders: Box[]) {
  const r = seededRandom(spec.seed);
  const base = HEIGHTS.sidewalkLeft;
  const m = streetMatrix(spec.s, spec.frontU, base);
  const L = spec.length;
  const D = spec.depth;
  const H = spec.floors * FLOOR + 0.6;

  // Main volume with a stepped front: a projecting bay on one side.
  box(b, spec.wall, m, D, H, L, -D / 2, H / 2, 0);
  const bayW = L * (0.32 + r() * 0.12);
  const bayZ = (r() > 0.5 ? 1 : -1) * (L / 2 - bayW / 2);
  const bayH = H - (r() > 0.5 ? 0 : FLOOR);
  box(b, spec.wall, m, 1.4, bayH, bayW, 0.7, bayH / 2, bayZ);
  // Plinth and floor bands
  box(b, 'plasterGrey', m, D + 0.1, 0.5, L + 0.1, -D / 2 + 0.05, 0.25, 0);
  for (let f = 1; f < spec.floors; f++) {
    box(b, 'plasterWhite', m, 0.16, 0.18, L - bayW - 0.2, 0.08, f * FLOOR, -bayZ * 0.3 * 0);
  }

  // Roof
  if (spec.roof === 'slab') {
    // Cantilevered flat roof slab with deep eaves (reference: near-left house corner).
    box(b, 'plasterWhite', m, D + 2.0, 0.42, L + 2.0, -D / 2 + 0.4, H + 0.21, 0);
    box(b, 'plasterWhite', m, 1.4 + 1.6, 0.36, bayW + 1.4, 0.9, bayH + 0.18, bayZ);
  } else {
    // Low hipped roof with eave fascia.
    const roof = new THREE.ConeGeometry(1, 1, 4, 1, false, Math.PI / 4);
    b.add('plasterWarm', roof, localMatrix(m, -D / 2, H + 0.25 + 1.0, 0, 0, 0, 0, (D + 1.8) * 0.72, 2.0, (L + 1.8) * 0.72));
    box(b, 'plasterWhite', m, D + 1.8, 0.32, L + 1.8, -D / 2, H + 0.16, 0);
  }

  if (!spec.detail) {
    // Far: windows only on the visible façades, no frames.
    for (let f = 0; f < spec.floors; f++) {
      for (let z = -L / 2 + 2; z < L / 2 - 1; z += 3.2) {
        b.add('windows', atlasPlane(1.4, 1.6, 0, 0, 0.25, 1), localMatrix(m, 0.02, f * FLOOR + 1.7, z, 0, Math.PI / 2, 0));
      }
    }
    colliders.push({ s0: spec.s - L / 2, s1: spec.s + L / 2, u0: spec.frontU - D, u1: spec.frontU + 1.4, h: H, label: 'Residence' });
    return;
  }

  // Front façade windows (upper floors; ground floor sits behind the fence)
  for (let f = 1; f < spec.floors; f++) {
    const y = f * FLOOR + 1.6;
    for (let z = -L / 2 + 1.6; z < L / 2 - 1.2; z += 2.6 + r() * 0.8) {
      if (Math.abs(z - bayZ) < bayW / 2 + 0.3) continue;
      windowFacadeX(b, m, 0.0, y, z, 1.2 + r() * 0.4, 1.6, Math.floor(r() * 4));
    }
    // Bay windows
    windowFacadeX(b, m, 1.4, y, bayZ, Math.min(bayW - 1, 2.6), 1.7, Math.floor(r() * 4));
  }
  // Ground floor glimpses through the fence
  windowFacadeX(b, m, 0.0, 1.6, -bayZ * 0.6, 2.2, 2.0, 2);

  // Side wall facing the camera (+Z): visible down the street
  for (let f = 0; f < spec.floors; f++) {
    for (let x = -D + 2; x < -1; x += 3.4) {
      windowFacadeZ(b, m, x, f * FLOOR + 1.7, L / 2, 1.2, 1.5, Math.floor(r() * 4));
    }
  }

  // Balcony on the upper floor, away from the bay
  if (spec.floors >= 3) {
    const bz = -bayZ * 0.55;
    const bw = 4 + r() * 2;
    const by = (spec.floors - 1) * FLOOR;
    box(b, 'plasterWhite', m, 1.3, 0.2, bw, 0.65, by, bz);
    // Railing: posts + top rail
    for (let z = bz - bw / 2; z <= bz + bw / 2 + 0.01; z += 0.14) box(b, 'fenceMetal', m, 0.03, 1.0, 0.03, 1.25, by + 0.5, z);
    box(b, 'fenceMetal', m, 0.06, 0.05, bw, 1.25, by + 1.0, bz);
  }

  colliders.push({ s0: spec.s - L / 2, s1: spec.s + L / 2, u0: spec.frontU - D, u1: spec.frontU + 1.4, h: H, label: 'Residence' });
}

/**
 * Boundary fence on the left: cream capped pillars, black vertical-bar panels on a
 * concrete plinth, concrete planter boxes in front of alternate bays.
 */
export function buildFence(b: GeometryBatcher, s0: number, s1: number, detailEnd: number, planters: { s: number; u: number }[], colliders: Box[]) {
  const base = HEIGHTS.sidewalkLeft;
  const bay = 3.2;
  const r = seededRandom(5);
  let bayIndex = 0;
  // Pillars on a 3.2 m grid from s0 up to and including s1; panels only between pillars.
  for (let s = s0; s <= s1 + 1e-6; s += bay, bayIndex++) {
    const m = streetMatrix(s, SECTION.fenceU, base);
    const lastPillar = s + bay > s1 + 1e-6;
    // Pillar with cap and base
    box(b, 'pillar', m, 0.66, 2.75, 0.66, 0, 1.375, 0);
    box(b, 'plasterWhite', m, 0.82, 0.16, 0.82, 0, 2.83, 0);
    box(b, 'plasterGrey', m, 0.74, 0.22, 0.74, 0, 0.11, 0);
    if (lastPillar) break;
    // Panel to the next pillar (panel spans z from -0.33 to -(bay-0.33))
    const pm = streetMatrix(s + bay / 2, SECTION.fenceU, base);
    const span = bay - 0.66;
    box(b, 'plasterGrey', m, 0.36, 0.42, span, 0, 0.21, -bay / 2);
    if (s < detailEnd) {
      for (let z = -span / 2 + 0.07; z < span / 2; z += 0.14) box(b, 'fenceMetal', pm, 0.03, 2.05, 0.03, 0, 1.45, z);
      box(b, 'fenceMetal', pm, 0.06, 0.06, span, 0, 0.47, 0);
      box(b, 'fenceMetal', pm, 0.06, 0.06, span, 0, 2.45, 0);
      box(b, 'fenceMetal', pm, 0.06, 0.06, span, 0, 1.0, 0);
    } else {
      box(b, 'fenceMetal', pm, 0.05, 2.05, span, 0, 1.45, 0);
    }
    // Planter box in front of every other bay (sometimes skipped for variety)
    if (bayIndex % 2 === 0 && r() > 0.15 && s < 120) {
      const len = 1.5 + r() * 0.5;
      box(b, 'planterConcrete', pm, 0.62, 0.55, len, 0.34, 0.275, (r() - 0.5) * 0.6);
      b.add('planting', meterBox(0.5, 0.02, len - 0.12), localMatrix(pm, 0.34, 0.54, 0));
      planters.push({ s: s + bay / 2, u: SECTION.fenceU + 0.34 });
      colliders.push({ s0: s + bay / 2 - len / 2, s1: s + bay / 2 + len / 2, u0: SECTION.fenceU, u1: SECTION.fenceU + 0.66, h: 0.55, label: 'Planter' });
    }
  }
  colliders.push({ s0, s1, u0: SECTION.fenceU - 0.4, u1: SECTION.fenceU + 0.35, h: 2.9, label: 'Compound fence' });
}

export type CommercialStyle = 'cream3' | 'darkClad' | 'glassBay' | 'white2' | 'brick' | 'cream2';

export interface CommercialSpec {
  s: number;
  length: number;
  depth: number;
  style: CommercialStyle;
  seed: number;
  detail: boolean;
  frontU?: number;
  /** Street-s range of the ground floor left open for an enterable unit (it supplies its own walls). */
  groundCutout?: { s0: number; s1: number };
}

/** Right-side contemporary commercial block (faces the road). */
export function buildCommercial(b: GeometryBatcher, spec: CommercialSpec, colliders: Box[]) {
  const r = seededRandom(spec.seed);
  const frontU = spec.frontU ?? SECTION.commercialFrontU;
  const m = streetMatrix(spec.s, frontU, HEIGHTS.apron, Math.PI); // local +X → toward the road
  const L = spec.length;
  const D = spec.depth;
  const style = spec.style;
  const floors = style === 'cream3' || style === 'darkClad' ? 3 : 2;
  const groundH = 4.4;
  const H = groundH + (floors - 1) * FLOOR + 0.8;
  const wall = style === 'white2' ? 'plasterWhite' : style === 'brick' ? 'brick' : 'plasterCream';

  // Upper mass (set back slightly) over a recessed glazed ground floor.
  box(b, wall, m, D, H - groundH, L, -D / 2, groundH + (H - groundH) / 2, 0);
  // Ground-floor mass, split around an enterable unit when one is cut out (local z = s0 - s).
  const cut = spec.groundCutout;
  const groundSegs: [number, number][] = cut
    ? [[spec.s - L / 2, cut.s0], [cut.s1, spec.s + L / 2]]
    : [[spec.s - L / 2, spec.s + L / 2]];
  for (const [a, c] of groundSegs) if (c > a) box(b, wall, m, D - 1.4, groundH, c - a, -D / 2 - 0.7, groundH / 2, spec.s - (a + c) / 2);
  const inCut = (z: number) => !!cut && spec.s - z > cut.s0 && spec.s - z < cut.s1;
  // Columns along the shopfront
  const bays = Math.max(2, Math.round(L / 4.5));
  const bayLen = L / bays;
  for (let i = 0; i <= bays; i++) box(b, wall === 'brick' ? 'plasterCream' : wall, m, 0.5, groundH, 0.5, -0.25, groundH / 2, -L / 2 + i * bayLen);

  // Storefront glass (lit interiors, never flat black) + dark sign band
  for (let i = 0; i < bays; i++) {
    const z = -L / 2 + (i + 0.5) * bayLen;
    if (inCut(z)) continue; // the enterable unit has its own front
    b.add(`storefront${(i + spec.seed) % 3}`, atlasPlane(bayLen - 0.5, groundH - 1.1), localMatrix(m, -1.38, (groundH - 1.1) / 2 + 0.05, z, 0, Math.PI / 2, 0));
    box(b, 'darkTrim', m, 0.08, 0.08, bayLen - 0.5, -1.34, groundH - 1.05, z);
  }
  box(b, 'signBand', m, 0.3, 0.75, L, -0.1, groundH - 0.55, 0);

  if (style === 'darkClad') {
    // Dark ribbed cladding volume on the upper floors + stacked-stone pier.
    box(b, 'cladding', m, 0.5, H - groundH - 0.4, L * 0.72, 0.25, groundH + (H - groundH) / 2 - 0.2, -L * 0.14);
    box(b, 'stone', m, 0.7, groundH + 0.4, 2.2, 0.0, (groundH + 0.4) / 2, L / 2 - 1.1);
  }
  if (style === 'glassBay') {
    // Projecting glass box with timber frame on the first floor + terracotta panel.
    const bw = 4.2;
    const bz = -L * 0.15;
    const y0 = groundH + 0.2;
    box(b, 'timber', m, 1.6, 0.25, bw + 0.3, 0.8, y0, bz);
    box(b, 'timber', m, 1.6, 0.25, bw + 0.3, 0.8, y0 + 3.1, bz);
    box(b, 'timber', m, 1.6, 3.1, 0.15, 0.8, y0 + 1.55, bz - bw / 2);
    box(b, 'timber', m, 1.6, 3.1, 0.15, 0.8, y0 + 1.55, bz + bw / 2);
    b.add('windows', atlasPlane(bw, 2.85, 0, 0, 0.25, 1), localMatrix(m, 1.55, y0 + 1.55, bz, 0, Math.PI / 2, 0));
    box(b, 'brick', m, 0.4, H - groundH - 0.3, 2.4, 0.2, groundH + (H - groundH) / 2, bz + bw / 2 + 1.6);
  }
  if (style === 'brick') {
    // Cream window surrounds on brick.
    box(b, 'plasterCream', m, 0.25, 0.5, L + 0.2, 0.12, H - 0.25, 0);
  }

  // Upper-floor windows (ribbon windows on cream, punched windows on brick/white)
  for (let f = 1; f < floors; f++) {
    const y = groundH + (f - 1) * FLOOR + 1.7;
    if (style === 'cream3' || style === 'cream2') {
      // Ribbon windows kept inside the façade (centre ± 1.7 m within the end columns).
      for (let z = -L / 2 + 2.4; z <= L / 2 - 2.4; z += 4.2) {
        windowFacadeX(b, m, 0.0, y, z, 3.4, 1.8, Math.floor(r() * 4));
      }
    } else if (style !== 'darkClad') {
      for (let z = -L / 2 + 1.4; z <= L / 2 - 1.4; z += 2.6) {
        if (style === 'glassBay' && Math.abs(z + L * 0.15) < 3.2) continue;
        windowFacadeX(b, m, 0.0, y, z, 1.4, 1.7, Math.floor(r() * 4), style === 'brick' ? 'plasterCream' : 'darkTrim');
      }
    } else {
      // Cladding with a slot window strip
      b.add('windows', atlasPlane(L * 0.6, 1.0, 0, 0, 0.25, 1), localMatrix(m, 0.52, y + 0.3, -L * 0.14, 0, Math.PI / 2, 0));
    }
  }

  // Projecting roof fascia / cantilever (reference: crisp horizontal top band)
  box(b, style === 'brick' ? 'plasterCream' : 'plasterWhite', m, 1.6, 0.6, L + 0.4, 0.3, H - 0.3, 0);
  // Side wall facing the camera gets windows too (visible looking down the street)
  if (spec.detail) {
    for (let f = 1; f < floors; f++) {
      // Rotated 180°: the camera-facing side is local -Z.
      for (let x = -D + 2; x < -1.5; x += 3.6) windowFacadeZ(b, m, x, groundH + (f - 1) * FLOOR + 1.7, -L / 2, 1.3, 1.6, Math.floor(r() * 4), -1);
    }
  }

  // Collision follows the visible form: the glazed ground floor is recessed 1.4 m behind
  // the column line, so the arcade in front of the shops is walkable; columns (and the
  // stone pier) are solid. Local z maps to -s here (block rotated 180°).
  for (const [a, c] of groundSegs) if (c > a) colliders.push({ s0: a, s1: c, u0: frontU + 1.4, u1: frontU + D, h: H, label: 'Commercial building' });
  for (let i = 0; i <= bays; i++) {
    const cs = spec.s - (-L / 2 + i * bayLen);
    colliders.push({ s0: cs - 0.25, s1: cs + 0.25, u0: frontU, u1: frontU + 0.5, h: groundH, label: 'Arcade column' });
  }
  if (style === 'darkClad') {
    const ps = spec.s - (L / 2 - 1.1);
    colliders.push({ s0: ps - 1.1, s1: ps + 1.1, u0: frontU - 0.35, u1: frontU + 0.35, h: groundH, label: 'Stone pier' });
  }
}

/** Distant mid-rise apartment block (reference: cream blocks with balconies at the vanishing point). */
export function buildApartment(b: GeometryBatcher, s: number, u: number, length: number, floors: number, seed: number, facingRoad: 'left' | 'right') {
  const r = seededRandom(seed);
  const m = streetMatrix(s, u, 0, facingRoad === 'left' ? 0 : Math.PI);
  const H = floors * FLOOR;
  const D = 12;
  box(b, r() > 0.5 ? 'plasterCream' : 'plasterWarm', m, D, H, length, -D / 2, H / 2, 0);
  box(b, 'plasterWhite', m, D + 1, 0.35, length + 1, -D / 2, H + 0.17, 0);
  for (let f = 0; f < floors; f++) {
    // Balcony bands and windows
    if (f > 0) box(b, 'plasterWhite', m, 1.2, 0.25, length * 0.5, 0.6, f * FLOOR, length * 0.2);
    for (let z = -length / 2 + 1.5; z < length / 2 - 1; z += 3) {
      b.add('windows', atlasPlane(1.5, 1.6, 0, 0, 0.25, 1), localMatrix(m, 0.02, f * FLOOR + 1.6, z, 0, Math.PI / 2, 0));
    }
  }
}
