import React, { Suspense, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { HEIGHTS, streetPoint, streetYaw, worldToStreet } from '../streetlife/layout';
import { BuildingFrame, BuildingShell } from './BuildingShell';
import { isInside } from './enterable';
import { COUNTER_SIZE, ESTATE_ADDITIONS, STREET_PROPS, type EstateBuilding } from './estateAdditions';
import { trackPlayer } from './estateInteractions';
import type { GraphicsQuality } from '../../types';

/**
 * The owner's uploaded buildings on the Estate street's extension (estateAdditions.ts), drawn as made:
 * one uniform scale, no cut-outs, no added doors or gates.
 *
 * Two copies of each model (tools/asset-pipeline/build-estate.mjs):
 *  - near: models/buildings/hq/<id>.glb, about 250k triangles and 2048 px textures, within NEAR_RADIUS;
 *  - far:  models/buildings/<id>.glb, about 24k–50k triangles and 1024 px, out to FAR_RADIUS.
 * On Low graphics only the far copy is used. Both load during play only and only near the player: the
 * opening cover waits for every pending loader, so loading them at start-up would hold the title screen.
 *
 * The furnished room inside each building is mounted only while the player is in it (it is reached
 * through "Enter": estateInteractions.ts), so it never shows through a model from outside.
 */

const NEAR_RADIUS = 48;
const FAR_RADIUS = 240;
const url = (id: string, near: boolean, folder = 'buildings') => `/models/${folder}/${near ? 'hq/' : ''}${id}.glb`;
export const ESTATE_ADDITION_URLS = ESTATE_ADDITIONS.flatMap((d) => [url(d.id, false), url(d.id, true)]);

const _st = { s: 0, u: 0 };

/** Distance from the player to a street point, re-evaluated each frame; state changes only across the thresholds. */
function useBand(s: number, u: number, playerRef: React.MutableRefObject<THREE.Vector3>, active: boolean, near: number, far: number) {
  const at = useMemo(() => streetPoint(s, u, 0), [s, u]);
  const band = useRef<0 | 1 | 2>(0); // 0 hidden, 1 far, 2 near
  const [shown, setShown] = useState<0 | 1 | 2>(0);
  useFrame(() => {
    const p = playerRef.current;
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    const b = band.current;
    let next: 0 | 1 | 2 = 0;
    if (active) {
      if (d < (b === 2 ? near + 10 : near)) next = 2;
      else if (d < (b >= 1 ? far + 20 : far)) next = 1;
    }
    if (next !== b) { band.current = next; setShown(next); }
  });
  return shown;
}

const mat = (color: string, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const LOOK: Record<EstateBuilding['use'], { wall: THREE.Material; floor: THREE.Material; ceiling: THREE.Material }> = {
  home: { wall: mat('#efe4d2'), floor: mat('#8a5a36', 0.6), ceiling: mat('#f7f2e8', 0.9) },
  shopping: { wall: mat('#f3f1ea'), floor: mat('#d9d4c8', 0.45), ceiling: mat('#fbfaf6', 0.9) },
  health: { wall: mat('#eef5f7'), floor: mat('#cfdde2', 0.4), ceiling: mat('#fbfdfe', 0.9) },
  work: { wall: mat('#eceff3'), floor: mat('#9aa3ad', 0.5), ceiling: mat('#f8f9fb', 0.9) },
};
const M = {
  fabric: mat('#5b6b7a', 0.95),
  cushion: mat('#7b8b99', 0.95),
  wood: mat('#6b4528', 0.7),
  dark: mat('#1b1d21', 0.35),
  metal: mat('#b8bcc2', 0.35, 0.6),
  white: mat('#f4f4f2', 0.5),
  goods: ['#d9480f', '#f59f00', '#2b8a3e', '#1971c2', '#c2255c'].map((c) => mat(c, 0.6)),
  light: new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff1d0', emissiveIntensity: 1.2 }),
  door: mat('#4a2f1d', 0.6),
};

/** One copy of a model (cloned: the Wuse II copies share the same file). */
function Model({ src }: { src: string }) {
  const { scene } = useGLTF(src);
  const copy = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    return c;
  }, [scene]);
  return <primitive object={copy} />;
}

/** The model at its footprint, front toward the street, at its own proportions. */
export function placement(def: EstateBuilding) {
  const at = streetPoint(def.s, def.centreU, def.baseY);
  const toStreet = streetPoint(def.s, def.centreU + (def.side === 'left' ? 1 : -1), def.baseY);
  return { position: [at.x, at.y, at.z] as [number, number, number], yaw: Math.atan2(toStreet.x - at.x, toStreet.z - at.z) };
}

