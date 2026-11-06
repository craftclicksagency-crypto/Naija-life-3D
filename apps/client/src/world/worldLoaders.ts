import { lazy } from 'react';

/**
 * Client world loaders by registry entry key (packages/shared/src/worldRegistry.ts `entry`).
 * Abuja Estate (the default) is part of the main bundle and mounted directly by App; every
 * geographic district is a lazy chunk, loaded only when the player goes there. Adding a district
 * = adding its registry record and one loader here.
 */
export const WORLD_LOADERS = {
  'wuse-2': lazy(() => import('./wuse2/Wuse2World')),
} as const;
export type LoadableWorld = keyof typeof WORLD_LOADERS;
export const isLoadableWorld = (id: string): id is LoadableWorld => id in WORLD_LOADERS;

/** District HUD of the Wuse II chunk (same chunk as its world). */
export const Wuse2HudLazy = lazy(() => import('./wuse2/Wuse2World').then((m) => ({ default: m.Wuse2Hud })));
