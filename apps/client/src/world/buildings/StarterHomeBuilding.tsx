import React, { useMemo } from 'react';
import * as THREE from 'three';
import { lowEnd } from '../../engine/deviceProfile';
import { PooledLamp } from '../../engine/scene/LampPool';
import { CanvasTextPanel } from '../components/CanvasTextPanel';
import { envMaterials } from '../materials/EnvironmentMaterials';
import { GeometryBatcher, localMatrix, meterBox } from '../streetlife/batcher';
import { HEIGHTS, SECTION, seededRandom } from '../streetlife/layout';
import { SELF_ID, useEconomy } from '../../gameplay/demoEconomy';
import { BuildingFrame, BuildingPlacement, BuildingShell, InteriorLoader, useDisposeGeometries } from './BuildingShell';
import { HOME_GATE, HOME_STATIONS, STARTER_HOME } from './starterHome';

/**
 * The player's starter home: a cream bungalow with a flat roof and porch canopy,
 * partitioned into living area, kitchen, bedroom and bathroom. The interior
 * (furniture, partitions, ceiling lights) mounts only when the player is nearby.
 * The light switch drives the ceiling panels and two point lights.
 */

const wallMat = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.85 });
const roofMat = new THREE.MeshStandardMaterial({ color: '#7c6f64', roughness: 0.8 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f7f3ec', roughness: 0.9 });
const doorMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.6 });

function plankTexture(w: number, d: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const r = seededRandom(377);
  for (let i = 0; i < 8; i++) {
    const t = (r() - 0.5) * 18;
    ctx.fillStyle = `rgb(${150 + t},${108 + t},${72 + t})`;
    ctx.fillRect(0, i * 32, 256, 32);
    ctx.fillStyle = 'rgba(60,40,20,0.35)';
    ctx.fillRect(0, i * 32, 256, 2);
    ctx.fillRect(Math.floor(r() * 256), i * 32, 2, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 2, d / 2);
  return t;
}
const floorMat = new THREE.MeshStandardMaterial({ map: plankTexture(STARTER_HOME.width, STARTER_HOME.depth), roughness: 0.65 });

export const StarterHome: React.FC<{ playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ playerRef }) => {
  const def = STARTER_HOME;
  const hw = def.width / 2;
  const door = def.openings.find((o) => o.kind === 'door')!;
  const windows = def.openings.filter((o) => o.kind === 'window');
  // Gate pillar's road-facing side, in the home's local frame (x = anchor.u - u, z = s - anchor.s).
  // Where the home has no fence of its own (New Dawn Community), the plaque is on the wall beside the door.
  const onWall = React.useContext(BuildingPlacement) !== null;
  const plaqueX = onWall ? -hw : def.anchor.u - (SECTION.fenceU + 0.34);
  const plaqueZ = onWall ? door.z1 + 0.55 : HOME_GATE.s1 - def.anchor.s;
  // the plaque says whose it is: yours while you rent or own it, otherwise it is on the market (gameplay/housing.ts)
  const held = useEconomy().home.ownerId === SELF_ID;
  return (
    <BuildingFrame def={def} baseY={HEIGHTS.sidewalkLeft}>
      <BuildingShell def={def} wallMaterial={wallMat} floorMaterial={floorMat} ceilingMaterial={ceilingMat} />

      {/* Flat roof with a slim parapet, and a canopy over the front door */}
      <mesh castShadow receiveShadow position={[0, def.height + 0.12, 0]} material={roofMat}>
        <boxGeometry args={[def.width + 0.5, 0.25, def.depth + 0.5]} />
      </mesh>
      <mesh castShadow position={[-hw - 0.55, 2.55, (door.z0 + door.z1) / 2]} material={roofMat}>
        <boxGeometry args={[1.1, 0.1, 2.0]} />
      </mesh>

      {windows.map((w) => (
        <group key={w.z0} position={[-hw + def.wall / 2, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2]}>
          <mesh>
            <boxGeometry args={[0.04, w.y1 - w.y0, w.z1 - w.z0]} />
            <primitive object={envMaterials.tintedGlassMat} attach="material" />
          </mesh>
          <mesh position={[-0.02, 0, 0]}>
            <boxGeometry args={[0.06, w.y1 - w.y0 + 0.1, 0.06]} />
            <primitive object={envMaterials.windowFrameMat} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Door leaf open against the hinge side, and the frame */}
      <mesh castShadow position={[-hw + def.wall + 0.575, door.y1 / 2, door.z0 - 0.045]} material={doorMat}>
        <boxGeometry args={[1.15, door.y1 - 0.05, 0.05]} />
      </mesh>
      <mesh position={[-hw + 0.02, door.y1 + 0.04, (door.z0 + door.z1) / 2]} material={doorMat}>
        <boxGeometry args={[0.08, 0.08, door.z1 - door.z0]} />
      </mesh>

      {/* House plaque on the gate pillar, facing the street */}
      <CanvasTextPanel
        position={[plaqueX - 0.01, 1.85, plaqueZ]}
        rotation={[0, -Math.PI / 2, 0]}
        width={0.56}
        height={0.34}
        background="#0f3d2e"
        border={{ color: '#d4af37', width: 0.02 }}
        radius={0.08}
        pixelsPerMetre={420}
        lines={[
          { text: 'No. 12', size: 0.36, weight: 800, color: '#ffffff' },
          held
            ? { text: 'YOUR HOME', size: 0.2, weight: 700, color: '#d4af37', letterSpacing: 0.08 }
            : { text: 'FOR SALE · TO LET', size: 0.13, weight: 700, color: '#d4af37', letterSpacing: 0.04 },
        ]}
      />

      <InteriorLoader def={def} playerRef={playerRef}>
        <HomeInterior />
      </InteriorLoader>
    </BuildingFrame>
  );
};

const MATS: Record<string, THREE.Material> = {
  wall: wallMat,
  wood: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.7 }),
  darkWood: new THREE.MeshStandardMaterial({ color: '#4a2f1d', roughness: 0.7 }),
  fabric: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  white: new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.4 }),
  metal: new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.35, metalness: 0.6 }),
  tile: new THREE.MeshStandardMaterial({ color: '#cfe0e6', roughness: 0.3 }),
  screen: new THREE.MeshStandardMaterial({ color: '#0b0f14', roughness: 0.2, metalness: 0.4 }),
  glass: new THREE.MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false }),
};
const lightOn = new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff1d0', emissiveIntensity: 1.4 });
const lightOff = new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.6 });

