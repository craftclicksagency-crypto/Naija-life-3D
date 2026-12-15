import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CanvasTextPanel } from '../components/CanvasTextPanel';
import { envMaterials } from '../materials/EnvironmentMaterials';
import { GeometryBatcher, localMatrix, meterBox } from '../streetlife/batcher';
import { HEIGHTS, SECTION, seededRandom } from '../streetlife/layout';
import { activeDineIn, findItem, useEconomy } from '../../gameplay/demoEconomy';
import { BuildingFrame, BuildingShell, InteriorLoader, useDisposeGeometries } from './BuildingShell';
import { CounterStaff } from './CounterStaff';
import { RESTAURANT, RESTAURANT_MENU, RESTAURANT_STATIONS } from './restaurant';

/**
 * Iya Bisi's Kitchen: a shopfront in the arcade of the cream commercial block
 * (sign on the block's sign band, glazed dining window, open door), with a
 * counter, kitchen hatch, menu board, drinks cooler and three two-seat tables.
 * The interior mounts only when the player is nearby.
 */

const wallMat = new THREE.MeshStandardMaterial({ color: '#efe3cf', roughness: 0.85 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f6f1e7', roughness: 0.9 });
const doorMat = new THREE.MeshStandardMaterial({ color: '#5b3a22', roughness: 0.6 });

function terrazzoTexture(w: number, d: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d8cdbb';
  ctx.fillRect(0, 0, 256, 256);
  const r = seededRandom(271);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = ['#a8987f', '#8f7e66', '#efe7da', '#b9603a'][Math.floor(r() * 4)];
    ctx.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
  }
  ctx.strokeStyle = 'rgba(90,70,50,0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 1.0, d / 1.0); // 1 m tiles
  return t;
}
const floorMat = new THREE.MeshStandardMaterial({ map: terrazzoTexture(RESTAURANT.width - 0.4, RESTAURANT.depth - 0.4), roughness: 0.55 });

export const RestaurantBuilding: React.FC<{ playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ playerRef }) => {
  const def = RESTAURANT;
  const hw = def.width / 2;
  const door = def.openings.find((o) => o.kind === 'door')!;
  const win = def.openings.find((o) => o.kind === 'window')!;
  // Road-facing side of the block's sign band (u ≈ frontU - 0.05), in local x.
  const signX = SECTION.commercialFrontU - 0.07 - def.anchor.u;
  return (
    <BuildingFrame def={def} baseY={HEIGHTS.apron}>
      <BuildingShell def={def} wallMaterial={wallMat} floorMaterial={floorMat} ceilingMaterial={ceilingMat} />

      {/* Dining window glass */}
      <group position={[-hw + def.wall / 2, (win.y0 + win.y1) / 2, (win.z0 + win.z1) / 2]}>
        <mesh>
          <boxGeometry args={[0.04, win.y1 - win.y0, win.z1 - win.z0]} />
          <primitive object={envMaterials.tintedGlassMat} attach="material" />
        </mesh>
        <mesh position={[-0.02, 0, 0]}>
          <boxGeometry args={[0.06, win.y1 - win.y0 + 0.1, 0.06]} />
          <primitive object={envMaterials.windowFrameMat} attach="material" />
        </mesh>
      </group>

      {/* Door leaf standing open inward against the side of the doorway, and its frame */}
      <mesh castShadow position={[-hw + def.wall + 0.775, door.y1 / 2, door.z0 - 0.045]} material={doorMat}>
        <boxGeometry args={[1.55, door.y1 - 0.05, 0.05]} />
      </mesh>
      <mesh position={[-hw + 0.02, door.y1 + 0.04, (door.z0 + door.z1) / 2]} material={doorMat}>
        <boxGeometry args={[0.08, 0.08, door.z1 - door.z0]} />
      </mesh>

      {/* Sign on the block's sign band over the arcade */}
      <CanvasTextPanel
        position={[signX, 3.85, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        width={8.4}
        height={0.6}
        background={['#b9461c', '#e07b2c']}
        radius={0.12}
        lines={[{ text: "IYA BISI'S KITCHEN · TAKEAWAY & DINE-IN", size: 0.44, weight: 800, color: '#ffffff', letterSpacing: 0.06 }]}
      />
      {/* Small "open" board by the door, inside the arcade */}
      <CanvasTextPanel
        position={[-hw - 0.06, 1.75, door.z1 + 0.55]}
        rotation={[0, -Math.PI / 2, 0]}
        width={0.8}
        height={0.32}
        background="#1f2937"
        radius={0.2}
        pixelsPerMetre={300}
        lines={[{ text: 'OPEN · COME IN', size: 0.42, weight: 800, color: '#fbbf24' }]}
      />

      <InteriorLoader def={def} playerRef={playerRef}>
        <RestaurantInterior />
        <DineInFood />
        {/* Counter server between the counter (x 2.5 … 3.2) and the kitchen hatch (x 4.15), facing the dining room.
            Ankara Elegance: no one else in the Estate wears her (Kayode outside is the Young Hustler). */}
        <CounterStaff x={3.65} z={-2.8} yaw={-Math.PI / 2} assetId="ankara_elegance" role="Counter server" />
      </InteriorLoader>
    </BuildingFrame>
  );
};

const MATS: Record<string, THREE.Material> = {
  wood: new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.7 }),
  darkWood: new THREE.MeshStandardMaterial({ color: '#4a2f1d', roughness: 0.7 }),
  metal: new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.35, metalness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.5 }),
  tile: new THREE.MeshStandardMaterial({ color: '#2f6f5c', roughness: 0.4 }),
  food: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false }),
  light: new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff1d0', emissiveIntensity: 1.2 }),
  leaves: new THREE.MeshStandardMaterial({ color: '#2f7a3a', roughness: 0.8 }),
};

