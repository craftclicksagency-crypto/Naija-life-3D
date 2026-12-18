import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { TerrainGrid } from './geo/siteFns';
import { LINK_Y, onLink } from '../link/abujaLink';
import { inJunction } from '../link/linkJunction';

let cachedBaseWuse2TerrainGeo: THREE.BufferGeometry | null = null;
let cachedBaseWuse2TerrainMat: THREE.MeshStandardMaterial | null = null;

export function ensureWuse2TerrainResources(T: TerrainGrid, groundY: (x: number, z: number) => number) {
  if (!cachedBaseWuse2TerrainGeo) {
    const STEP = 5, span = (T.size - 1) * T.step, n = Math.round(span / STEP) + 1;
    const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = T.origin[0] + i * STEP, z = T.origin[1] + j * STEP;
        let y = groundY(x, z) - 0.1;
        if (underEstateLink(x, z)) y = Math.min(y, LINK_Y - 0.45);
        pos.push(x, y, z);
      }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.userData.shared = true;
    cachedBaseWuse2TerrainGeo = g;
  }
  if (!cachedBaseWuse2TerrainMat) {
    cachedBaseWuse2TerrainMat = new THREE.MeshStandardMaterial({ color: '#9c8f6d', roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
    cachedBaseWuse2TerrainMat.userData.shared = true;
  }
  return { geo: cachedBaseWuse2TerrainGeo, mat: cachedBaseWuse2TerrainMat };
}

/**
 * True when a terrain vertex (5 m grid) is inside or adjacent to the Estate Link corridor
 * south of the Wuse II data edge (z >= -1006, i.e. inside the south expansion tile wuse2-s1).
 * Depressing these vertices below LINK_Y prevents the tile's terrain, where it is higher than
 * the link, from burying the Estate Link asphalt, kerbs, and lane markings. Where the real
 * ground is lower, the link's retaining walls (LinkRoad) go down to it.
 */
function underEstateLink(x: number, z: number): boolean {
  if (z < -1008) return false;
  // Ahmadu Bello Way's opening (linkJunction.ts): the ground there is lifted to the link's level, never pushed down
  if (inJunction(x, z, 7)) return false;
  if (onLink(x, z)) return true;
  // Pad by 6 m (one 5 m grid cell) so triangles bordering the corridor slope down cleanly under the roadbed.
  return Boolean(
    onLink(x + 6, z) ||
    onLink(x - 6, z) ||
    onLink(x, z + 6) ||
    onLink(x, z - 6),
  );
}

/**
 * Terrain mesh of a data window (Wuse II, or an expansion tile) from the same bilinear surface the roads
 * are draped on (5 m step). Neighbouring windows share their edge vertices (same grid and DEM).
 */
export const TerrainMesh: React.FC<{ T: TerrainGrid; groundY: (x: number, z: number) => number }> = ({ T, groundY }) => {
  const isBaseWuse2 = T.origin[0] === -2040 && T.origin[1] === -1620;
  const { geo, mat } = useMemo(() => {
    if (isBaseWuse2) return ensureWuse2TerrainResources(T, groundY);
    const STEP = 5, span = (T.size - 1) * T.step, n = Math.round(span / STEP) + 1;
    const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = T.origin[0] + i * STEP, z = T.origin[1] + j * STEP;
        let y = groundY(x, z) - 0.1;
        if (underEstateLink(x, z)) y = Math.min(y, LINK_Y - 0.45);
        pos.push(x, y, z);
      }
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return { geo: g, mat: null };
  }, [isBaseWuse2, T, groundY]);
  if (mat) return <mesh geometry={geo} material={mat} receiveShadow />;
  return (<mesh geometry={geo} receiveShadow><meshStandardMaterial color="#9c8f6d" roughness={1} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} /></mesh>);
};