export const BuildingModel: React.FC<{ id: string; band: 0 | 1 | 2; lowQuality: boolean; folder?: string }> = ({ id, band, lowQuality, folder }) => {
  if (band === 0) return null;
  const far = <Model src={url(id, false, folder)} />;
  if (band === 1 || lowQuality) return <Suspense fallback={null}>{far}</Suspense>;
  // the far copy stands in while the near copy loads
  return (
    <Suspense fallback={<Suspense fallback={null}>{far}</Suspense>}>
      <Model src={url(id, true, folder)} />
    </Suspense>
  );
};

/** A box in the room's local frame (x into the building, z along the street). */
function Box({ m, x, y, z, w, h, d }: { m: THREE.Material; x: number; y: number; z: number; w: number; h: number; d: number }) {
  return (
    <mesh position={[x, y, z]} material={m} castShadow receiveShadow>
      <boxGeometry args={[w, h, d]} />
    </mesh>
  );
}

/** The counter with products (props/counter.glb), scaled to COUNTER_SIZE, long side along the room's z. */
function Counter({ x, z }: { x: number; z: number }) {
  const { scene } = useGLTF('/models/props/counter.glb');
  const placed = useMemo(() => {
    const c = scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = box.getSize(new THREE.Vector3());
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { c, k: COUNTER_SIZE.length / size.x, lift: -box.min.y };
  }, [scene]);
  // model x (length) → room z; model front (+z) faces the door (room -x)
  return (
    <group position={[x, 0, z]} rotation={[0, -Math.PI / 2, 0]} scale={placed.k}>
      <primitive object={placed.c} position={[0, placed.lift, 0]} />
    </group>
  );
}

/** Furniture drawn on the room's fixture rectangles, so what you see is what you bump into. */
function Furniture({ def }: { def: EstateBuilding }) {
  const room = def.room;
  return (
    <>
      {room.fixtures.map((f, n) => {
        const { x0, x1, z0, z1 } = f.rect;
        const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const key = f.id + n;
        switch (f.id) {
          case 'sofa':
            return (
              <group key={key}>
                <Box m={M.fabric} x={cx} y={0.22} z={cz} w={w} h={0.44} d={d} />
                <Box m={M.cushion} x={cx - 0.1} y={0.5} z={cz} w={w - 0.35} h={0.14} d={d - 0.3} />
                <Box m={M.fabric} x={x1 - 0.14} y={0.62} z={cz} w={0.28} h={0.86} d={d} />
                <Box m={M.wood} x={x0 - 0.9} y={0.22} z={cz} w={0.7} h={0.44} d={1.2} />
              </group>
            );
          case 'cabinet':
            return (
              <group key={key}>
                <Box m={M.wood} x={cx} y={0.3} z={cz} w={w} h={0.6} d={d} />
                <Box m={M.dark} x={cx} y={0.95} z={cz + d / 2 - 0.1} w={1.3} h={0.75} d={0.05} />
              </group>
            );
          case 'shelves':
            return (
              <group key={key}>
                <Box m={M.metal} x={cx} y={f.height / 2} z={cz < 0 ? z0 + 0.04 : z1 - 0.04} w={w} h={f.height} d={0.06} />
                {[0.1, 0.7, 1.3, 1.9].map((y, row) => (
                  <group key={y}>
                    <Box m={M.metal} x={cx} y={y} z={cz} w={w} h={0.04} d={d} />
                    {row < 3 && Array.from({ length: Math.floor(w / 0.32) }, (_, i) => (
                      <Box key={i} m={M.goods[(i + row + n) % M.goods.length]} x={x0 + 0.18 + i * 0.32} y={y + 0.17} z={cz} w={0.24} h={0.3} d={d * 0.7} />
                    ))}
                  </group>
                ))}
              </group>
            );
          case 'reception':
            return (
              <group key={key}>
                <Box m={M.white} x={cx} y={0.5} z={cz} w={w} h={1.0} d={d} />
                <Box m={M.wood} x={cx} y={1.03} z={cz} w={w + 0.06} h={0.06} d={d + 0.06} />
                <Box m={M.dark} x={cx + 0.2} y={1.25} z={cz + 0.5} w={0.05} h={0.36} d={0.55} />
              </group>
            );
          default: // bench
            return (
              <group key={key}>
                <Box m={M.metal} x={cx} y={0.22} z={cz} w={w} h={0.44} d={d} />
                <Box m={M.cushion} x={cx} y={0.47} z={cz} w={w} h={0.06} d={d} />
                <Box m={M.cushion} x={cx} y={0.8} z={cz > 0 ? z1 - 0.06 : z0 + 0.06} w={w} h={0.5} d={0.08} />
              </group>
            );
        }
      })}
      {def.counters.map((c, i) => (
        <Suspense key={'counter' + i} fallback={<Box m={M.white} x={c.x} y={0.5} z={c.z} w={COUNTER_SIZE.depth} h={1} d={COUNTER_SIZE.length} />}>
          <Counter x={c.x} z={c.z} />
        </Suspense>
      ))}
      {/* the door you came in by, on the inside of the front wall (Exit stands here) */}
      <Box m={M.door} x={-room.width / 2 + room.wall + 0.03} y={1.1} z={0} w={0.06} h={2.2} d={1.1} />
      {/* ceiling lights */}
      {[-1, 1].map((k) => (
        <Box key={k} m={M.light} x={0} y={room.ceiling - 0.03} z={k * room.depth * 0.22} w={1.0} h={0.04} d={0.5} />
      ))}
    </>
  );
}

