import React, { useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BuildingModel } from '../buildings/EstateBuildings';
import { CITY_GATE, CITY_GATE_AT, CITY_GATE_BASE_Y, CITY_GATE_SPAN } from './cityGatePlace';

/** The Abuja gate over Ibrahim Babangida Way (cityGatePlace.ts). The detailed model near the player (not on Low), the light one out to FAR. */
const NEAR = 60, FAR = 320;
const YAW = Math.atan2(-CITY_GATE_SPAN[1], CITY_GATE_SPAN[0]);

export const CityGate: React.FC<{ active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ active, lowQuality, focusRef }) => {
  const band = useRef<0 | 1 | 2>(0);
  const [shown, setShown] = useState<0 | 1 | 2>(0);
  useFrame(() => {
    const p = focusRef.current, d = Math.hypot(p.x - CITY_GATE_AT[0], p.z - CITY_GATE_AT[1]), b = band.current;
    let next: 0 | 1 | 2 = 0;
    if (active) {
      if (d < (b === 2 ? NEAR + 10 : NEAR)) next = 2;
      else if (d < (b >= 1 ? FAR + 20 : FAR)) next = 1;
    }
    if (next !== b) { band.current = next; setShown(next); }
  });
  return (
    <group name="city-gate" position={[CITY_GATE_AT[0], CITY_GATE_BASE_Y, CITY_GATE_AT[1]]} rotation={[0, YAW, 0]} scale={CITY_GATE.scale}>
      <BuildingModel id="abuja-city-gate" folder="landmarks" band={shown} lowQuality={lowQuality} />
    </group>
  );
};
