import { useEffect, useState } from 'react';
import type { PlayerTransform } from '@naija-life/shared';
import { CharacterMotion, motionSnapshot } from './playerMotion';

/**
 * Throttled React view of a character's motion for UI (HUD location, minimap, interaction
 * prompts, shop panels). Samples `hz` times a second and only updates state when something a
 * player could see has changed, so standing still causes no re-renders at all.
 */
export function usePlayerSnapshot(motion: CharacterMotion, hz = 10): PlayerTransform {
  const [snap, setSnap] = useState<PlayerTransform>(() => motionSnapshot(motion));
  useEffect(() => {
    const id = window.setInterval(() => {
      setSnap((prev) => {
        const p = motion.position;
        const moved = Math.abs(p.x - prev.position.x) > 0.02 || Math.abs(p.y - prev.position.y) > 0.02 || Math.abs(p.z - prev.position.z) > 0.02;
        const turned = Math.abs(motion.rotationY - prev.rotationY) > 0.01;
        const changed = moved || turned || motion.isGrounded !== prev.isGrounded || motion.animation !== prev.animation;
        // Velocity going to rest matters for the speed readout; otherwise it rides along.
        const speedPrev = Math.hypot(prev.velocity.x, prev.velocity.z);
        const speedNow = Math.hypot(motion.velocity.x, motion.velocity.z);
        return changed || Math.abs(speedNow - speedPrev) > 0.05 ? motionSnapshot(motion) : prev;
      });
    }, 1000 / hz);
    return () => window.clearInterval(id);
  }, [motion, hz]);
  return snap;
}
