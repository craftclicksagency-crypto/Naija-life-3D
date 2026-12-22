import { lazy, type ComponentType } from 'react';
import type * as THREE from 'three';
import type { Wuse2WorldProps } from './wuse2/Wuse2World';

/**
 * Client world loaders by registry entry key (packages/shared/src/worldRegistry.ts `entry`).
 * Abuja Estate (the default) is part of the main bundle and mounted directly by App; every
 * geographic district is a lazy chunk, loaded only when the player goes there.
 *
 * `preloadWorld(id)` resolves and caches the concrete component so road crossings can mount
 * the destination synchronously with zero `<Suspense fallback={null}>` blank/blue-void frames.
 */
type WorldComponent = ComponentType<Wuse2WorldProps>;

const loadedWorlds = new Map<string, WorldComponent>();
const loadedPrewarmers = new Map<string, (gl?: THREE.WebGLRenderer, camera?: THREE.Camera, scene?: THREE.Scene) => Promise<void>>();
const pendingLoads = new Map<string, Promise<WorldComponent | null>>();

export function preloadWorld(id: LoadableWorld): Promise<WorldComponent | null> {
  const existing = loadedWorlds.get(id);
  if (existing) return Promise.resolve(existing);
  const inflight = pendingLoads.get(id);
  if (inflight) return inflight;
  const p = import('./wuse2/Wuse2World')
    .then((m) => {
      loadedWorlds.set(id, m.default);
      if (typeof m.prewarmWuse2 === 'function') loadedPrewarmers.set(id, m.prewarmWuse2);
      return m.default;
    })
    .catch(() => {
      pendingLoads.delete(id);
      return null;
    });
  pendingLoads.set(id, p);
  return p;
}

export function prewarmLoadedWorld(id: LoadableWorld, gl?: THREE.WebGLRenderer, camera?: THREE.Camera, scene?: THREE.Scene): Promise<void> {
  const fn = loadedPrewarmers.get(id);
  if (fn) return fn(gl, camera, scene);
  return preloadWorld(id).then(() => loadedPrewarmers.get(id)?.(gl, camera, scene));
}

export function getLoadedWorld(id: string): WorldComponent | null {
  return loadedWorlds.get(id) ?? null;
}

export const WORLD_LOADERS = {
  'wuse-2': lazy(() =>
    import('./wuse2/Wuse2World').then((m) => {
      loadedWorlds.set('wuse-2', m.default);
      return m;
    }),
  ),
} as const;
export type LoadableWorld = keyof typeof WORLD_LOADERS;
export const isLoadableWorld = (id: string): id is LoadableWorld => id in WORLD_LOADERS;

/** District HUD of the Wuse II chunk (same chunk as its world). */
export const Wuse2HudLazy = lazy(() => import('./wuse2/Wuse2World').then((m) => ({ default: m.Wuse2Hud })));
