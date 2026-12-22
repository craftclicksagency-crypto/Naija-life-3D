import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { physicsWorld } from '../../engine/physics/collision';
import { wetWithRain } from '../../engine/sky/nightLights';
import { earthTexture } from '../components/earthTexture';
import { markShadowsDirty } from '../wuse2/geo/shadowDirty';
import { tileStore } from '../wuse2/tiles/tileStore';
import type { LoadedTile } from '../wuse2/tiles/tileData';
import { LANE_H, TOWN_ALLOWED, TOWN_CENTRE, TOWN_LANE, TOWN_LANE_WIDTH, TOWN_MODEL, TOWN_RECT, TOWN_STREET_V, TOWN_TILE, TOWN_Y, TOWN_YAW, townToWorld, type TownData } from './townPlan';

/**
 * The town at Adzope Crescent (townPlan.ts): the owner's model on its levelled ground, with its lane to the real street. There only
 * while its section is loaded, and only in the owner's own game (TOWN_ALLOWED). Its small things are drawn near the player only.
 */
const SHOW = 480, HIDE = 540, PREFIX = 'adz_';
const mats = {
  earth: new THREE.MeshStandardMaterial({ color: '#9a6a46', roughness: 1 }),
  road: new THREE.MeshStandardMaterial({ color: '#b4865f', roughness: 1 }),
};
mats.earth.map = mats.road.map = earthTexture();

/** A town-metre rectangle laid on the ground. */
function draped(t: LoadedTile, [u0, v0, u1, v1]: number[], lift: number, step: number) {
  const nu = Math.ceil((u1 - u0) / step), nv = Math.ceil((v1 - v0) / step), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = u0 + ((u1 - u0) * i) / nu, v = v0 + ((v1 - v0) * j) / nv, [x, z] = townToWorld(u, v);
    pos.push(x, t.groundY(x, z) + lift, z); uv.push(u / 7, v / 7);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function addColliders(d: TownData) {
  d.solids.forEach((s, i) => physicsWorld.addPolygon(`${PREFIX}s${i}`, s.p.map(([u, v]) => townToWorld(u, v)), TOWN_Y + s.y0 - 0.3, TOWN_Y + s.y1, s.n));
  d.ledges.forEach(([a, b, c, e, lo, hi], i) => physicsWorld.addSegment(`${PREFIX}l${i}`, townToWorld(a, b), townToWorld(c, e), 0.16, TOWN_Y + lo - 0.3, TOWN_Y + hi, 'Ledge'));
  return () => physicsWorld.removeById(PREFIX);
}

const Model: React.FC<{ propsNear: boolean; lowQuality: boolean }> = ({ propsNear, lowQuality }) => {
  const { scene } = useGLTF(TOWN_MODEL);
  const { town, small } = useMemo(() => {
    const part = (id: string) => { const g = scene.getObjectByName(id)!; g.traverse((o) => { const m = o as THREE.Mesh, n = (m.material as THREE.Material | undefined)?.name; if (n === 'earth') m.material = mats.earth; else if (n === 'road') m.material = mats.road; }); return g; };
    return { town: part('town'), small: part('props') };
  }, [scene]);
  useLayoutEffect(() => {
    town.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    small.traverse((o) => { o.castShadow = !lowQuality; o.receiveShadow = true; });
    small.visible = propsNear;
    markShadowsDirty();
  }, [town, small, propsNear, lowQuality]);
  return <group position={[TOWN_CENTRE[0], TOWN_Y, TOWN_CENTRE[1]]} rotation={[0, TOWN_YAW, 0]}><primitive object={town} dispose={null} /><primitive object={small} dispose={null} /></group>;
};

const Content: React.FC<{ t: LoadedTile; d: TownData; propsNear: boolean; lowQuality: boolean }> = ({ t, d, propsNear, lowQuality }) => {
  useLayoutEffect(() => { const off = addColliders(d); markShadowsDirty(); return off; }, [d]);
  const g = useMemo(() => ({
    earth: draped(t, [TOWN_RECT[0] - 8, TOWN_RECT[1] - 8, TOWN_RECT[2] + 8, TOWN_RECT[3] + 8], 0, 2),
    road: draped(t, [TOWN_LANE[0], TOWN_STREET_V - TOWN_LANE_WIDTH / 2, TOWN_LANE[1], TOWN_STREET_V + TOWN_LANE_WIDTH / 2], LANE_H, 1.5),
  }), [t]);
  useEffect(() => {
    const undo = [mats.earth, mats.road].map((m) => wetWithRain(m, 0.72));
    return () => { undo.forEach((f) => f()); g.earth.dispose(); g.road.dispose(); };
  }, [g]);
  return (
    <group name="adzope-crescent">
      <mesh geometry={g.earth} material={mats.earth} receiveShadow />
      <mesh geometry={g.road} material={mats.road} receiveShadow />
      <React.Suspense fallback={null}><Model propsNear={propsNear} lowQuality={lowQuality} /></React.Suspense>
    </group>
  );
};

export const AdzopeTown: React.FC<{ lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ lowQuality, focusRef }) => {
  useSyncExternalStore(tileStore.subscribe, tileStore.version, tileStore.version);
  const [state, setState] = useState({ near: false, small: false });
  const now = useRef(state), props = lowQuality ? 70 : 150;
  useFrame(() => {
    const d = Math.hypot(focusRef.current.x - TOWN_CENTRE[0], focusRef.current.z - TOWN_CENTRE[1]), s = now.current;
    const near = d < (s.near ? HIDE : SHOW), small = d < (s.small ? props + 25 : props);
    if (near !== s.near || small !== s.small) setState((now.current = { near, small }));
  });
  const t = TOWN_ALLOWED && state.near ? tileStore.list().find((q) => q.entry.id === TOWN_TILE) : undefined;
  return t?.town ? <Content t={t} d={t.town} propsNear={state.small} lowQuality={lowQuality} /> : null;
};
