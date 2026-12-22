import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { markShadowsDirtySoon } from './wuse2/geo/shadowDirty';
import { uploadInTurn } from '../engine/scene/warmScene';
import { followDaylight } from '../engine/sky/nightLights';

const models = ['urban', 'palm', 'pine', 'conifer'] as const;
export type TreeModel = typeof models[number];
export interface TreeSite {
  x: number; y: number; z: number; height: number; yaw: number;
  model?: TreeModel;
  species?: string;
}

// Matching the 3x3 depth atlas from tools/asset-pipeline/bake-trees.mjs.
// The central slices carry the trunk. The outer slices give the canopy depth.
export function treeGeometry(near: boolean, palm: boolean) {
  const pos: number[] = [], uv: number[] = [], indices: number[] = [];
  function plane(axis: number, row: number, col: number, offset: number) {
    const start = pos.length / 3;
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const x = u - .5, y = v - 4/512;
      if (axis === 0) pos.push(x,y,offset);
      else if (axis === 1) pos.push(offset,y,x);
      else pos.push(x,offset,v-.5);
      uv.push((col+u)/3, 1-(row+1-v)/3);
    }
    indices.push(start,start+1,start+2,start+2,start+3,start);
  }
  for (let axis=0;axis<2;axis++) {
    if (near) for (let i=0;i<3;i++) plane(axis,axis,i,(i-1)*.17);
    else plane(axis,2,axis+1,0);
  }
  if (near) plane(2,2,0,palm ? .78 : .71);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function TreeBatch({ model, sites }: { model: TreeModel; sites: TreeSite[] }) {
  const map = useLoader(THREE.TextureLoader, '/models/trees/'+model+'.webp');
  const gl = useThree((s) => s.gl);
  const [uploaded, setUploaded] = useState(false); // drawn once its picture is on the GPU
  const batches = useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map, side:THREE.DoubleSide, alphaTest:.35, toneMapped:false });
    const meshes = [true,false].map(near => {
      const batch = new THREE.InstancedMesh(treeGeometry(near,model==='palm'),material,sites.length);
      batch.castShadow = near;
      batch.count = 0;
      batch.frustumCulled = false; // camera-distance culled by instance below
      batch.name = model + (near ? '-near' : '-far');
      return batch;
    });
    const matrices = sites.map(t => new THREE.Matrix4().makeRotationY(t.yaw)
      .scale(new THREE.Vector3().setScalar(t.height)).setPosition(t.x,t.y-.015,t.z));
    return { meshes, material, matrices };
  },[sites,map,model]);
  useEffect(() => {
    let here = true; map.colorSpace = THREE.SRGBColorSpace;
    void uploadInTurn(gl,map).then(() => { if (here) { setUploaded(true); markShadowsDirtySoon(); } });
    return () => { here = false; };
  },[gl,map]);
  useEffect(() => followDaylight(batches.material),[batches]);
  useEffect(() => () => {
    batches.meshes.forEach(m => { m.dispose(); m.geometry.dispose(); });
    batches.material.dispose();
  },[batches]);
  const last = useRef(new THREE.Vector3(Infinity,Infinity,Infinity));
  useEffect(() => { last.current.x = Infinity; },[batches]);
  useFrame(({ camera }) => {
    const p = camera.position;
    if (p.distanceToSquared(last.current)<9) return;
    last.current.copy(p);
    const [near,far] = batches.meshes;
    near.count = far.count = 0;
    for(let i=0;i<sites.length;i++){
      const t = sites[i], d = (p.x-t.x)**2 + (p.z-t.z)**2;
      if (d > 310**2) continue;
      const mesh = d < 48**2 ? near : far;
      mesh.setMatrixAt(mesh.count++,batches.matrices[i]);
    }
    near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    markShadowsDirtySoon();
  });
  return <>{batches.meshes.map(m => <primitive key={m.name} object={m} visible={uploaded} />)}</>;
}

export function UploadedTrees({ sites }: { sites: TreeSite[] }) {
  const groups = useMemo(() => {
    const result: Record<TreeModel, TreeSite[]> = { urban:[], palm:[], pine:[], conifer:[] };
    for (const t of sites) {
      const kind = t.model ?? (t.species === 'palm' ? 'palm' : t.species === 'almond' ? 'pine'
        : t.species === 'flamboyant' ? 'conifer' : 'urban');
      result[kind].push(t);
    }
    return result;
  },[sites]);
  return <>{models.map(model => groups[model].length > 0 && (
    <Suspense key={model} fallback={null}><TreeBatch model={model} sites={groups[model]} /></Suspense>
  ))}</>;
}
