import { createContext, useContext } from 'react';
import * as THREE from 'three';
import type { Lamp } from '../../engine/sky/nightLights';
import { abujaToEstate, ESTATE_DY, ESTATE_FRAME, estateToAbuja } from './abujaLink';

/** Estate coordinates → Abuja frame, and back, as matrices (a rotation and a shift): each side draws the other with one. */
export const ESTATE_TO_ABUJA = (() => {
  const { origin: P, right: R, forward: F } = ESTATE_FRAME;
  return new THREE.Matrix4().set(R[0], 0, -F[0], P[0], 0, 1, 0, ESTATE_DY, R[1], 0, -F[1], P[1], 0, 0, 0, 1);
})();
export const ABUJA_TO_ESTATE = ESTATE_TO_ABUJA.clone().invert();

/** True while the estate is drawn inside Wuse II: its lamps then hang at their place in the Abuja frame. */
export const EstateStandsInWuse = createContext(false);
const same = (l: Lamp[]) => l;
const placed = (l: Lamp[]) => l.map((q) => { const [x, z] = estateToAbuja(q.x, q.z); return { x, y: q.y + ESTATE_DY, z }; });
/** The city's lamps, for the estate's own coordinates. */
export const lampsInEstate = (l: Lamp[]) => l.map((q) => { const [x, z] = abujaToEstate(q.x, q.z); return { x, y: q.y - ESTATE_DY, z }; });
export const useLampPlace = () => (useContext(EstateStandsInWuse) ? placed : same);