/** Partitions, furniture and fittings merged per material, plus the switchable lights. */
const HomeInterior: React.FC = () => {
  const econ = useEconomy();
  const on = econ.home.lightsOn;
  const def = STARTER_HOME;

  const geometries = useMemo(() => {
    const b = new GeometryBatcher();
    const I = new THREE.Matrix4();
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation) =>
      b.add(key, meterBox(w, h, d), localMatrix(I, x, y, z), color);
    const cyl = (key: string, r: number, h: number, x: number, y: number, z: number) => b.add(key, new THREE.CylinderGeometry(r, r, h, 14), localMatrix(I, x, y, z));

    // Internal walls, from the same rectangles as their colliders
    for (const f of def.fixtures.filter((f) => f.id.startsWith('partition'))) {
      const { x0, x1, z0, z1 } = f.rect;
      box('wall', x1 - x0, def.ceiling, z1 - z0, (x0 + x1) / 2, def.ceiling / 2, (z0 + z1) / 2);
    }
    // Living: sofa, coffee table, TV on its stand, rug
    box('fabric', 2.0, 0.45, 0.85, -2.4, 0.225, -4.875, '#2f5d50');
    box('fabric', 2.0, 0.45, 0.2, -2.4, 0.65, -5.2, '#2f5d50');
    box('fabric', 0.2, 0.25, 0.85, -3.3, 0.55, -4.875, '#2f5d50');
    box('fabric', 0.2, 0.25, 0.85, -1.5, 0.55, -4.875, '#2f5d50');
    box('wood', 0.8, 0.05, 0.6, -2.4, 0.43, -3.6);
    for (const [dx, dz] of [[-0.35, -0.25], [0.35, -0.25], [-0.35, 0.25], [0.35, 0.25]]) box('darkWood', 0.04, 0.42, 0.04, -2.4 + dx, 0.21, -3.6 + dz);
    box('fabric', 2.2, 0.01, 1.6, -2.4, 0.006, -3.6, '#a3472a');
    box('darkWood', 0.5, 0.55, 1.8, 0.15, 0.275, -3.7);
    box('screen', 0.06, 0.62, 1.1, 0.3, 0.9, -3.7);
    // Kitchen: counter with sink and cooker, wall cupboards, fridge, table and chairs
    box('white', 3.4, 0.9, 0.6, -1.3, 0.45, 5.0);
    box('darkWood', 3.45, 0.05, 0.62, -1.3, 0.925, 5.0);
    box('metal', 0.5, 0.04, 0.4, -0.4, 0.96, 5.0);
    box('screen', 0.55, 0.03, 0.5, -2.2, 0.965, 5.0);
    box('white', 3.0, 0.6, 0.35, -1.5, 1.95, 5.12);
    box('white', 0.7, 1.8, 0.7, -3.85, 0.9, 4.95);
    box('metal', 0.03, 0.5, 0.03, -3.48, 1.2, 4.65);
    box('wood', 1.0, 0.05, 0.8, -1.8, 0.75, 2.7);
    cyl('darkWood', 0.05, 0.73, -1.8, 0.365, 2.7);
    for (const dx of [-0.75, 0.75]) {
      box('darkWood', 0.4, 0.05, 0.4, -1.8 + dx, 0.45, 2.7);
      box('darkWood', 0.04, 0.45, 0.4, -1.8 + dx + Math.sign(dx) * 0.18, 0.7, 2.7);
      for (const [ex, ez] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) box('darkWood', 0.03, 0.45, 0.03, -1.8 + dx + ex, 0.225, 2.7 + ez);
    }
    // Bedroom: bed with headboard, bedside table, storage cupboard
    box('darkWood', 2.0, 0.3, 1.6, 3.2, 0.15, -4.2);
    box('fabric', 1.95, 0.22, 1.55, 3.2, 0.41, -4.2, '#e8e4dc');
    box('fabric', 1.2, 0.08, 1.56, 2.85, 0.56, -4.2, '#5a6fa8');
    box('fabric', 0.35, 0.12, 0.6, 3.95, 0.58, -4.6, '#ffffff');
    box('fabric', 0.35, 0.12, 0.6, 3.95, 0.58, -3.8, '#ffffff');
    box('darkWood', 0.08, 1.0, 1.6, 4.16, 0.5, -4.2);
    box('wood', 0.5, 0.55, 0.5, 3.95, 0.275, -3.05);
    box('wood', 0.6, 2.0, 2.2, 3.9, 1.0, 0.1);
    box('darkWood', 0.02, 1.9, 0.02, 3.59, 1.0, 0.1);
    for (const z of [-0.12, 0.32]) box('metal', 0.03, 0.18, 0.03, 3.58, 1.05, z);
    // Bathroom: tiled floor patch, shower tray and screen, basin, WC
    box('tile', 3.6, 0.01, 3.7, 2.35, 0.006, 3.42);
    box('white', 0.9, 0.06, 0.95, 3.75, 0.03, 2.05);
    box('glass', 0.04, 2.0, 0.95, 3.27, 1.0, 2.03);
    cyl('metal', 0.03, 0.5, 4.1, 1.9, 2.0);
    box('white', 0.6, 0.15, 0.45, 1.9, 0.8, 5.07);
    box('white', 0.2, 0.7, 0.2, 1.9, 0.35, 5.15);
    box('white', 0.45, 0.4, 0.6, 3.9, 0.2, 4.95);
    box('white', 0.4, 0.4, 0.18, 3.9, 0.6, 5.2);
    // Light switch plate by the door
    const p = HOME_STATIONS.lightSwitch.plate;
    box('white', 0.03, 0.14, 0.09, p.x, p.y, p.z);
    return b.build();
  }, [def]);
  useDisposeGeometries(useMemo(() => [...geometries.values()], [geometries]));

  // Ceiling panels per room; brightness follows the switch (lights stay mounted so the
  // light count never changes and no shaders recompile when toggling).
  const panels: [number, number][] = [
    [-2.0, -2.5],
    [-2.0, 3.2],
    [2.4, -2.0],
    [2.4, 3.4],
  ];
  return (
    <group>
      {[...geometries].map(([key, g]) => (
        <mesh key={key} geometry={g} material={MATS[key]} castShadow={key !== 'glass'} receiveShadow />
      ))}
      {panels.map(([x, z]) => (
        <mesh key={`${x},${z}`} position={[x, def.ceiling - 0.03, z]} material={on ? lightOn : lightOff}>
          <boxGeometry args={[0.9, 0.04, 0.5]} />
        </mesh>
      ))}
      {!lowEnd && <PooledLamp position={[-2.0, def.ceiling - 0.3, 0]} intensity={on ? 6 : 0} distance={8} decay={1.6} color="#fff1d6" />}
      {!lowEnd && <PooledLamp position={[2.4, def.ceiling - 0.3, 0]} intensity={on ? 5 : 0} distance={7} decay={1.6} color="#fff1d6" />}
      <CanvasTextPanel
        position={[3.58, 1.75, 0.1]}
        rotation={[0, -Math.PI / 2, 0]}
        width={0.9}
        height={0.22}
        background="#0f3d2e"
        radius={0.2}
        pixelsPerMetre={320}
        lines={[{ text: 'STORAGE', size: 0.56, weight: 800, color: '#ffffff', letterSpacing: 0.08 }]}
      />
    </group>
  );
};
