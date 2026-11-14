import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { TerrainGrid } from './geo/siteFns';

let cachedBaseWuse2TerrainGeo: THREE.BufferGeometry | null = null;

/**
 * Terrain mesh of a data window (Wuse II, or an expansion tile) from the same bilinear surface the roads
 * are draped on (5 m step). Neighbouring windows share their edge vertices (same grid and DEM).
 */
export const TerrainMesh: React.FC<{ T: TerrainGrid; groundY: (x: number, z: number) => number }> = ({ T, groundY }) => {
  const geo = useMemo(() => {
    const isBaseWuse2 = T.origin[0] === -2040 && T.origin[1] === -1620;
    if (isBaseWuse2 && cachedBaseWuse2TerrainGeo) return cachedBaseWuse2TerrainGeo;
    const STEP = 5, span = (T.size - 1) * T.step, n = Math.round(span / STEP) + 1;
    const g = new THREE.BufferGeometry(), pos: number[] = [], idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = T.origin[0] + i * STEP, z = T.origin[1] + j * STEP; pos.push(x, groundY(x, z) - 0.1, z); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, c, b, b, c, d); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    if (isBaseWuse2) {
      g.userData.shared = true;
      cachedBaseWuse2TerrainGeo = g;
    }
    return g;
  }, [T, groundY]);
  return (<mesh geometry={geo} receiveShadow><meshStandardMaterial color="#9c8f6d" roughness={1} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} /></mesh>);
};
