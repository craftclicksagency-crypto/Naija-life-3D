import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { streetMaterials as M } from './materials';
import type { MeshKey } from './estateRoadMesh';
import type { EstateRoadMeshMessage } from './estateRoads.worker';

/**
 * The estate roads' ground (Phase 1 Stage B): carriageways, footways, the roundabout island, the open
 * estate land and the kerb faces between them. Built in a worker (estateRoads.worker.ts) so loading
 * the estate never stalls a frame; until it arrives the backdrop ground shows (the physics ground does
 * not wait: it reads estateRoads.ts directly).
 */
const MATERIAL: Record<MeshKey, () => THREE.Material> = {
  asphalt: () => M.asphalt(),
  footway: () => M.slabsRight(),
  island: () => M.planting(),
  land: () => M.planting(),
  apron: () => M.apron(),
  kerb: () => M.kerbStone(),
};

export const EstateRoadSurfaces: React.FC<{ shadows?: boolean }> = ({ shadows = true }) => {
  const [data, setData] = useState<EstateRoadMeshMessage | null>(null);
  useEffect(() => {
    const w = new Worker(new URL('./estateRoads.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<EstateRoadMeshMessage>) => { setData(e.data); w.terminate(); };
    w.onerror = (e) => console.error('estate roads worker failed:', e.message || e);
    w.postMessage({});
    return () => w.terminate();
  }, []);
  const meshes = useMemo(() => {
    if (!data) return [];
    return data.meshes.map((m) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(m.uvs, 2));
      g.computeBoundingSphere();
      return { key: m.key, geometry: g };
    });
  }, [data]);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);
  return (
    <group name="estate-roads">
      {meshes.map((m) => (
        <mesh key={m.key} name={`estate-roads-${m.key}`} geometry={m.geometry} material={MATERIAL[m.key]()} receiveShadow={shadows} castShadow={false} />
      ))}
    </group>
  );
};
