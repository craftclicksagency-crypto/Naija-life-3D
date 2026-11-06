import React, { useSyncExternalStore } from 'react';
import type { PlayerTransform } from '@naija-life/shared';
import { localPlayerMotion, motionSnapshot } from './playerMotion';

/**
 * The local player's position for UI (HUD, minimap, prompts, panels): one shared snapshot, sampled
 * 10 times a second and replaced only when something a player could see has changed. Every <WithPlayer>
 * reads the same snapshot, so a tick is one React commit for all of them (not one per piece of UI),
 * and only those subtrees re-render while the player moves, not the whole app and its 3D scene.
 */
const HZ = 10;
let snap: PlayerTransform = motionSnapshot(localPlayerMotion);
const listeners = new Set<() => void>();
let timer: number | undefined;
function sample() {
  const m = localPlayerMotion, p = m.position, prev = snap;
  const moved = Math.abs(p.x - prev.position.x) > 0.02 || Math.abs(p.y - prev.position.y) > 0.02 || Math.abs(p.z - prev.position.z) > 0.02;
  const turned = Math.abs(m.rotationY - prev.rotationY) > 0.01;
  // velocity going to rest matters for the speed readout; otherwise it rides along
  const speedChange = Math.abs(Math.hypot(m.velocity.x, m.velocity.z) - Math.hypot(prev.velocity.x, prev.velocity.z)) > 0.05;
  if (!(moved || turned || speedChange || m.isGrounded !== prev.isGrounded || m.animation !== prev.animation)) return;
  snap = motionSnapshot(m);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  timer ??= window.setInterval(sample, 1000 / HZ);
  return () => { listeners.delete(l); if (!listeners.size && timer !== undefined) { window.clearInterval(timer); timer = undefined; } };
};
const get = () => snap;

export const WithPlayer: React.FC<{ children: (t: PlayerTransform) => React.ReactNode }> = ({ children }) => {
  const t = useSyncExternalStore(subscribe, get, get);
  return <>{children(t)}</>;
};
