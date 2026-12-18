import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useFrame } from '@react-three/fiber';
import { streetPoint, streetYaw } from '../streetlife/layout';
import type { EnterableBuildingDef } from './enterable';

/**
 * Reusable pieces for enterable buildings: the hollow shell (walls with real
 * openings, floor, ceiling, roof) and a distance-based interior loader.
 */

/**
 * Where a building stands when it is not at its own street anchor (New Dawn Community, H03): its local origin in the world.
 * None: at the anchor, as in Abuja Estate.
 */
export const BuildingPlacement = React.createContext<{ position: [number, number, number]; rotationY: number } | null>(null);

/** Group placed at the building anchor, oriented so local x points into the building (either side of the street). */
export const BuildingFrame: React.FC<{ def: EnterableBuildingDef; baseY: number; children: React.ReactNode }> = ({ def, baseY, children }) => {
  const placed = React.useContext(BuildingPlacement);
  const { position, rotationY } = useMemo(() => {
    if (placed) return placed;
    const p = streetPoint(def.anchor.s, def.anchor.u, baseY);
    return { position: [p.x, p.y, p.z] as [number, number, number], rotationY: streetYaw(def.anchor.s) + (def.side === 'right' ? 0 : Math.PI) };
  }, [def, baseY, placed]);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {children}
    </group>
  );
};

interface WallPiece {
  pos: [number, number, number];
  size: [number, number, number];
}

/** Wall boxes with gaps for every opening in the front wall. */
export function shellPieces(def: EnterableBuildingDef): WallPiece[] {
  const hw = def.width / 2;
  const hd = def.depth / 2;
  const t = def.wall;
  const H = def.height;
  const pieces: WallPiece[] = [
    { pos: [hw - t / 2, H / 2, 0], size: [t, H, def.depth] },
    { pos: [0, H / 2, -hd + t / 2], size: [def.width, H, t] },
    { pos: [0, H / 2, hd - t / 2], size: [def.width, H, t] },
  ];
  const fx = -hw + t / 2;
  const sorted = [...def.openings].sort((a, b) => a.z0 - b.z0);
  let z = -hd;
  for (const o of sorted) {
    if (o.z0 > z) pieces.push({ pos: [fx, H / 2, (z + o.z0) / 2], size: [t, H, o.z0 - z] });
    const w = o.z1 - o.z0;
    const zc = (o.z0 + o.z1) / 2;
    if (o.y0 > 0) pieces.push({ pos: [fx, o.y0 / 2, zc], size: [t, o.y0, w] });
    pieces.push({ pos: [fx, (o.y1 + H) / 2, zc], size: [t, H - o.y1, w] });
    z = o.z1;
  }
  if (z < hd) pieces.push({ pos: [fx, H / 2, (z + hd) / 2], size: [t, H, hd - z] });
  return pieces;
}

/** Hollow shell: walls (with openings), floor slab and interior ceiling. */
export const BuildingShell: React.FC<{
  def: EnterableBuildingDef;
  wallMaterial: THREE.Material;
  floorMaterial: THREE.Material;
  ceilingMaterial: THREE.Material;
}> = ({ def, wallMaterial, floorMaterial, ceilingMaterial }) => {
  // All wall pieces (and the roof slab) merged into one mesh: one draw call for the shell.
  const walls = useMemo(() => {
    const parts = shellPieces(def).map((p) => new THREE.BoxGeometry(...p.size).translate(...p.pos));
    parts.push(new THREE.BoxGeometry(def.width, 0.1, def.depth).translate(0, def.height - 0.05, 0));
    const merged = mergeGeometries(parts, false)!;
    parts.forEach((g) => g.dispose());
    return merged;
  }, [def]);
  useDisposeGeometries(useMemo(() => [walls], [walls]));
  const inner = { w: def.width - def.wall * 2, d: def.depth - def.wall * 2 };
  return (
    <group>
      <mesh geometry={walls} castShadow receiveShadow material={wallMaterial} />
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={floorMaterial}>
        <planeGeometry args={[inner.w, inner.d]} />
      </mesh>
      <mesh position={[0, def.ceiling + 0.05, 0]} receiveShadow material={ceilingMaterial}>
        <boxGeometry args={[inner.w, 0.1, inner.d]} />
      </mesh>
    </group>
  );
};

/**
 * Mounts `children` only while the player is within the building's
 * interiorLoadRadius (with hysteresis), keeping interior detail off the GPU and
 * out of the draw-call budget elsewhere on the street (mobile).
 */
export const InteriorLoader: React.FC<{
  def: EnterableBuildingDef;
  playerRef: React.MutableRefObject<THREE.Vector3>;
  children: React.ReactNode;
}> = ({ def, playerRef, children }) => {
  const [near, setNear] = useState(false);
  const placed = React.useContext(BuildingPlacement);
  const anchor = useMemo(() => (placed ? { x: placed.position[0], z: placed.position[2] } : streetPoint(def.anchor.s, def.anchor.u, 0)), [def, placed]);
  const nearRef = useRef(false);
  useFrame(() => {
    const p = playerRef.current;
    const d = Math.hypot(p.x - anchor.x, p.z - anchor.z);
    const next = nearRef.current ? d < def.interiorLoadRadius + 4 : d < def.interiorLoadRadius;
    if (next !== nearRef.current) {
      nearRef.current = next;
      setNear(next);
    }
  });
  return near ? <>{children}</> : null;
};

/** Disposes geometries created for a building when it unmounts. */
export function useDisposeGeometries(geometries: THREE.BufferGeometry[]) {
  useLayoutEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
}
