import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CanvasTextPanel } from '../components/CanvasTextPanel';
import { GltfCharacter } from '../../character/GltfCharacter';
import { envMaterials } from '../materials/EnvironmentMaterials';
import { GeometryBatcher, localMatrix, meterBox } from '../streetlife/batcher';
import { HEIGHTS, seededRandom } from '../streetlife/layout';
import { BuildingFrame, BuildingShell, InteriorLoader, useDisposeGeometries } from './BuildingShell';
import { MAMA_CHIDI } from './mamaChidi';

/**
 * Mama Chidi Boutique & Provisions: same exterior as before (cream walls, slate
 * parapet, green awning, display window, sign), now with a real doorway and a
 * furnished interior that mounts only when the player is nearby.
 */

const wallMat = new THREE.MeshStandardMaterial({ color: '#ded7cc', roughness: 0.85 });
const parapetMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 });
const awningMat = new THREE.MeshStandardMaterial({ color: '#008751', roughness: 0.9 });
const rodMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.8 });
const doorMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5, metalness: 0.2 });
const signMat = new THREE.MeshStandardMaterial({ color: '#0b131e', roughness: 0.4 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f3efe8', roughness: 0.9 });

function tileTexture(w: number, d: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const r = seededRandom(141);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const t = (r() - 0.5) * 14;
      ctx.fillStyle = (x + y) % 2 ? `rgb(${214 + t},${200 + t},${180 + t})` : `rgb(${190 + t},${122 + t},${86 + t})`;
      ctx.fillRect(x * 64, y * 64, 64, 64);
    }
  }
  ctx.strokeStyle = 'rgba(80,60,40,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 2, d / 2); // 0.5 m tiles (4 per texture)
  return t;
}
const floorMat = new THREE.MeshStandardMaterial({
  map: tileTexture(MAMA_CHIDI.width - 0.4, MAMA_CHIDI.depth - 0.4),
  roughness: 0.6,
});

export const MamaChidiShop: React.FC<{ playerRef: React.MutableRefObject<THREE.Vector3> }> = ({ playerRef }) => {
  const def = MAMA_CHIDI;
  const hw = def.width / 2;
  const door = def.openings.find((o) => o.kind === 'door')!;
  const win = def.openings.find((o) => o.kind === 'window')!;
  return (
    <BuildingFrame def={def} baseY={HEIGHTS.sidewalkLeft}>
      <BuildingShell def={def} wallMaterial={wallMat} floorMaterial={floorMat} ceilingMaterial={ceilingMat} />

      {/* Parapet roof border (as before) */}
      <mesh castShadow position={[-0.1, 4.5, 0]} material={parapetMat}>
        <boxGeometry args={[6.8, 0.25, 8.5]} />
      </mesh>

      {/* Awning over the frontage */}
      <group position={[-hw - 0.05, 3.2, 0]} rotation={[0, 0, -0.18]}>
        <mesh castShadow material={awningMat}>
          <boxGeometry args={[1.5, 0.08, 6.8]} />
        </mesh>
        {[-3, 0, 3].map((z) => (
          <mesh key={z} castShadow position={[-0.6, -0.4, z]} material={rodMat}>
            <cylinderGeometry args={[0.02, 0.02, 1.2, 8]} />
          </mesh>
        ))}
      </group>

      {/* Display window glass in its opening */}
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

      {/* Door, standing open inward against the side of the doorway */}
      <group position={[-hw + def.wall + 0.78, door.y1 / 2, door.z1 - 0.06]}>
        <mesh castShadow material={doorMat}>
          <boxGeometry args={[1.5, door.y1 - 0.05, 0.05]} />
        </mesh>
        <mesh position={[0, 0.25, -0.03]}>
          <boxGeometry args={[1.0, 1.3, 0.02]} />
          <primitive object={envMaterials.tintedGlassMat} attach="material" />
        </mesh>
      </group>
      {/* Door frame */}
      <mesh position={[-hw + 0.02, door.y1 + 0.04, (door.z0 + door.z1) / 2]} material={doorMat}>
        <boxGeometry args={[0.08, 0.08, door.z1 - door.z0]} />
      </mesh>

      {/* Sign board */}
      <group position={[-hw - 0.13, 3.8, 0]}>
        <mesh castShadow material={signMat}>
          <boxGeometry args={[0.1, 0.75, 6.2]} />
        </mesh>
        <CanvasTextPanel
          position={[-0.06, 0, 0]}
          rotation={[0, -Math.PI / 2, 0]}
          width={5.8}
          height={0.55}
          background="#008751"
          radius={0.12}
          lines={[{ text: 'MAMA CHIDI BOUTIQUE & PROVISIONS', size: 0.46, weight: 800, color: '#ffffff', letterSpacing: 0.08 }]}
        />
      </group>

      <InteriorLoader def={def} playerRef={playerRef}>
        <ShopInterior />
      </InteriorLoader>
    </BuildingFrame>
  );
};