/** Static fixtures merged per material (a handful of draw calls). */
const RestaurantInterior: React.FC = () => {
  const geometries = useMemo(() => {
    const b = new GeometryBatcher();
    const I = new THREE.Matrix4();
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation) =>
      b.add(key, meterBox(w, h, d), localMatrix(I, x, y, z), color);
    const cyl = (key: string, r: number, h: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation) =>
      b.add(key, new THREE.CylinderGeometry(r, r, h, 14), localMatrix(I, x, y, z), color);
    const r = seededRandom(281);

    // Counter (tiled front, wooden top) with a return closing the staff area
    box('tile', 0.7, 1.0, 4.0, 2.85, 0.5, -2.8);
    box('wood', 0.8, 0.05, 4.1, 2.85, 1.03, -2.8);
    box('tile', 1.3, 1.0, 0.2, 3.85, 0.5, -0.9);
    box('wood', 1.3, 0.05, 0.24, 3.85, 1.03, -0.9);
    // Till and food warmer pans on the counter
    box('metal', 0.3, 0.18, 0.35, 2.7, 1.14, -1.35);
    box('darkWood', 0.03, 0.2, 0.28, 2.55, 1.3, -1.35);
    for (let i = 0; i < 4; i++) {
      const z = -4.3 + i * 0.62;
      box('metal', 0.55, 0.1, 0.5, 2.9, 1.1, z);
      box('food', 0.45, 0.04, 0.4, 2.9, 1.16, z, ['#d2691e', '#e6b422', '#8b2f1f', '#f3e3c3'][i]);
    }
    box('glass', 0.5, 0.35, 2.5, 2.9, 1.35, -3.37);

    // Kitchen hatch wall behind the counter: shelves with pots and coolers
    box('white', 0.1, 2.2, 3.8, 4.45, 1.1, -2.9);
    for (const y of [0.9, 1.5]) {
      box('darkWood', 0.25, 0.04, 3.6, 4.27, y, -2.9);
      for (let z = -4.5; z < -1.3; z += 0.55) cyl('metal', 0.09 + r() * 0.03, 0.22 + r() * 0.1, 4.27, y + 0.15, z);
    }

    // Drinks cooler on the side wall
    box('white', 1.0, 1.9, 0.05, 1.1, 0.95, -4.78);
    box('white', 0.05, 1.9, 0.5, 0.6, 0.95, -4.55);
    box('white', 0.05, 1.9, 0.5, 1.6, 0.95, -4.55);
    box('white', 1.0, 0.15, 0.5, 1.1, 1.83, -4.55);
    box('light', 0.9, 0.02, 0.4, 1.1, 1.75, -4.55);
    for (const y of [0.35, 0.8, 1.25]) {
      box('metal', 0.9, 0.02, 0.45, 1.1, y - 0.02, -4.55);
      for (let x = 0.7; x < 1.52; x += 0.1) cyl('food', 0.035, 0.24, x, y + 0.12, -4.6, ['#9fd3ea', '#7a1f2b', '#d43d3d', '#e8a23a'][Math.floor(r() * 4)]);
    }
    box('glass', 0.95, 1.8, 0.03, 1.1, 0.95, -4.31);

    // Tables with two chairs each (chairs face each other across the table)
    for (const t of RESTAURANT_STATIONS.tables) {
      box('wood', 0.8, 0.05, 0.8, t.x, 0.75, t.z);
      cyl('darkWood', 0.05, 0.73, t.x, 0.365, t.z);
      box('darkWood', 0.5, 0.04, 0.5, t.x, 0.02, t.z);
      for (const side of [-1, 1]) {
        const cz = t.z + side * 0.62;
        box('darkWood', 0.42, 0.05, 0.42, t.x, 0.45, cz);
        for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box('darkWood', 0.04, 0.45, 0.04, t.x + dx, 0.225, cz + dz);
        box('darkWood', 0.42, 0.45, 0.04, t.x, 0.7, cz + side * 0.2);
      }
    }

    // Plant in the front corner
    cyl('darkWood', 0.22, 0.45, -4.25, 0.225, -4.55);
    b.add('leaves', new THREE.SphereGeometry(0.4, 10, 8), localMatrix(I, -4.25, 0.95, -4.55));

    // Ceiling lights
    for (const [x, z] of [[-2.0, -2.4], [1.0, -2.4], [-2.0, 2.6], [1.0, 2.6]]) box('light', 1.0, 0.04, 0.5, x, RESTAURANT.ceiling - 0.03, z);
    return b.build();
  }, []);

  useDisposeGeometries(useMemo(() => [...geometries.values()], [geometries]));

  const menuLines = RESTAURANT_MENU.map((m) => ({ text: `${m.name}  ·  ₦${m.price.toLocaleString()}`, size: 0.068, weight: 600, color: '#f8fafc' }));
  return (
    <group>
      {[...geometries].map(([key, g]) => (
        <mesh key={key} geometry={g} material={MATS[key]} castShadow={key !== 'glass' && key !== 'light'} receiveShadow />
      ))}
      {/* Menu board above the kitchen hatch, facing the counter */}
      <CanvasTextPanel
        position={[4.47, 2.85, -2.9]}
        rotation={[0, -Math.PI / 2, 0]}
        width={3.2}
        height={1.25}
        background="#1c1917"
        border={{ color: '#b9461c', width: 0.03 }}
        radius={0.05}
        lines={[{ text: 'MENU', size: 0.13, weight: 800, color: '#fbbf24', letterSpacing: 0.1 }, ...menuLines]}
      />
      <CanvasTextPanel
        position={[2.47, 1.55, -2.8]}
        rotation={[0, -Math.PI / 2, 0]}
        width={1.4}
        height={0.28}
        background="#b9461c"
        radius={0.2}
        pixelsPerMetre={320}
        lines={[{ text: 'ORDER & PAY HERE', size: 0.52, weight: 800, color: '#ffffff', letterSpacing: 0.04 }]}
      />
      {RESTAURANT_STATIONS.tables.map((t, i) => (
        <CanvasTextPanel
          key={t.id}
          position={[t.x + 0.28, 0.88, t.z - 0.36]}
          rotation={[0, Math.PI, 0]}
          width={0.22}
          height={0.18}
          background="#1f2937"
          radius={0.2}
          pixelsPerMetre={400}
          lines={[{ text: String(i + 1), size: 0.7, weight: 800, color: '#fbbf24' }]}
        />
      ))}
    </group>
  );
};

