import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GeometryBatcher, meterBox, streetMatrix } from './batcher';
import { Box, buildApartment, buildCommercial, buildFence, buildHouse, CommercialStyle } from './architecture';
import { at, buildPalm, buildShadeTree, buildShrub, buildTopiary, buildUmbrellaTree } from './landscape';
import { buildSolarLight, placeVehicle, VehicleKind } from './props';
import { HEIGHTS, SECTION, leftKerbBounds, seededRandom } from './layout';
import { MAMA_CHIDI, SHOP } from '../buildings/mamaChidi';
import { buildingColliders, interiorBox } from '../buildings/enterable';
import { RESTAURANT, RESTAURANT_SLOT } from '../buildings/restaurant';
import { HOME_GATE, HOME_PLOT, STARTER_HOME } from '../buildings/starterHome';
import { streetMaterials as M } from './materials';
import type { GraphicsQuality } from '../../types';

/**
 * Places every building, tree, light and vehicle seen in the reference (positions
 * measured from vanishing-point offsets in docs/reference/wuse2_street_life.webp),
 * then merges geometry per material. Returns colliders for the playable area.
 */

export interface StreetColliders {
  boxes: Box[];
  /** Interior rooms (street frame, h = ceiling height above the floor). */
  rooms?: Box[];
  cylinders: { s: number; u: number; r: number; h: number; label: string }[];
}

const DENSITY: Record<GraphicsQuality, number> = { low: 0.55, medium: 0.8, high: 1 };

function materialFor(key: string): THREE.Material {
  if (key.startsWith('storefront')) return M.storefront(Number(key.slice(10)));
  const lookup: Record<string, () => THREE.Material> = {
    plasterCream: M.plasterCream, plasterWarm: M.plasterWarm, plasterWhite: M.plasterWhite, plasterGrey: M.plasterGrey,
    pillar: M.pillar, cladding: M.cladding, stone: M.stone, brick: M.brick, timber: M.timber, darkTrim: M.darkTrim,
    fenceMetal: M.fenceMetal, windows: M.windows, signBand: M.signBand, planterConcrete: M.planterConcrete,
    planterGrey: M.planterGrey, planting: M.planting, bark: M.bark, palmTrunk: M.palmTrunk, leavesShade: M.leavesShade,
    leavesAcacia: M.leavesAcacia, leavesShrub: M.leavesShrub, leavesTopiary: M.leavesTopiary, frond: M.frond,
    pole: M.pole, lampHead: M.lampHead, solarPanel: M.solarPanel, carPaint: M.carPaint, carGlass: M.carGlass,
    carTyre: M.carTyre, carLight: M.carLight, kerbStone: M.kerbStone,
  };
  return (lookup[key] ?? M.plasterGrey)();
}

/** Mama Chidi Boutique & Provisions (enterable), left side behind the reference view. */
export { SHOP } from '../buildings/mamaChidi';
/** Gaps left in the parking row so the apron and shopfronts are reachable on foot. */
export const PARKING_AISLES = [24, 47];

const ALPHA_KEYS = new Set(['leavesShade', 'leavesAcacia', 'leavesShrub', 'leavesTopiary', 'frond']);
const NO_SHADOW_CAST = new Set(['windows', 'storefront0', 'storefront1', 'storefront2', 'planting', 'carLight']);

