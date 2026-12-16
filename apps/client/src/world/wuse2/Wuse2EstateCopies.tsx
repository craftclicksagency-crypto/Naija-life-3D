import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BuildingModel } from '../buildings/EstateBuildings';
import { registerInteractable } from '../../gameplay/interactions';
import { physicsWorld } from '../../engine/physics/collision';
import { WUSE2_COPIES, type Wuse2Copy } from './wuse2CopyPlan';

/**
 * Wuse II copies of the owner's uploaded buildings, on their real OSM footprints (wuse2CopyPlan.ts).
 * Same two copies as on the Estate: the full-detail one within about 50 m (not on Low), the light one out to
 * 240 m; both load during play only. The shops' and the clinic's counters are at their doors.
 */
const NEAR = 50, FAR = 240;

/**
 * Where the counter is offered: the planned spot at the door if a player can stand there, else the nearest
 * free spot further out or along the front (Wuse II plots have compound walls and gates). Resolved once the
 * district's colliders are registered.
 */
const resolved = new Map<number, { at: [number, number]; t: number }>();
function counterAt(c: Wuse2Copy): [number, number] {
  const now = performance.now();
  const hit = resolved.get(c.osmId);
  if (hit && now - hit.t < 2000) return hit.at; // colliders change only when the district or a tile loads
  const at = search(c);
  resolved.set(c.osmId, { at, t: now });
  return at;
}
function search(c: Wuse2Copy): [number, number] {
  const f = [c.door[0] - c.centre[0], c.door[1] - c.centre[1]], L = Math.hypot(f[0], f[1]);
  const fx = f[0] / L, fz = f[1] / L;
  for (let out = 0; out <= 8; out += 0.5) for (const side of [0, 1, -1, 2, -2, 3, -3]) {
    const x = c.door[0] + fx * out - fz * side, z = c.door[1] + fz * out + fx * side;
    const y = physicsWorld.getGroundHeight(x, z);
    if (Number.isFinite(y) && physicsWorld.isSpaceFree(x, y, z, 0.4, 1.8)) {
      return [x, z];
    }
  }
  return c.door;
}

function Copy({ c, active, lowQuality, focusRef }: { c: Wuse2Copy; active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }) {
  const band = useRef<0 | 1 | 2>(0);
  const [shown, setShown] = useState<0 | 1 | 2>(0);
  useFrame(() => {
    const p = focusRef.current;
    const d = Math.hypot(p.x - c.centre[0], p.z - c.centre[1]);
    const b = band.current;
    let next: 0 | 1 | 2 = 0;
    if (active) {
      if (d < (b === 2 ? NEAR + 10 : NEAR)) next = 2;
      else if (d < (b >= 1 ? FAR + 20 : FAR)) next = 1;
    }
    if (next !== b) { band.current = next; setShown(next); }
  });
  return (
    <group position={[c.centre[0], c.y, c.centre[1]]} rotation={[0, c.yaw, 0]} scale={c.k}>
      <BuildingModel id={c.model} band={shown} lowQuality={lowQuality} />
    </group>
  );
}

export const Wuse2EstateCopies: React.FC<{ active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ active, lowQuality, focusRef }) => {
  useEffect(() => {
    const offs = WUSE2_COPIES.filter((c) => c.placeId).map((c) =>
      registerInteractable({
        id: `w2_copy_${c.model}`,
        label: () => (c.model === 'clinic' ? 'Pharmacy counter' : `Buy at the ${c.label.toLowerCase()}`),
        icon: c.model === 'clinic' ? '💊' : '🛒',
        s: 0, u: 0, radius: 2.4, priority: 5, location: 'wuse-2', at: () => counterAt(c),
        run: () => ({ open: { kind: 'service', placeId: c.placeId! } }),
      })
    );
    ((import.meta.env?.DEV ? window : {}) as unknown as { __wuse2Copies?: unknown; __wuse2CounterAt?: unknown }).__wuse2Copies = WUSE2_COPIES;
    ((import.meta.env?.DEV ? window : {}) as unknown as { __wuse2CounterAt?: unknown }).__wuse2CounterAt = counterAt;
    ((import.meta.env?.DEV ? window : {}) as unknown as { __wuse2Probe?: unknown }).__wuse2Probe = (x: number, z: number) => { const y = physicsWorld.getGroundHeight(x, z); return { y, free: physicsWorld.isSpaceFree(x, y, z, 0.4, 1.8) }; };
    return () => offs.forEach((o) => o());
  }, []);
  return (
    <group name="wuse2-estate-copies">
      {WUSE2_COPIES.map((c) => <Copy key={c.osmId} c={c} active={active} lowQuality={lowQuality} focusRef={focusRef} />)}
    </group>
  );
};