const plateMat = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.4 });
const FOOD_COLOURS: Record<string, string> = {
  r_jollof_chicken: '#d2691e',
  r_pounded_yam_egusi: '#e6c35c',
  r_fried_rice_turkey: '#c9a34a',
  r_goat_pepper_soup: '#8b2f1f',
  r_moi_moi: '#d98a4b',
  r_dodo: '#f0a830',
  r_zobo: '#7a1f2b',
  r_water: '#9fd3ea',
};
const foodMats = new Map(Object.entries(FOOD_COLOURS).map(([k, c]) => [k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })]));

/** Plates (and bottles) for the uneaten portions of the dine-in order, on its table. */
const DineInFood: React.FC = () => {
  const econ = useEconomy();
  const order = activeDineIn(econ);
  if (!order) return null;
  const table = RESTAURANT_STATIONS.tables.find((t) => t.id === order.tableId);
  if (!table) return null;
  const portions = Object.entries(order.remaining).flatMap(([id, n]) => Array.from({ length: Math.min(n, 4) }, () => id)).slice(0, 8);
  return (
    <group position={[table.x, 0.78, table.z]}>
      {portions.map((id, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = -0.24 + col * 0.24;
        const z = -0.22 + row * 0.22;
        const drink = findItem(id)?.category === 'drink';
        return drink ? (
          <mesh key={i} position={[x, 0.12, z]} material={foodMats.get(id)}>
            <cylinderGeometry args={[0.035, 0.035, 0.24, 10]} />
          </mesh>
        ) : (
          <group key={i} position={[x, 0, z]}>
            <mesh material={plateMat} receiveShadow>
              <cylinderGeometry args={[0.1, 0.08, 0.02, 16]} />
            </mesh>
            <mesh position={[0, 0.03, 0]} scale={[1, 0.45, 1]} material={foodMats.get(id)}>
              <sphereGeometry args={[0.07, 12, 8]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};
