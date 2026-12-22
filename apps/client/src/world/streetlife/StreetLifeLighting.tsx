import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { abujaToEstate } from '../link/abujaLink';
import { WorldSky, sunlight } from '../sky/WorldSky';

/** A direction of the Abuja frame in the estate's own (the estate is drawn turned), so both worlds share one sun. */
const O = abujaToEstate(0, 0);
const intoEstate = (x: number, z: number): [number, number] => { const p = abujaToEstate(x, z); return [p[0] - O[0], p[1] - O[1]]; };

interface Props {
  shadows: boolean;
  shadowMapSize: number;
  /** World point the shadow frustum should cover (player, or reference view focus). */
  focus: React.MutableRefObject<THREE.Vector3>;
}

export const StreetLifeLighting: React.FC<Props> = ({ shadows, shadowMapSize, focus }) => {
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null);
  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    scene.add(light.target);
    return () => {
      scene.remove(light.target);
    };
  }, [scene]);

  // Keep a tight shadow frustum centred on the focus so detail stays sharp on mobile.
  const SHADOW_RANGE = 34;
  useFrame(() => {
    const light = sun.current;
    if (!light) return;
    const f = focus.current;
    light.target.position.set(f.x, 0, f.z);
    light.position.copy(light.target.position).addScaledVector(sunlight.towards, 80);
    light.color.copy(sunlight.colour); light.intensity = sunlight.power;
    light.target.updateMatrixWorld();
  });

  return (
    <>
      <WorldSky turn={intoEstate} />
      <directionalLight
        ref={sun}
        color="#ffc286"
        intensity={4.3}
        castShadow={shadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-left={-SHADOW_RANGE}
        shadow-camera-right={SHADOW_RANGE}
        shadow-camera-top={SHADOW_RANGE}
        shadow-camera-bottom={-SHADOW_RANGE}
        shadow-camera-near={1}
        shadow-camera-far={200}
      />
    </>
  );
};
