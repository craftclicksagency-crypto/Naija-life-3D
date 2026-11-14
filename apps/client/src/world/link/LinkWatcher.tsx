import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { localPlayerMotion } from '../../engine/playerMotion';
import * as link from './abujaLink';
import { ESTATE_DY, GATE_MARGIN, abujaToEstate, abujaYawToEstate, estateToAbuja, estateYawToAbuja, gateCoord } from './abujaLink';

if (import.meta.env?.DEV) (window as unknown as { __link: unknown }).__link = link;

/**
 * Road-aligned transition between Abuja Estate and Wuse II on the Estate Link. Each frame the
 * player's position is checked against the gate; crossing it (with a margin, so it never bounces)
 * hands over to the other world at the same place, height and heading. Approaching the gate
 * preloads the other world so the swap is short.
 */
export interface LinkCrossing { to: 'abuja-estate' | 'wuse-2'; x: number; y: number; z: number; yaw: number }
let handler: ((c: LinkCrossing) => void) | null = null;
/** The app registers how to switch worlds (App.tsx: travel with a road arrival). */
export const linkTransit = { setHandler(h: ((c: LinkCrossing) => void) | null) { handler = h; } };

let preloaded = false;
const PRELOAD_DIST = 140;
const preloadWuse2 = () => { if (preloaded) return; preloaded = true; void import('../wuse2/Wuse2World'); };

export const LinkWatcher: React.FC<{ world: 'wuse' | 'estate' }> = ({ world }) => {
  const fired = useRef(false);
  useFrame(() => {
    if (fired.current) return;
    const p = localPlayerMotion.position, yaw = localPlayerMotion.rotationY;
    const [X, Z] = world === 'wuse' ? [p.x, p.z] : estateToAbuja(p.x, p.z);
    const g = gateCoord(X, Z);
    if (g == null) return;
    if (world === 'estate' && g < PRELOAD_DIST) preloadWuse2();
    if (world === 'wuse' && g > GATE_MARGIN) {
      const [x, z] = abujaToEstate(X, Z);
      fired.current = true;
      handler?.({ to: 'abuja-estate', x, y: p.y - ESTATE_DY, z, yaw: abujaYawToEstate(yaw) });
    } else if (world === 'estate' && g < -GATE_MARGIN) {
      fired.current = true;
      handler?.({ to: 'wuse-2', x: X, y: p.y + ESTATE_DY, z: Z, yaw: estateYawToAbuja(yaw) });
    }
  });
  return null;
};
