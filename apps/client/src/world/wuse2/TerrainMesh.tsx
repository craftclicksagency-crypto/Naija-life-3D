import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { TerrainGrid } from './geo/siteFns';
import { atOnce, type Job } from '../../engine/timeSlice';
import { T as WUSE2_TERRAIN } from './wuse2Data';

let cachedBaseWuse2Terrain: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } | null = null;
/** Terrain geometry prepared ahead (prepareTerrain), per terrain grid. */
const prepared = new WeakMap<TerrainGrid, THREE.BufferGeometry>();

function* terrainGeometry(T: TerrainGrid, groundY: (x: number, z: number) => number): Job<THREE.BufferGeometry> {
  const STEP = 5, span = (T.size - 1) * T.step, n = Math.round(span / STEP) + 1;
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let p = 0, q = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = T.origin[0] + i * STEP, z = T.origin[1] + j * STEP;
      pos[p++] = x; pos[p++] = groundY(x, z) - 0.1; pos[p++] = z;
    }
    if (j % 8 === 7) yield;
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  yield;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  return g;
}
/** Wuse II's own terrain, built once and kept between visits. */
export function* prepareWuse2Terrain(T: TerrainGrid, groundY: (x: number, z: number) => number): Job<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }> {
  if (!cachedBaseWuse2Terrain) {
    const geo = yield* terrainGeometry(T, groundY);
    const mat = new THREE.MeshStandardMaterial({ color: '#9c8f6d', roughness: 1, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 });
    geo.userData.shared = mat.userData.shared = true;
    cachedBaseWuse2Terrain ??= { geo, mat };
  }
  return cachedBaseWuse2Terrain;
}
/** An expansion tile's terrain, made ready before the tile joins the world. */
export function* prepareTerrain(T: TerrainGrid, groundY: (x: number, z: number) => number): Job {
  if (!prepared.has(T)) prepared.set(T, yield* terrainGeometry(T, groundY));
}

/**
 * Terrain mesh of a data window (Wuse II, or an expansion tile) from the same bilinear surface the roads
 * are draped on (5 m step). Neighbouring windows share their edge vertices (same grid and DEM).
 */
export const TerrainMesh: React.FC<{ T: TerrainGrid; groundY: (x: number, z: number) => number }> = ({ T, groundY }) => {
  const { geo, mat } = useMemo(() => {
    if (T === WUSE2_TERRAIN) return atOnce(prepareWuse2Terrain(T, groundY));
    return { geo: prepared.get(T) ?? atOnce(terrainGeometry(T, groundY)), mat: null };
  }, [T, groundY]);
  if (mat) return <mesh geometry={geo} material={mat} receiveShadow />;
  return (<mesh geometry={geo} receiveShadow><meshStandardMaterial color="#9c8f6d" roughness={1} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} /></mesh>);
};
