import { UploadedTrees } from '../UploadedTrees';
import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { streetMaterials as M } from './materials';
import type { StreetColliders } from './streetBuild';
import { holdStreet, streetFor } from './streetStore';
import { useLampPlace } from '../link/estateFrame';
import type { GraphicsQuality } from '../../types';
import { addLamps } from '../../engine/sky/nightLights';
import { lampsInBoxes } from '../sky/WorldSky';
import { lowEnd } from '../../engine/deviceProfile';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type { StreetColliders } from './streetBuild';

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
/**
 * Phones on the low-end profile: the plain-coloured street materials (no picture, nothing see-through) are drawn as two
 * meshes instead of one each, the colour of each kept per corner. Matte ones share one material, metal ones another;
 * gloss and metal amount become one shared value per group. Lamp placement still reads the separate lampHead geometry.
 */
const PLAIN_MATTE = ['kerbStone', 'roadPaint', 'timber', 'palmTrunk', 'planterGrey', 'signBand'];
const PLAIN_METAL = ['darkTrim', 'fenceMetal', 'pole', 'solarPanel', 'lampHead'];
const PLAIN_LOOK = {
  plainMatte: { keys: PLAIN_MATTE, roughness: 0.8, metalness: 0 },
  plainMetal: { keys: PLAIN_METAL, roughness: 0.45, metalness: 0.6 },
};
const plainMaterials = new Map<string, THREE.MeshStandardMaterial>();
function plainMaterial(group: keyof typeof PLAIN_LOOK) {
  let m = plainMaterials.get(group);
  if (!m) plainMaterials.set(group, (m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: PLAIN_LOOK[group].roughness, metalness: PLAIN_LOOK[group].metalness })));
  return m;
}

/** The geometries to draw: as built, or on low-end phones with the plain keys folded into two coloured meshes. */
export function drawnStreetGeometries(geometries: Map<string, THREE.BufferGeometry>, fold = lowEnd): Map<string, THREE.BufferGeometry> {
  if (!fold) return geometries;
  const out = new Map(geometries);
  for (const [group, look] of Object.entries(PLAIN_LOOK)) {
    const parts: THREE.BufferGeometry[] = [];
    for (const key of look.keys) {
      const g = geometries.get(key);
      if (!g) continue;
      const c = new THREE.Color(((materialFor(key) as THREE.MeshStandardMaterial).color));
      const part = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv'] as const) {
        const a = g.getAttribute(name);
        if (a) part.setAttribute(name, a);
      }
      const n = part.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      part.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      parts.push(part);
    }
    const merged = parts.length > 1 && parts.every((p) => p.getAttribute('uv') && p.getAttribute('normal')) ? mergeGeometries(parts, false) : null;
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    for (const key of look.keys) out.delete(key);
    out.set(group, merged);
  }
  return out;
}

const NO_SHADOW_CAST = new Set(['windows', 'storefront0', 'storefront1', 'storefront2', 'planting']);

/** Renders the merged street geometry (one mesh per material). */
export const StreetContent: React.FC<{ quality: GraphicsQuality; onColliders?: (c: StreetColliders) => void }> = ({ quality, onColliders }) => {
  // built beforehand in a worker (streetStore.ts), or here and now if nobody prepared it
  const built = useMemo(() => streetFor(quality), [quality]);

  useLayoutEffect(() => {
    onColliders?.(built.colliders);
  }, [built, onColliders]);
  const drawn = useMemo(() => drawnStreetGeometries(built.geometries), [built]);
  // the folded meshes are this component's own copies: free them when it goes
  useLayoutEffect(() => () => { for (const [key, g] of drawn) if (key in PLAIN_LOOK) g.dispose(); }, [drawn]);
  const placeLamps = useLampPlace();
  useLayoutEffect(() => { const heads = built.geometries.get('lampHead'); return heads ? addLamps(placeLamps(lampsInBoxes(heads))) : undefined; }, [built, placeLamps]);
  useLayoutEffect(() => holdStreet(built), [built]);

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
      {[...drawn].map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          material={key in PLAIN_LOOK ? plainMaterial(key as keyof typeof PLAIN_LOOK) : materialFor(key)}
          castShadow={!NO_SHADOW_CAST.has(key)}
          receiveShadow
          customDepthMaterial={depthMaterials.get(key)}
        />
      ))}
    </group>
  );
};