/** The room, while the player is in it (or right at its walls). */
const Room: React.FC<{ def: EstateBuilding; playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ def, playerRef }) => {
  const [shown, setShown] = useState(false);
  const was = useRef(false);
  useFrame(() => {
    const p = playerRef.current;
    worldToStreet(p.x, p.z, _st);
    const next = isInside(def.room, _st.s, _st.u, was.current ? 1.0 : 0.3);
    if (next !== was.current) { was.current = next; setShown(next); }
  });
  if (!shown) return null;
  const look = LOOK[def.use];
  return (
    <BuildingFrame def={def.room} baseY={def.baseY}>
      <BuildingShell def={def.room} wallMaterial={look.wall} floorMaterial={look.floor} ceilingMaterial={look.ceiling} />
      <Furniture def={def} />
    </BuildingFrame>
  );
};

const Building: React.FC<{ def: EstateBuilding; active: boolean; lowQuality: boolean; playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ def, active, lowQuality, playerRef }) => {
  const band = useBand(def.s, def.centreU, playerRef, active, NEAR_RADIUS + Math.max(def.frontage, def.depth) / 2, FAR_RADIUS);
  const at = useMemo(() => placement(def), [def]);
  // Inside the room the model is hidden: the room is closed, and parts of a model (recessed porches,
  // inner faces) could otherwise reach into it.
  const model = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!model.current) return;
    const p = playerRef.current;
    worldToStreet(p.x, p.z, _st);
    model.current.visible = !isInside(def.room, _st.s, _st.u, 0.3);
  });
  return (
    <>
      <group ref={model} position={at.position} rotation={[0, at.yaw, 0]} scale={def.k}>
        <BuildingModel id={def.id} band={band} lowQuality={lowQuality} />
      </group>
      <Room def={def} playerRef={playerRef} />
    </>
  );
};

/** Street props from the same uploads: scaled to their listed height, standing on the ground, long side along the street. */
function Prop({ p }: { p: (typeof STREET_PROPS)[number] }) {
  const { scene } = useGLTF('/models/' + p.model + '.glb');
  const placed = useMemo(() => {
    const c = scene.clone(true);
    const box = new THREE.Box3().setFromObject(c);
    const k = p.height / (box.max.y - box.min.y);
    c.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const at = streetPoint(p.s, p.u, HEIGHTS.apron);
    return { c, k, lift: -box.min.y * k, at, yaw: streetYaw(p.s) + Math.PI / 2 };
  }, [scene, p]);
  return (
    <group position={[placed.at.x, placed.at.y + placed.lift, placed.at.z]} rotation={[0, placed.yaw, 0]} scale={placed.k}>
      <primitive object={placed.c} />
    </group>
  );
}

function NearProp({ p, active, playerRef }: { p: (typeof STREET_PROPS)[number]; active: boolean; playerRef: React.MutableRefObject<THREE.Vector3> }) {
  const band = useBand(p.s, p.u, playerRef, active, 0, 95);
  return band ? <Suspense fallback={null}><Prop p={p} /></Suspense> : null;
}

/** Keeps the interactables' idea of "inside which building" in step with the player's position. */
function Tracker({ playerRef }: { playerRef: React.MutableRefObject<THREE.Vector3> }) {
  useFrame(() => {
    const p = playerRef.current;
    worldToStreet(p.x, p.z, _st);
    trackPlayer(_st.s, _st.u);
  });
  return null;
}

export const EstateAdditions: React.FC<{ active: boolean; quality: GraphicsQuality; playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ active, quality, playerRef }) => (
  <group>
    <Tracker playerRef={playerRef} />
    {ESTATE_ADDITIONS.map((def) => <Building key={def.id} def={def} active={active} lowQuality={quality === 'low'} playerRef={playerRef} />)}
    {STREET_PROPS.map((p) => <NearProp key={p.model + p.s} p={p} active={active} playerRef={playerRef} />)}
  </group>
);
