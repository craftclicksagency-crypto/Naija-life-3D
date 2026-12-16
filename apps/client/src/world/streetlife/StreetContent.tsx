import { UploadedTrees, type TreeModel, type TreeSite } from '../UploadedTrees';
import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GeometryBatcher, meterBox, streetMatrix } from './batcher';
import { Box, buildCommercial, buildFence, buildHouse, CommercialStyle } from './architecture';
import { at, buildShrub, buildTopiary } from './landscape';
import { buildSolarLight } from './props';
import { VEHICLE_PLACEMENTS, vehicleCollider } from '../vehicles/vehiclePlacements';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { HEIGHTS, PLAYABLE, SECTION, leftKerbBounds, seededRandom } from './layout';
import { MAMA_CHIDI, SHOP } from '../buildings/mamaChidi';
import { buildingColliders, interiorBox } from '../buildings/enterable';
import { RESTAURANT, RESTAURANT_SLOT } from '../buildings/restaurant';
import { HOME_GATE, HOME_PLOT, STARTER_HOME } from '../buildings/starterHome';
import { ESTATE_ADDITIONS, EXTENSION_END, LEFT_FRONT_U, STREET_PROPS, estateCollision } from '../buildings/estateAdditions';
import { streetMaterials as M } from './materials';
import { J2_CUT } from './estateRoads';
import { buildEstateRoadFurniture } from './estateRoadFurniture';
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
    pole: M.pole, lampHead: M.lampHead, solarPanel: M.solarPanel, kerbStone: M.kerbStone, roadPaint: M.roadPaint,
  };
  return (lookup[key] ?? M.plasterGrey)();
}

/** Mama Chidi Boutique & Provisions (enterable), left side behind the reference view. */
export { SHOP } from '../buildings/mamaChidi';
/** Gaps left in the parking row so the apron and shopfronts are reachable on foot. */
export { PARKING_AISLES } from '../vehicles/vehiclePlacements';

const ALPHA_KEYS = new Set(['leavesShade', 'leavesAcacia', 'leavesShrub', 'leavesTopiary', 'frond']);
const NO_SHADOW_CAST = new Set(['windows', 'storefront0', 'storefront1', 'storefront2', 'planting']);

/**
 * The compound fence keeps its open railings to its end at s 150 on every quality: the player walks the
 * whole fence, and a solid panel past a cut-off read as a black wall (the railings are one merged mesh,
 * about 6k triangles more).
 */
const FENCE_DETAIL_END = 150;