const INTERIOR_MATERIALS: Record<string, THREE.Material> = {
  wood: new THREE.MeshStandardMaterial({ color: '#8a5a36', roughness: 0.7 }),
  metal: new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.4, metalness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.5 }),
  counterTop: new THREE.MeshStandardMaterial({ color: '#2f3a33', roughness: 0.35 }),
  product: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false }),
  light: new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff4dc', emissiveIntensity: 1.2 }),
};

/** Fixtures, stock and station labels (merged per material: a handful of draw calls). */
const ShopInterior: React.FC = () => {
  const geometries = useMemo(() => {
    const b = new GeometryBatcher();
    const I = new THREE.Matrix4();
    const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, color?: THREE.ColorRepresentation) =>
      b.add(key, meterBox(w, h, d), localMatrix(I, x, y, z), color);
    const r = seededRandom(151);
    const packs = (palette: string[], x0: number, x1: number, z0: number, z1: number, y: number, depthAxis: 'x' | 'z') => {
      // Row of packaged products along the shelf length.
      const len = depthAxis === 'x' ? z1 - z0 : x1 - x0;
      let t = 0.04;
      while (t < len - 0.08) {
        const w = 0.08 + r() * 0.06;
        const h = 0.12 + r() * 0.12;
        const c = palette[Math.floor(r() * palette.length)];
        if (depthAxis === 'x') box('product', (x1 - x0) * 0.7, h, w, (x0 + x1) / 2, y + h / 2, z0 + t + w / 2, c);
        else box('product', w, h, (z1 - z0) * 0.7, x0 + t + w / 2, y + h / 2, (z0 + z1) / 2, c);
        t += w + 0.02;
      }
    };
    const bottles = (palette: string[], x0: number, x1: number, z: number, y: number) => {
      for (let x = x0 + 0.06; x < x1 - 0.05; x += 0.1) {
        const g = new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8);
        b.add('product', g, localMatrix(I, x, y + 0.12, z), palette[Math.floor(r() * palette.length)]);
      }
    };

    // Counter with till, display and a stack of parcels for the courier job
    box('wood', 0.7, 1.0, 2.5, 0.35, 0.5, -2.45);
    box('counterTop', 0.8, 0.05, 2.6, 0.35, 1.02, -2.45);
    box('metal', 0.3, 0.18, 0.35, 0.3, 1.14, -1.7);
    box('counterTop', 0.03, 0.2, 0.28, 0.17, 1.3, -1.7);
    box('product', 0.35, 0.25, 0.3, 0.45, 1.17, -3.2, '#b08a5a');
    box('product', 0.3, 0.2, 0.25, 0.47, 1.4, -3.15, '#c49a66');

    // Snack gondola (double-sided)
    box('metal', 0.6, 1.6, 2.1, 0.8, 0.8, 1.35);
    for (const y of [0.25, 0.65, 1.05, 1.45]) {
      box('white', 0.62, 0.03, 2.12, 0.8, y, 1.35);
      packs(['#f2d38b', '#e8e0cc', '#c96b3c', '#f5c542', '#d9473b'], 0.48, 0.66, 0.35, 2.35, y + 0.015, 'x');
      packs(['#f2d38b', '#e8e0cc', '#c96b3c', '#f5c542', '#d9473b'], 0.94, 1.12, 0.35, 2.35, y + 0.015, 'x');
    }

    // Hot food warmer on the back wall
    box('wood', 0.45, 0.9, 3.2, 2.83, 0.45, 0.8);
    box('metal', 0.45, 0.05, 3.2, 2.83, 0.92, 0.8);
    for (let z = -0.6; z < 2.3; z += 0.55) {
      box('metal', 0.36, 0.04, 0.45, 2.83, 0.96, z);
      box('product', 0.3, 0.07, 0.38, 2.83, 1.0, z, ['#c4471f', '#e07b2c', '#8c4a22', '#d9a441'][Math.floor(r() * 4)]);
    }
    box('glass', 0.4, 0.45, 3.2, 2.8, 1.2, 0.8);
    box('wood', 0.45, 0.04, 3.2, 2.83, 1.6, 0.8);
    for (const y of [1.62, 1.95]) packs(['#d6c7a3', '#9c7b4c', '#e0d2b4'], 2.62, 3.04, -0.7, 2.35, y, 'x');

    // Drinks fridge on the side wall (glass front faces the shop floor)
    // Open cabinet (back, sides, top, plinth) so the bottles show through the glass door.
    box('white', 2.4, 2.0, 0.05, -0.7, 1.0, 3.875);
    box('white', 0.05, 2.0, 0.55, -1.875, 1.0, 3.62);
    box('white', 0.05, 2.0, 0.55, 0.475, 1.0, 3.62);
    box('white', 2.4, 0.12, 0.55, -0.7, 1.94, 3.62);
    box('white', 2.4, 0.22, 0.55, -0.7, 0.11, 3.62);
    box('light', 2.2, 0.02, 0.4, -0.7, 1.87, 3.62);
    for (const [i, y] of [0.35, 0.8, 1.25, 1.7].entries()) {
      box('metal', 2.2, 0.02, 0.45, -0.7, y - 0.02, 3.6);
      bottles(i % 2 ? ['#d43d3d', '#7a1f2b', '#e8a23a'] : ['#9fd3ea', '#7fb9d6', '#d43d3d', '#e8a23a'], -1.8, 0.4, 3.55, y);
    }
    box('glass', 2.3, 1.9, 0.03, -0.7, 1.0, 3.33);

    // Shelves behind the counter
    box('wood', 1.65, 2.2, 0.4, 2.22, 1.1, -3.68);
    for (const y of [0.5, 1.0, 1.5, 2.0]) packs(['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#ecf0f1'], 1.45, 3.0, -3.85, -3.5, y, 'z');

    // Produce table under the window
    box('wood', 0.9, 0.75, 2.5, -2.3, 0.375, -1.85);
    for (let z = -3.0; z < -0.7; z += 0.42) {
      box('wood', 0.8, 0.12, 0.38, -2.3, 0.81, z);
      for (let k = 0; k < 6; k++) {
        const g = new THREE.SphereGeometry(0.05 + r() * 0.02, 8, 6);
        b.add('product', g, localMatrix(I, -2.55 + r() * 0.5, 0.9, z - 0.13 + r() * 0.26), ['#f39c12', '#e74c3c', '#27ae60', '#f1c40f'][Math.floor(r() * 4)]);
      }
    }

    // Ceiling light panels
    box('light', 1.2, 0.04, 0.6, 0.3, MAMA_CHIDI.ceiling - 0.03, -1.5);
    box('light', 1.2, 0.04, 0.6, 0.3, MAMA_CHIDI.ceiling - 0.03, 1.8);
    return b.build();
  }, []);

  useDisposeGeometries(useMemo(() => [...geometries.values()], [geometries]));

  return (
    <group>
      {[...geometries].map(([key, g]) => (
        <mesh key={key} geometry={g} material={INTERIOR_MATERIALS[key]} castShadow={key !== 'glass' && key !== 'light'} receiveShadow />
      ))}
      <StationLabel text="SNACKS" position={[0.45, 1.95, 1.35]} rotationY={-Math.PI / 2} />
      <StationLabel text="HOT FOOD" position={[2.55, 2.45, 0.8]} rotationY={-Math.PI / 2} />
      <StationLabel text="COLD DRINKS" position={[-0.7, 2.25, 3.3]} rotationY={Math.PI} />
      <StationLabel text="PAY HERE" position={[-0.1, 1.75, -2.45]} rotationY={-Math.PI / 2} />
      {/* The shopkeeper is part of the shop interior, so she appears whenever the shop is loaded. */}
      <GltfCharacter
        position={{ x: 0.95, y: 0, z: -2.45 }}
        rotationY={-Math.PI / 2}
        velocity={{ x: 0, y: 0, z: 0 }}
        animation="idle"
        displayName="Mama Chidi"
        isLocalPlayer={false}
        gender="female"
        assetId="citizen_female"
        skinTone="#6f3f2b"
        clothColor="#9b2c2c"
      />
      <CanvasTextPanel
        position={[0.92, 2.15, -2.45]}
        rotation={[0, -Math.PI / 2, 0]}
        width={1.35}
        height={0.3}
        background="#008751"
        radius={0.18}
        pixelsPerMetre={300}
        lines={[{ text: 'MAMA CHIDI', size: 0.58, weight: 800, color: '#ffffff', letterSpacing: 0.05 }]}
      />
    </group>
  );
};

const StationLabel: React.FC<{ text: string; position: [number, number, number]; rotationY: number }> = ({ text, position, rotationY }) => (
  <CanvasTextPanel
    position={position}
    rotation={[0, rotationY, 0]}
    width={1.1}
    height={0.26}
    background="#008751"
    radius={0.2}
    pixelsPerMetre={320}
    lines={[{ text, size: 0.56, weight: 800, color: '#ffffff', letterSpacing: 0.06 }]}
  />
);
