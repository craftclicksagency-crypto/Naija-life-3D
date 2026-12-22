import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { localPlayerMotion } from '../../engine/playerMotion';
import { getLoadedWorld, preloadWorld, prewarmLoadedWorld } from '../worldLoaders';
import { WOMAN_ANKARA_URL, WOMAN_MUSLIM_URL } from '../../character/config/characterAssets';
import { taxiCar, TAXI_KEY } from '../../gameplay/taxiCar';
import { taxiDriver } from '../../gameplay/taxiDriver';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { activeLocation } from '../activeLocation';
import * as link from './abujaLink';
import { ESTATE_DY, GATE_MARGIN, abujaToEstate, abujaYawToEstate, estateToAbuja, estateYawToAbuja, gateCoord } from './abujaLink';

if (import.meta.env?.DEV) (window as unknown as { __link: unknown }).__link = link;

/**
 * Road-aligned transition between Abuja Estate and Wuse II on the Estate Link. Each frame the
 * player's position is checked against the gate; crossing it (with a margin, so it never bounces)
 * hands over to the other world at the same place, height and heading. Approaching the gate
 * preloads the destination world chunk and essential assets so the swap happens synchronously
 * with no loading screen, blue void, or movement freeze.
 */
export interface LinkCrossing { to: 'abuja-estate' | 'wuse-2'; x: number; y: number; z: number; yaw: number }
let handler: ((c: LinkCrossing) => void) | null = null;
/** The app registers how to switch worlds (App.tsx: travel with a road arrival). */
export const linkTransit = { setHandler(h: ((c: LinkCrossing) => void) | null) { handler = h; } };

const PRELOAD_DIST = 160;
let assetsWarmed = false;

/** Preloads the Wuse II world component and essential crossing assets ahead of the gate. */
export function preloadWuse2(): Promise<unknown> {
  if (!assetsWarmed) {
    assetsWarmed = true;
    useGLTF.preload(WOMAN_MUSLIM_URL);
    useGLTF.preload(WOMAN_ANKARA_URL);
  }
  return preloadWorld('wuse-2');
}

export const isWuse2Preloaded = () => getLoadedWorld('wuse-2') !== null;

export const LinkWatcher: React.FC<{ world: 'wuse' | 'estate' }> = ({ world }) => {
  const fired = useRef(false);
  const prewarmStarted = useRef(false);
  const { gl, camera } = useThree();
  // Gently pre-warm Wuse II geometry, textures, and shaders in frame slices while in Abuja Estate
  // so crossing Gate T cold has zero shader/geometry stall.
  useEffect(() => {
    if (world !== 'estate') return;
    const t = setTimeout(() => {
      if (prewarmStarted.current) return;
      prewarmStarted.current = true;
      void preloadWuse2().then(() => prewarmLoadedWorld('wuse-2', gl, camera, gl.shadowMap.enabled));
    }, 1800);
    return () => clearTimeout(t);
  }, [world, gl, camera]);
  useFrame(() => {
    if (fired.current) return;
    // During carry the arrival reset can push the unseated avatar back across
    // the bend. Only the restored passenger's vehicle may trigger another gate.
    const ride = taxiDriver.state() === 'riding';
    const taxi = ride ? taxiCar.get() : null;
    if (ride) {
      const area = world === 'wuse' ? 'wuse-2' : 'abuja-estate';
      const occ = vehicleOccupancy.get().occupied;
      const location = activeLocation.get();
      if (location.phase !== 'ready' || location.id !== area || taxi?.location !== area ||
          !taxi.world || occ?.instanceId !== TAXI_KEY || occ.driver) return;
    }
    const p = taxi?.world ?? localPlayerMotion.position;
    const yaw = taxi?.world?.yaw ?? localPlayerMotion.rotationY;
    const [X, Z] = world === 'wuse' ? [p.x, p.z] : estateToAbuja(p.x, p.z);
    const g = gateCoord(X, Z);
    if (g == null) return;
    // The nearest segment changes at the bend; require the same side as routing.
    if (ride && (world === 'wuse' ? g > GATE_MARGIN : g < -GATE_MARGIN) && link.pastGate(X, Z) !== (world === 'wuse')) return;
    if (world === 'estate' && g < PRELOAD_DIST) {
      if (!prewarmStarted.current) {
        prewarmStarted.current = true;
        void preloadWuse2().then(() => prewarmLoadedWorld('wuse-2', gl, camera, gl.shadowMap.enabled));
      } else {
        void preloadWuse2();
      }
    }
    if (world === 'wuse' && g > GATE_MARGIN) {
      const [x, z] = abujaToEstate(X, Z);
      fired.current = true;
      handler?.({ to: 'abuja-estate', x, y: p.y - ESTATE_DY, z, yaw: abujaYawToEstate(yaw) });
    } else if (world === 'estate' && g < -GATE_MARGIN) {
      fired.current = true;
      if (getLoadedWorld('wuse-2')) {
        handler?.({ to: 'wuse-2', x: X, y: p.y + ESTATE_DY, z: Z, yaw: estateYawToAbuja(yaw) });
      } else {
        // Keep Abuja Estate mounted and collidable along the 28 m stub until Wuse2World is cached,
        // then hand off synchronously at the player's live pose (zero Suspense blue void).
        void preloadWuse2().then(() => {
          const live = (ride ? taxiCar.get()?.world : null) ?? localPlayerMotion.position;
          const liveYaw = (ride ? taxiCar.get()?.world?.yaw : null) ?? localPlayerMotion.rotationY;
          const [lX, lZ] = estateToAbuja(live.x, live.z);
          handler?.({ to: 'wuse-2', x: lX, y: live.y + ESTATE_DY, z: lZ, yaw: estateYawToAbuja(liveYaw) });
        });
      }
    }
  });
  return null;
};
