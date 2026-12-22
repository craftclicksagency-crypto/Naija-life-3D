import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { localPlayerMotion } from '../../engine/playerMotion';
import { getLoadedWorld, preloadWorld, prewarmLoadedWorld } from '../worldLoaders';
import { prepareStreet } from '../streetlife/streetStore';
import type { GraphicsQuality } from '../../types';
import { CHARACTER_ASSETS } from '../../character/config/characterAssets';
import * as link from './abujaLink';
import { ESTATE_DY, GATE_MARGIN, abujaToEstate, abujaYawToEstate, estateToAbuja, estateYawToAbuja, gateCoord, onWuseLink } from './abujaLink';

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
    // The models Wuse II's street NPCs draw (StreetNpcLayer passes `npc`): the light copies, not the
    // full player models, which were 24 MB of background download while still in the Estate.
    for (const id of ['woman_muslim', 'ankara_elegance'] as const) {
      const { npcGlbUrl, glbUrl } = CHARACTER_ASSETS[id];
      const url = npcGlbUrl ?? glbUrl;
      if (url) useGLTF.preload(url);
    }
  }
  return preloadWorld('wuse-2');
}

export const isWuse2Preloaded = () => getLoadedWorld('wuse-2') !== null;

export const LinkWatcher: React.FC<{ world: 'wuse' | 'estate'; prewarmAtSpawn?: boolean; quality?: GraphicsQuality }> = ({ world, prewarmAtSpawn = true, quality }) => {
  const fired = useRef(false);
  const prewarmStarted = useRef(false);
  const { gl, camera, scene } = useThree();
  // Gently pre-warm Wuse II geometry, textures, and shaders in frame slices while in Abuja Estate
  // so crossing Gate T cold has zero shader/geometry stall.
  useEffect(() => {
    if (world !== 'estate' || !prewarmAtSpawn) return;
    const t = setTimeout(() => {
      if (prewarmStarted.current) return;
      prewarmStarted.current = true;
      void preloadWuse2().then(() => prewarmLoadedWorld('wuse-2', gl, camera, scene));
    }, 1800);
    return () => clearTimeout(t);
  }, [world, prewarmAtSpawn, gl, camera, scene]);
  useFrame(() => {
    if (fired.current) return;
    const p = localPlayerMotion.position, yaw = localPlayerMotion.rotationY;
    const [X, Z] = world === 'wuse' ? [p.x, p.z] : estateToAbuja(p.x, p.z);
    const g = gateCoord(X, Z);
    if (g == null) return;
    if (world === 'estate' && g < PRELOAD_DIST && !prewarmStarted.current) {
      prewarmStarted.current = true;
      void preloadWuse2().then(() => prewarmLoadedWorld('wuse-2', gl, camera, scene));
    }
    if (world === 'wuse' && quality && g > -PRELOAD_DIST && !prewarmStarted.current) {
      prewarmStarted.current = true;
      void prepareStreet(quality); // normally done already: EstateInWuse draws the estate from much further away
    }
    // in Wuse II only on the drawn link (the stub past the gate): the rest of the estate side lies inside the
    // south tile (wuse2-s1), whose real ground a player can walk on without being swapped into the estate
    if (world === 'wuse' && g > GATE_MARGIN && onWuseLink(X, Z)) {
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
          const live = localPlayerMotion.position;
          const liveYaw = localPlayerMotion.rotationY;
          const [lX, lZ] = estateToAbuja(live.x, live.z);
          handler?.({ to: 'wuse-2', x: lX, y: live.y + ESTATE_DY, z: lZ, yaw: estateYawToAbuja(liveYaw) });
        });
      }
    }
  });
  return null;
};