export function buildStreet(quality: GraphicsQuality) {
  const b = new GeometryBatcher();
  const density = DENSITY[quality];
  const colliders: StreetColliders = { boxes: [], cylinders: [] };
  const fencePlanters: { s: number; u: number }[] = [];

  // ---------------- Left: compound fence, houses, palms ----------------
  // Fence runs either side of Mama Chidi's shop, whose frontage sits on the fence line.
  // Segments keep the original 3.2 m pillar grid (unchanged in the reference view).
  buildFence(b, -40, SHOP.fenceGapStart, quality === 'low' ? 45 : 80, fencePlanters, colliders.boxes);
  // The starter-home gate leaves one bay open between existing pillars (grid unchanged).
  buildFence(b, SHOP.fenceGapEnd, HOME_GATE.s0, quality === 'low' ? 45 : 80, fencePlanters, colliders.boxes);
  buildFence(b, HOME_GATE.s1, 150, quality === 'low' ? 45 : 80, fencePlanters, colliders.boxes);
  for (const ps of [HOME_GATE.s0, HOME_GATE.s1]) {
    // Gate pillars (the fence colliders stop at pillar centres).
    colliders.boxes.push({ s0: ps - 0.33, s1: ps + 0.33, u0: SECTION.fenceU - 0.4, u1: SECTION.fenceU + 0.35, h: 2.9, label: 'Compound fence' });
  }
  // Short wall returns closing the slots between the end pillars and the shop walls.
  for (const [a0, a1] of [[SHOP.fenceGapStart + 0.33, SHOP.s0], [SHOP.s1, SHOP.fenceGapEnd - 0.33]]) {
    b.add('pillar', meterBox(0.5, 2.7, a1 - a0 + 0.02), streetMatrix((a0 + a1) / 2, SHOP.frontU - 0.1, HEIGHTS.sidewalkLeft + 1.35));
  }
  // Enterable: walls with a real doorway gap and solid fixtures (same definition as the rendered shell),
  // plus the short wall returns between the end pillars and the shop.
  colliders.boxes.push(...buildingColliders(MAMA_CHIDI));
  colliders.rooms = [interiorBox(MAMA_CHIDI)];
  colliders.boxes.push({ s0: SHOP.fenceGapStart, s1: SHOP.s0, u0: SHOP.frontU - 0.35, u1: SHOP.frontU + 0.15, h: 2.7, label: 'Compound fence' });
  colliders.boxes.push({ s0: SHOP.s1, s1: SHOP.fenceGapEnd, u0: SHOP.frontU - 0.35, u1: SHOP.frontU + 0.15, h: 2.7, label: 'Compound fence' });
  const houses: [number, number, number, number, 2 | 3, 'slab' | 'hipped', 'plasterCream' | 'plasterWarm' | 'plasterWhite'][] = [
    // s, length, depth, frontU, floors, roof, wall
    [-10, 15, 13, -15.5, 2, 'hipped', 'plasterWarm'],
    [33, 14, 13, -17.0, 3, 'hipped', 'plasterCream'],
    [51, 14, 13, -16.2, 3, 'hipped', 'plasterWhite'],
    [68, 13, 12, -15.8, 3, 'slab', 'plasterCream'],
    [85, 15, 12, -16.4, 3, 'hipped', 'plasterWarm'],
    [104, 15, 12, -16.0, 3, 'slab', 'plasterCream'],
    [123, 14, 12, -16.5, 3, 'hipped', 'plasterWhite'],
    [142, 15, 12, -16.0, 2, 'slab', 'plasterCream'],
  ];
  houses.forEach(([s, length, depth, frontU, floors, roof, wall], i) =>
    buildHouse(b, { s, length, depth, frontU, floors, roof, wall, seed: 100 + i, detail: s < 95 }, colliders.boxes)
  );
  // Yard paving behind the fence (kept clear of the starter home's floor)
  const pave = (s0: number, s1: number) => b.add('plasterGrey', meterBox(3.6, 0.04, s1 - s0), streetMatrix((s0 + s1) / 2, -13.1, HEIGHTS.sidewalkLeft + 0.02));
  pave(-40, HOME_PLOT.s0);
  pave(HOME_PLOT.s1, 150);

  // ---------------- Starter home plot (enterable) ----------------
  {
    const frontU = STARTER_HOME.anchor.u + STARTER_HOME.width / 2; // u of the home's front wall
    const wallH = 2.4;
    const base = HEIGHTS.sidewalkLeft;
    const fenceIn = SECTION.fenceU - 0.35;
    // Front yard paving between the fence and the house, and a path from the gate to the door.
    b.add('plasterGrey', meterBox(fenceIn - frontU, 0.04, HOME_PLOT.s1 - HOME_PLOT.s0), streetMatrix((HOME_PLOT.s0 + HOME_PLOT.s1) / 2, (fenceIn + frontU) / 2, base + 0.02));
    b.add('stone', meterBox(fenceIn - frontU + 0.02, 0.05, 1.6), streetMatrix((HOME_GATE.s0 + HOME_GATE.s1) / 2, (fenceIn + frontU) / 2, base + 0.03));
    // Side and back compound walls close the plot (the fence is its front).
    const plotWall = (s0: number, s1: number, u0: number, u1: number) => {
      b.add('plasterWhite', meterBox(u1 - u0, wallH, s1 - s0), streetMatrix((s0 + s1) / 2, (u0 + u1) / 2, base + wallH / 2));
      b.add('pillar', meterBox(u1 - u0 + 0.06, 0.12, s1 - s0 + 0.06), streetMatrix((s0 + s1) / 2, (u0 + u1) / 2, base + wallH + 0.06));
      colliders.boxes.push({ s0, s1, u0, u1, h: wallH, label: 'Compound fence' });
    };
    plotWall(HOME_PLOT.s0 - 0.25, HOME_PLOT.s0, HOME_PLOT.uBack - 0.25, fenceIn);
    plotWall(HOME_PLOT.s1, HOME_PLOT.s1 + 0.25, HOME_PLOT.uBack - 0.25, fenceIn);
    plotWall(HOME_PLOT.s0, HOME_PLOT.s1, HOME_PLOT.uBack - 0.25, HOME_PLOT.uBack);
    colliders.boxes.push(...buildingColliders(STARTER_HOME));
    colliders.rooms!.push(interiorBox(STARTER_HOME));
  }

  // Palms inside the compounds, leaning over the fence (feather palms), and areca clumps in planters.
  const palmSpots: [number, number, number][] = [
    [-20, -12.6, 5.5], [-6, -13.0, 6.2], [3, -12.4, 6.8], [19, -12.5, 6.0], [27, -12.9, 4.8],
    [40, -12.6, 6.4], [47, -13.2, 4.5], [58, -12.7, 5.8], [75, -12.8, 6.2], [93, -12.7, 5.5], [112, -12.9, 6.0],
  ];
  palmSpots.forEach(([s, u, h], i) => buildPalm(b, at(s, u, HEIGHTS.sidewalkLeft), { seed: 300 + i, height: h, density, fronds: 13 }));
  fencePlanters.forEach((p, i) => {
    const r = seededRandom(400 + i);
    const base = at(p.s, p.u, HEIGHTS.sidewalkLeft + 0.55);
    if (r() > 0.45 && p.s < 90) buildPalm(b, base, { seed: 420 + i, height: 1.4 + r() * 1.2, density, fronds: 9 });
    buildShrub(b, base, 0.6, 0.6, 450 + i, density);
  });
  // Large concrete planter at the fence base, bottom-left of the reference frame
  b.add('planterConcrete', meterBox(0.8, 0.62, 2.2), streetMatrix(4.2, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.31));
  buildShrub(b, at(4.2, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.62), 0.9, 0.8, 480, density);
  buildPalm(b, at(4.6, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.62), { seed: 481, height: 1.8, density, fronds: 11 });
  colliders.boxes.push({ s0: 3.1, s1: 5.3, u0: SECTION.fenceU, u1: SECTION.fenceU + 0.85, h: 0.62, label: 'Planter' });
  // Planting bed at the very front left of the reference
  b.add('planting', meterBox(1.6, 0.06, 3.0), streetMatrix(1.5, -10.3, HEIGHTS.sidewalkLeft));
  buildShrub(b, at(1.5, -10.3, HEIGHTS.sidewalkLeft), 1.2, 1.1, 470, density);

  // ---------------- Left sidewalk: tree row with planted pits ----------------
  const treeS = [-33, -23, -13, -3, 7.7, 17.5, 27, 36.5, 46, 56, 66, 77, 88, 100, 112, 125, 140, 160, 180, 200, 225];
  treeS.forEach((s, i) => {
    const r = seededRandom(500 + i);
    // Trunk ~1 m inside the stone kerb, in a flush planted pit whose road-side edge
    // nearly meets the kerb (reference foreground tree).
    const kerbU = leftKerbBounds(s).kerb;
    const u = kerbU - 1.0 + (r() - 0.5) * 0.25;
    const pitU = kerbU - 0.78;
    const base = at(s, u, HEIGHTS.sidewalkLeft);
    const height = s < 10 && s > 0 ? 12.8 : 9.5 + r() * 2.5;
    const far = s > 130;
    // Lean crowns away from the road beyond the foreground so the vista stays open.
    const lean: [number, number] | undefined = s > 20 ? [-0.6, 0] : undefined;
    buildShadeTree(b, base, { seed: 520 + i, height, density: far ? density * 0.6 : density, lean });
    b.add('kerbStone', meterBox(1.36, 0.06, 2.7), streetMatrix(s - 0.3, pitU, HEIGHTS.sidewalkLeft));
    b.add('planting', meterBox(1.24, 0.04, 2.58), streetMatrix(s - 0.3, pitU, HEIGHTS.sidewalkLeft + 0.02));
    if (s < 100) buildShrub(b, at(s - 0.3, pitU, HEIGHTS.sidewalkLeft + 0.03), 0.95, 0.55, 560 + i, density);
    colliders.cylinders.push({ s, u, r: 0.3, h: 4, label: 'Street tree' });
  });

  // ---------------- Streetlights ----------------
  for (const s of [-32, -2, 28, 58, 88, 118, 148, 178, 210]) {
    const u = leftKerbBounds(s).kerb - 0.35;
    buildSolarLight(b, s, u, HEIGHTS.sidewalkLeft, 1, 8.2);
    colliders.cylinders.push({ s, u, r: 0.16, h: 8, label: 'Solar streetlight' });
  }
  for (const s of [-17, 45, 75, 105, 135, 165, 195, 230]) {
    buildSolarLight(b, s, 2.95, HEIGHTS.sidewalkRight, -1, 8.0);
    colliders.cylinders.push({ s, u: 2.95, r: 0.16, h: 8, label: 'Solar streetlight' });
  }

  // ---------------- Right: commercial frontage ----------------
  const blocks: [number, number, CommercialStyle][] = [
    [-26, 16, 'white2'], [-6, 20, 'cream3'], [24, 20, 'cream3'], [40, 12, 'darkClad'], [53, 14, 'glassBay'],
    [64, 8, 'white2'], [79, 18, 'brick'], [98, 16, 'cream2'], [115, 14, 'white2'], [132, 16, 'cream3'],
  ];
  blocks.forEach(([s, length, style], i) =>
    buildCommercial(
      b,
      // Iya Bisi's Kitchen occupies part of the ground floor of the s = 24 block.
      { s, length, depth: 14, style, seed: 600 + i, detail: s < 70, groundCutout: s === RESTAURANT.anchor.s ? RESTAURANT_SLOT : undefined },
      colliders.boxes
    )
  );
  colliders.boxes.push(...buildingColliders(RESTAURANT));
  colliders.rooms!.push(interiorBox(RESTAURANT));
  // The playable area now reaches into the restaurant (PLAYABLE.uMax), so close the
  // alleys between commercial blocks at the shopfront line.
  const spans = blocks.map(([s, length]) => [s - length / 2, s + length / 2] as const).sort((p, q) => p[0] - q[0]);
  let gapStart = -40;
  for (const [s0, s1] of [...spans, [160, 160] as const]) {
    if (s0 > gapStart + 0.01) colliders.boxes.push({ s0: gapStart, s1: s0, u0: SECTION.commercialFrontU + 1.4, u1: 30, h: 3, label: 'Back of arcade' });
    gapStart = Math.max(gapStart, s1);
  }

  // Topiary in a square planter on the right sidewalk (reference centre-right)
  b.add('planterGrey', meterBox(1.15, 0.5, 1.15), streetMatrix(17.3, 3.45, HEIGHTS.sidewalkRight + 0.25));
  buildTopiary(b, at(17.3, 3.45, HEIGHTS.sidewalkRight + 0.4), 2.7, 700, density);
  colliders.boxes.push({ s0: 16.7, s1: 17.9, u0: 2.85, u1: 4.05, h: 3, label: 'Topiary planter' });
  // Small planted strip by the parking apron
  b.add('planting', meterBox(0.7, 0.08, 6), streetMatrix(30, 7.25, HEIGHTS.apron));
  buildShrub(b, at(30, 7.25, HEIGHTS.apron), 0.5, 0.4, 710, density);

  // Umbrella trees by the parking and right-side street trees further on
  buildUmbrellaTree(b, at(29, 14.0, HEIGHTS.apron), { seed: 720, height: 8.4, density });
  colliders.cylinders.push({ s: 29, u: 14.0, r: 0.3, h: 3, label: 'Shade tree' });
  // Right-side trees stand back at the apron edge so their crowns frame, not close, the vista.
  [[-10, 8.0], [58, 9.0], [76, 8.6], [92, 8.8], [108, 8.4], [126, 8.7], [150, 8.5], [175, 8.6], [205, 8.8]].forEach(([s, u], i) => {
    if (i % 2) buildUmbrellaTree(b, at(s, u, HEIGHTS.apron), { seed: 730 + i, height: 6.0, density: density * 0.8 });
    else buildShadeTree(b, at(s, u, HEIGHTS.apron), { seed: 740 + i, height: 7.0, density: density * 0.8 });
    colliders.cylinders.push({ s, u, r: 0.25, h: 3, label: 'Shade tree' });
  });

  // ---------------- Vehicles ----------------
  const paints = ['#202226', '#b9bcbf', '#3a3d42', '#e8e8e6', '#141516', '#8d9196', '#5a5f66', '#d9d6cf'];
  const r = seededRandom(800);
  for (let s = -22; s < 62; s += 2.7) {
    if (r() < 0.22) continue; // empty bays
    const kind: VehicleKind = r() > 0.45 ? 'suv' : 'sedan';
    const paint = paints[Math.floor(r() * paints.length)];
    // Two pedestrian aisles through the parking row (draw order above is unchanged).
    if (PARKING_AISLES.some((a) => Math.abs(s - a) < 1.5)) continue;
    placeVehicle(b, s, 11.4, HEIGHTS.apron, kind, paint, -Math.PI / 2);
    colliders.boxes.push({ s0: s - 1.0, s1: s + 1.0, u0: 9.0, u1: 13.8, h: 1.7, label: 'Parked car' });
  }
  const traffic: [number, number, VehicleKind, string, number][] = [
    // Right lane moves away from the camera, left lane is oncoming (positions from the reference).
    [14.5, -0.3, 'suv', '#1b1c1f', 0],
    [44, -3.0, 'sedan', '#c3c5c7', Math.PI],
    [62, 0.5, 'suv', '#2b2d31', 0],
    [74, -3.1, 'suv', '#151618', Math.PI],
    [92, 0.4, 'sedan', '#e3e3e0', 0],
    [108, 0.6, 'suv', '#202124', 0],
    [128, -3.0, 'sedan', '#9fa3a8', Math.PI],
    [150, 0.4, 'sedan', '#3c3f44', 0],
  ];
  traffic.forEach(([s, u, kind, paint, yaw]) => {
    placeVehicle(b, s, u, 0, kind, paint, yaw);
    colliders.boxes.push({ s0: s - 2.4, s1: s + 2.4, u0: u - 1.0, u1: u + 1.0, h: 1.8, label: 'Car' });
  });

  // ---------------- Far end: apartment blocks at the vanishing point ----------------
  buildApartment(b, 172, -20, 24, 4, 900, 'left');
  buildApartment(b, 200, -19, 20, 5, 901, 'left');
  buildApartment(b, 186, 22, 26, 4, 902, 'right');
  buildApartment(b, 240, -14, 26, 4, 903, 'left');
  buildApartment(b, 252, 18, 22, 5, 904, 'right');
  buildApartment(b, 300, -12, 28, 4, 905, 'left');
  buildApartment(b, 310, 16, 24, 4, 906, 'right');
  // Distant tree belt lining the far road
  for (let s = 240; s < 330; s += 11) {
    buildShadeTree(b, at(s, -7.5, 0.2), { seed: 950 + s, height: 8, density: density * 0.45 });
    buildShadeTree(b, at(s + 5, 6.5, 0.2), { seed: 990 + s, height: 7.5, density: density * 0.45 });
  }

  return { geometries: b.build(), colliders };
}

/** Renders the merged street geometry (one mesh per material). */
export const StreetContent: React.FC<{ quality: GraphicsQuality; onColliders?: (c: StreetColliders) => void }> = ({ quality, onColliders }) => {
  const built = useMemo(() => buildStreet(quality), [quality]);

  useLayoutEffect(() => {
    onColliders?.(built.colliders);
  }, [built, onColliders]);
  useLayoutEffect(() => () => built.geometries.forEach((g) => g.dispose()), [built]);

  const depthMaterials = useMemo(() => {
    const map = new Map<string, THREE.MeshDepthMaterial>();
    for (const key of ALPHA_KEYS) {
      const src = materialFor(key) as THREE.MeshStandardMaterial;
      map.set(key, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: src.map, alphaTest: src.alphaTest }));
    }
    return map;
  }, []);

  return (
    <group>
      {[...built.geometries].map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key)}
          castShadow={!NO_SHADOW_CAST.has(key)}
          receiveShadow
          customDepthMaterial={depthMaterials.get(key)}
        />
      ))}
    </group>
  );
};
