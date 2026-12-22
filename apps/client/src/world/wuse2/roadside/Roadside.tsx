import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { lowEnd } from '../../../engine/deviceProfile';
import { uploadInTurn } from '../../../engine/scene/warmScene';
import { addLamps, followDaylight, type Lamp } from '../../../engine/sky/nightLights';
import { treeGeometry } from '../../UploadedTrees';
import { solarLightGeometry } from '../geo/furnitureMeshes';
import { furnitureLamps } from '../geo/furnitureLamps';
import { markShadowsDirtySoon } from '../geo/shadowDirty';
import { ROADSIDE, roadsideOf, TREE_KINDS, type RoadsideSet, type RoadsideTree } from './roadsideData';

/**
 * Street lights and trees along the roads of the sections on show (roadsideData.ts). Every section shares the same few meshes
 * (one for the lights, a near and a far one for each kind of tree), filled with what stands near the camera: the number of draw
 * calls is the same for one section or ten. They are there from the first frame, empty, so their shaders are built while loading.
 */
const LIGHT_M = lowEnd ? 130 : 260, TREE_M = lowEnd ? 150 : 300, NEAR_M = lowEnd ? 22 : 42;
const LIGHTS = lowEnd ? 90 : 320, NEAR_TREES = lowEnd ? 24 : 90, FAR_TREES = lowEnd ? 160 : 600;
const same = (l: Lamp[]) => l;

type Spot = { x: number; z: number };
/** Where the camera is among the sections, when it has moved: the estate draws them turned and shifted. */
function useMoved(group: React.RefObject<THREE.Group | null>, what: unknown, then: (x: number, z: number) => void) {
  const last = useRef<{ x: number; z: number; what: unknown }>({ x: Infinity, z: Infinity, what: null }), p = useRef(new THREE.Vector3());
  useFrame(({ camera }) => {
    if (!group.current) return;
    const c = group.current.worldToLocal(p.current.copy(camera.position)), l = last.current;
    if (l.what === what && (c.x - l.x) ** 2 + (c.z - l.z) ** 2 < 16) return;
    l.x = c.x; l.z = c.z; l.what = what;
    then(c.x, c.z);
  });
}
const M = new THREE.Matrix4(), V = new THREE.Vector3();
/** The instances changed: only they go to the GPU. */
function sent(m: THREE.InstancedMesh, n: number) { m.count = n; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; }
const within = (t: Spot, x: number, z: number) => (t.x - x) ** 2 + (t.z - z) ** 2;

const Trees: React.FC<{ kind: number; sets: RoadsideSet[]; group: React.RefObject<THREE.Group | null> }> = ({ kind, sets, group }) => {
  const name = TREE_KINDS[kind], map = useLoader(THREE.TextureLoader, `/models/trees/${name}.webp`), gl = useThree((s) => s.gl);
  const sites = useMemo(() => sets.flatMap((s) => s.trees.filter((t) => t.kind === kind)), [sets, kind]);
  const [ready, setReady] = useState(false);
  const made = useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.35, toneMapped: false });
    const mesh = (near: boolean) => {
      const m = new THREE.InstancedMesh(treeGeometry(near, name === 'palm'), material, near ? NEAR_TREES : FAR_TREES);
      m.castShadow = near; m.frustumCulled = false; m.count = 0; m.name = `roadside-${name}-${near ? 'near' : 'far'}`;
      return m;
    };
    return { material, near: mesh(true), far: mesh(false) };
  }, [map, name]);
  useEffect(() => { let here = true; void uploadInTurn(gl, map).then(() => { if (here) setReady(true); }); return () => { here = false; }; }, [gl, map]);
  useEffect(() => followDaylight(made.material), [made]);
  useEffect(() => () => { for (const m of [made.near, made.far]) { m.dispose(); m.geometry.dispose(); } made.material.dispose(); }, [made]);
  useMoved(group, sites, (x, z) => {
    let near = 0, far = 0;
    const put = (m: THREE.InstancedMesh, i: number, t: RoadsideTree) => m.setMatrixAt(i, M.makeRotationY(t.yaw).scale(V.setScalar(t.height)).setPosition(t.x, t.y, t.z));
    for (const t of sites) {
      const d = within(t, x, z);
      if (d > TREE_M * TREE_M) continue;
      if (d < NEAR_M * NEAR_M && near < NEAR_TREES) put(made.near, near++, t); else if (far < FAR_TREES) put(made.far, far++, t);
    }
    sent(made.near, near); sent(made.far, far);
    markShadowsDirtySoon();
  });
  return <><primitive object={made.near} visible={ready} /><primitive object={made.far} visible={ready} /></>;
};

const Lights: React.FC<{ sets: RoadsideSet[]; group: React.RefObject<THREE.Group | null> }> = ({ sets, group }) => {
  const sites = useMemo(() => sets.flatMap((s) => s.lights), [sets]);
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(solarLightGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }), LIGHTS);
    m.castShadow = true; m.frustumCulled = false; m.count = 0; m.name = 'roadside-lights';
    return m;
  }, []);
  useEffect(() => () => { mesh.dispose(); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }, [mesh]);
  useMoved(group, sites, (x, z) => {
    let n = 0;
    for (const l of sites) if (n < LIGHTS && within(l, x, z) < LIGHT_M * LIGHT_M) mesh.setMatrixAt(n++, M.makeRotationY(l.yaw).setPosition(l.x, l.y, l.z));
    sent(mesh, n);
  });
  return <primitive object={mesh} />;
};

const lampsOf = new WeakMap<RoadsideSet, Lamp[]>();
/** `ids`: the sections on show. `place`: where their lamps hang in this world (the estate has its own coordinates). No real lights: the sky paints their pools and glows (engine/sky/nightGlow.ts). */
interface Props { ids: string[]; place?: (l: Lamp[]) => Lamp[] }
export const Roadside: React.FC<Props> = (p) => (ROADSIDE ? <Shown {...p} /> : null);
const Shown: React.FC<Props> = ({ ids, place = same }) => {
  const group = useRef<THREE.Group>(null), wanted = ids.join(' ');
  const [sets, setSets] = useState<RoadsideSet[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.all(wanted.split(' ').filter(Boolean).map(roadsideOf)).then((s) => { if (live) setSets(s); });
    return () => { live = false; };
  }, [wanted]);
  useEffect(() => {
    const undo = sets.map((s) => { let l = lampsOf.get(s); if (!l) lampsOf.set(s, (l = furnitureLamps(s.lights))); return addLamps(place(l)); });
    return () => undo.forEach((u) => u());
  }, [sets, place]);
  return (
    <group ref={group} name="roadside">
      <Lights sets={sets} group={group} />
      {TREE_KINDS.map((k, i) => <Suspense key={k} fallback={null}><Trees kind={i} sets={sets} group={group} /></Suspense>)}
    </group>
  );
};
