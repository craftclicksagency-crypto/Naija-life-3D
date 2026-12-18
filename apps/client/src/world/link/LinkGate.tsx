import React, { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BuildingModel } from '../buildings/EstateBuildings';
import { ESTATE_DY, GATE_AT, GATE_NN, LINK_GATE, LINK_Y, abujaToEstate, type XZ } from './abujaLink';

/**
 * The owner's gate model over the Estate Link Road, 6 m past the gate line T on the estate side (owner
 * decision, 16 Dec 2026: it replaces the plain arch at T). Both worlds draw it at the same place, so it never appears or vanishes when the
 * world swaps at T. Its legs are colliders in both worlds (linkPhysics.ts); the road passes through the
 * opening (LINK_GATE in abujaLink.ts).
 *
 * Two copies (tools/asset-pipeline/build-estate.mjs, models/landmarks/): the full-detail one within NEAR
 * (not on Low), the light one out to FAR; both load during play only, as the Estate buildings do.
 */
const NEAR = 60, FAR = 320;
/** Half a turn if the model's front (coat of arms) faces the wrong way: checked on screen. */
const FRONT_FLIP = 0;

/** The base sits this far below the road, so the plinth under the opening is flush with it (LINK_GATE.sink). */
const DROP = LINK_GATE.sink * LINK_GATE.scale;

function placement(world: 'wuse' | 'estate'): { at: [number, number, number]; yaw: number } {
  if (world === 'wuse') return { at: [GATE_AT[0], LINK_Y - DROP, GATE_AT[1]], yaw: Math.atan2(-GATE_NN[1], GATE_NN[0]) + FRONT_FLIP };
  const o = abujaToEstate(GATE_AT[0], GATE_AT[1]);
  const e = abujaToEstate(GATE_AT[0] + GATE_NN[0], GATE_AT[1] + GATE_NN[1]);
  const nn: XZ = [e[0] - o[0], e[1] - o[1]];
  return { at: [o[0], LINK_Y - ESTATE_DY - DROP, o[1]], yaw: Math.atan2(-nn[1], nn[0]) + FRONT_FLIP };
}

export const LinkGate: React.FC<{
  world: 'wuse' | 'estate';
  active: boolean;
  lowQuality: boolean;
  focusRef: React.MutableRefObject<THREE.Vector3>;
}> = ({ world, active, lowQuality, focusRef }) => {
  const { at, yaw } = useMemo(() => placement(world), [world]);
  const band = useRef<0 | 1 | 2>(0);
  const [shown, setShown] = useState<0 | 1 | 2>(0);
  useFrame(() => {
    const p = focusRef.current;
    const d = Math.hypot(p.x - at[0], p.z - at[2]);
    const b = band.current;
    let next: 0 | 1 | 2 = 0;
    if (active) {
      if (d < (b === 2 ? NEAR + 10 : NEAR)) next = 2;
      else if (d < (b >= 1 ? FAR + 20 : FAR)) next = 1;
    }
    if (next !== b) { band.current = next; setShown(next); }
  });
  return (
    <group name="estate-link-gate" position={at} rotation={[0, yaw, 0]} scale={LINK_GATE.scale}>
      <BuildingModel id="abuja-city-gate" folder="landmarks" band={shown} lowQuality={lowQuality} />
    </group>
  );
};