export function buildStreet(quality: GraphicsQuality) {
  const b = new GeometryBatcher();
  const trees: TreeSite[] = [];
  const tree = (p: THREE.Vector3, height: number, model: TreeModel) => {
    trees.push({ x:p.x, y:p.y, z:p.z, height, model, yaw:trees.length*2.4 });
  };
  const density = DENSITY[quality];
  const colliders: StreetColliders = { boxes: [], cylinders: [] };
  const fencePlanters: { s: number; u: number }[] = [];

  // ---------------- Left: compound fence, houses, palms ----------------
  // Fence runs either side of Mama Chidi's shop, whose frontage sits on the fence line.
  // Segments keep the original 3.2 m pillar grid (unchanged in the reference view).
  buildFence(b, -40, SHOP.fenceGapStart, FENCE_DETAIL_END, fencePlanters, colliders.boxes);
  // The starter-home gate leaves one bay open between existing pillars (grid unchanged).
  buildFence(b, SHOP.fenceGapEnd, HOME_GATE.s0, FENCE_DETAIL_END, fencePlanters, colliders.boxes);
  buildFence(b, HOME_GATE.s1, 150, FENCE_DETAIL_END, fencePlanters, colliders.boxes);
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
  palmSpots.forEach(([s, u, h]) => tree(at(s, u, HEIGHTS.sidewalkLeft), h, 'palm'));
  fencePlanters.forEach((p, i) => {
    const r = seededRandom(400 + i);
    const base = at(p.s, p.u, HEIGHTS.sidewalkLeft + 0.55);
    if (r() > 0.45 && p.s < 90) tree(base, 1.4 + r()*1.2, 'palm');
    buildShrub(b, base, 0.6, 0.6, 450 + i, density);
  });
  // Large concrete planter at the fence base, bottom-left of the reference frame
  b.add('planterConcrete', meterBox(0.8, 0.62, 2.2), streetMatrix(4.2, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.31));
  buildShrub(b, at(4.2, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.62), 0.9, 0.8, 480, density);
  tree(at(4.6, SECTION.fenceU + 0.42, HEIGHTS.sidewalkLeft + 0.62), 1.8, 'palm');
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
    tree(base, height, i % 4 === 1 ? 'conifer' : 'urban');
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
  // The owner's uploaded buildings on the street's extension (s 154 on): solid, with their rooms and furniture.
  for (const def of ESTATE_ADDITIONS) {
    const c = estateCollision(def);
    colliders.boxes.push(...c.boxes);
    colliders.rooms!.push(...c.rooms);
  }
  for (const p of STREET_PROPS) {
    colliders.boxes.push({ s0: p.s - p.length / 2, s1: p.s + p.length / 2, u0: p.u - p.depth / 2, u1: p.u + p.depth / 2, h: p.height, label: p.model.split('/')[1] });
  }
  // The playable area now reaches into the restaurant (PLAYABLE.uMax), so close the
  // alleys between commercial blocks at the shopfront line.
  const spans = [
    ...blocks.map(([s, length]) => [s - length / 2, s + length / 2] as const),
    ...ESTATE_ADDITIONS.filter((d) => d.side === 'right').map((d) => [d.s0, d.s1] as const),
  ].sort((p, q) => p[0] - q[0]);
  let gapStart = -40;
  for (const [s0, s1] of [...spans, [EXTENSION_END + 4, EXTENSION_END + 4] as const]) {
    // the gap before the Estate Clinic (s 140 … 154) is Clinic Road's mouth (estateRoads.ts J2): left open
    const clinicRoad = gapStart < J2_CUT.s1 && s0 > J2_CUT.s0;
    if (s0 > gapStart + 0.01 && !clinicRoad) colliders.boxes.push({ s0: gapStart, s1: s0, u0: SECTION.commercialFrontU + 1.4, u1: 30, h: 3, label: 'Back of arcade' });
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
  tree(at(29, 14.0, HEIGHTS.apron), 8.4, 'conifer');
  colliders.cylinders.push({ s: 29, u: 14.0, r: 0.3, h: 3, label: 'Shade tree' });
  // Right-side trees stand back at the apron edge so their crowns frame, not close, the vista.
  // (The tree at s 150 moved to s 156, out of Clinic Road's mouth: Phase 1 Stage B, approved.)
  [[-10, 8.0], [58, 9.0], [76, 8.6], [92, 8.8], [108, 8.4], [126, 8.7], [156, 8.5], [175, 8.6], [205, 8.8]].forEach(([s, u], i) => {
    tree(at(s, u, HEIGHTS.apron), 6.5, i%2 ? 'urban' : 'pine');
    colliders.cylinders.push({ s, u, r: 0.25, h: 3, label: 'Shade tree' });
  });

  // ---------------- Vehicles ----------------
  // Rendered by world/vehicles/VehicleFleet from the supplied models; colliders come from
  // the same placements and each model's measured footprint.
  if (VEHICLE_MODELS_ACTIVE) colliders.boxes.push(...VEHICLE_PLACEMENTS.map(vehicleCollider));

  // ---------------- Extension: the homes' side, and the far end ----------------
  // The left verge past the compound fence is open; between the uploaded homes a garden hedge closes
  // each gap a little behind their front line (the right side's gaps close at the arcade line above).
  const homes = ESTATE_ADDITIONS.filter((d) => d.side === 'left').map((d) => [d.s0, d.s1] as const).sort((p, q) => p[0] - q[0]);
  // the compound behind the fence (which ends at s 150) stays closed from the open verge
  colliders.boxes.push({ s0: 149.6, s1: 150.1, u0: PLAYABLE.uMin - 2, u1: SECTION.fenceU, h: 2.9, label: 'Compound fence' });
  let hedgeFrom = 150;
  for (const [s0, s1] of [...homes, [EXTENSION_END + 4, EXTENSION_END + 4] as const]) {
    if (s0 > hedgeFrom + 0.01) {
      const len = s0 - hedgeFrom, mid = (hedgeFrom + s0) / 2, u = LEFT_FRONT_U - 1.2;
      b.add('planterConcrete', meterBox(0.9, 0.55, len), streetMatrix(mid, u, HEIGHTS.sidewalkLeft + 0.275));
      b.add('planting', meterBox(0.8, 0.04, len - 0.1), streetMatrix(mid, u, HEIGHTS.sidewalkLeft + 0.56));
      for (let k = 0; k < Math.floor(len / 0.9); k++) buildShrub(b, at(hedgeFrom + 0.45 + k * 0.9, u, HEIGHTS.sidewalkLeft + 0.58), 0.55, 0.9, 1200 + Math.round(hedgeFrom) + k, density);
      colliders.boxes.push({ s0: hedgeFrom, s1: s0, u0: PLAYABLE.uMin - 2, u1: u + 0.45, h: 1.4, label: 'Garden hedge' });
    }
    hedgeFrom = Math.max(hedgeFrom, s1);
  }
  // The street no longer ends in a low wall: past the last building it runs into the estate roundabout
  // (Phase 1 Stage B, approved 16 Dec 2026; the end wall at s 296.6 and the backdrop tree belt at
  // s 304 … 330 stood where the roundabout is). The estate roads' walls, gates, lights, trees and
  // markings are built here too (estateRoadFurniture.ts).
  buildEstateRoadFurniture(b, tree);

  return { geometries: b.build(), colliders, trees };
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
      <UploadedTrees sites={built.trees} />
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
