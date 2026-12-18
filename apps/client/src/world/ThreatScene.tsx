import React, { Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { GltfCharacter } from '../character/GltfCharacter';
import type { CharacterAssetId } from '../character/config/characterAssets';
import { createCharacterMotion, localPlayerMotion, type CharacterMotion } from '../engine/playerMotion';
import { useUnderworld } from '../gameplay/underworld';
import type { ThreatKind } from '../gameplay/underworldCore';
import { StreetCast } from './streetCast';

/**
 * The street encounter behind the Underworld threats (owner decision, 16 Dec 2026: "Street Runner and Mask Man go in
 * Underworld scenes"; 18 Dec 2026: the owner's Gost upload leads the kidnap ambush's "masked men", with Mask Man). While a shakedown or a kidnap ambush is open, two men come up behind the player on foot, step
 * round in front of them and stand facing them; once the player resolves it on the phone (pay, intimidate, fight),
 * they run off ahead, away from the camera, and fade out. Presentation only: the encounter's rules stay in gameplay/underworldCore.ts.
 *
 * Until they are close they follow the player's own recent footsteps, so they only walk where the player has walked
 * (no navmesh is needed, and they do not come through walls). The last few metres are a short walk to a spot in front
 * of the player, in the direction the player faces. If the player has hardly moved, they come from behind the
 * player's back, where the camera is.
 */

type Threat = Exclude<ThreatKind, 'none'>;
/** The two men for each threat. A player wearing one of these looks meets the Shadow model in their place. */
const CREWS: Record<Threat, readonly CharacterAssetId[]> = {
  'thug-shakedown': ['street_runner', 'mask_man'],
  'kidnap-ambush': ['gost', 'mask_man'],
};
const SPARE: CharacterAssetId = 'shadow_figure';

const TRAIL_STEP = 0.5; // m between recorded footsteps
const TRAIL_MAX = 90; // footsteps kept (about 45 m)
const START_BACK = 13; // m behind the player along the trail
const CLOSE = 5; // m: from here they leave the footsteps and walk to their spot
const WALK = 1.7; // m/s
const RUN = 4.8;
const LEAVE_SECONDS = 3;
/** Where each man stands: angle from the player's facing (radians) and distance (m). */
const SLOTS = [
  { angle: -0.34, dist: 3.0 },
  { angle: 0.38, dist: 3.3 },
];

type Point = { x: number; y: number; z: number };

interface Thug {
  motion: CharacterMotion;
  slot: (typeof SLOTS)[number];
  /** Absolute index of the footstep the man is walking to (-1: none yet). */
  next: number;
  phase: 'follow' | 'close' | 'stand' | 'leave';
  /** The player's position and facing when this man picked his spot. */
  anchor: { x: number; z: number; yaw: number } | null;
  /** Footsteps back the way they came (leaving). */
  exit: Point[];
  leaveT: number;
}

/** Players wearing one of the crew's looks meet the spare model instead, never a copy of themselves. */
export function threatCrew(player: CharacterAssetId | null | undefined, threat: Threat = 'thug-shakedown'): CharacterAssetId[] {
  return CREWS[threat].map((id) => (id === player ? SPARE : id));
}

const yawTo = (dx: number, dz: number) => Math.atan2(dx, dz);
const turn = (from: number, to: number, max: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
};
const spot = (t: Thug) => {
  const a = t.anchor!;
  const yaw = a.yaw + t.slot.angle;
  return { x: a.x + Math.sin(yaw) * t.slot.dist, z: a.z + Math.cos(yaw) * t.slot.dist };
};

export const ThreatScene: React.FC<{ paused?: boolean }> = ({ paused = false }) => {
  const { activeThreat } = useUnderworld();
  const player = useContext(StreetCast)?.player;
  // The threat that brought the men: kept while they leave (activeThreat is already 'none' by then).
  const [threat, setThreat] = useState<Threat>('thug-shakedown');
  const crew = useMemo(() => threatCrew(player, threat), [player, threat]);

  // Footsteps of the player on foot. `base` is the absolute index of trail[0].
  const trail = useRef<Point[]>([]);
  const base = useRef(0);
  const thugs = useRef<Thug[] | null>(null);
  const [shown, setShown] = useState(false);

  if (import.meta.env.DEV) {
    // Read by the scratch checks: where the two men are and what they are doing.
    (window as unknown as { __threatScene: () => unknown }).__threatScene = () => ({
      steps: trail.current.length,
      thugs: thugs.current?.map((t) => ({ phase: t.phase, x: +t.motion.position.x.toFixed(2), z: +t.motion.position.z.toFixed(2), anim: t.motion.animation })) ?? null,
    });
  }

  // A threat opens: place the pair back along the footsteps. It closes: send them off.
  useEffect(() => {
    if (activeThreat !== 'none') {
      if (thugs.current && thugs.current.some((t) => t.phase !== 'leave')) return;
      const p = localPlayerMotion.position;
      const steps = trail.current;
      let i = steps.length - 1;
      let dist = 0;
      while (i > 0 && dist < START_BACK) {
        dist += Math.hypot(steps[i].x - steps[i - 1].x, steps[i].z - steps[i - 1].z);
        i--;
      }
      const fromTrail = steps.length > 1 && dist > CLOSE;
      const yaw = localPlayerMotion.rotationY;
      const start: Point = fromTrail ? steps[i] : { x: p.x - Math.sin(yaw) * 7, y: p.y, z: p.z - Math.cos(yaw) * 7 };
      thugs.current = SLOTS.map((slot, k) => {
        const across = (k === 0 ? -1 : 1) * 0.7;
        const m = createCharacterMotion({ x: start.x + Math.cos(yaw) * across, y: start.y, z: start.z - Math.sin(yaw) * across });
        m.rotationY = yawTo(p.x - start.x, p.z - start.z);
        m.animation = 'walk';
        return { motion: m, slot, next: fromTrail ? base.current + i + 1 : -1, phase: 'follow', anchor: null, exit: [], leaveT: 0 };
      });
      setThreat(activeThreat);
      setShown(true);
    } else if (thugs.current) {
      for (const t of thugs.current) {
        if (t.phase === 'leave') continue;
        // Still behind the player: back the way they came (the footsteps before the one they were heading to, newest
        // first). Already in front: straight on, away from the player and the camera behind them, never through it.
        const upTo = Math.max(0, Math.min(trail.current.length, t.next - base.current));
        t.exit = t.phase === 'follow' ? trail.current.slice(Math.max(0, upTo - 30), upTo).reverse() : [];
        t.phase = 'leave';
        t.leaveT = 0;
        if (t.exit.length === 0) {
          // On in the direction the player faced when they stepped up: the way the player was walking, so open ground,
          // and side by side rather than spreading into fences.
          const yaw = t.anchor?.yaw ?? localPlayerMotion.rotationY;
          const pos = t.motion.position;
          t.exit = [{ x: pos.x + Math.sin(yaw) * 18, y: pos.y, z: pos.z + Math.cos(yaw) * 18 }];
        }
      }
    }
  }, [activeThreat]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const pm = localPlayerMotion;
    const p = pm.position;

    // Record footsteps on foot only (a car's path may cross places a pedestrian cannot reach).
    if (!pm.isSeated) {
      const steps = trail.current;
      const last = steps[steps.length - 1];
      const moved = last ? Math.hypot(p.x - last.x, p.z - last.z) : Infinity;
      if (moved > TRAIL_STEP) {
        if (last && moved > 8) {
          // A jump (travel, respawn): the old footsteps no longer lead here.
          base.current += steps.length;
          steps.length = 0;
        }
        steps.push({ x: p.x, y: p.y, z: p.z });
        if (steps.length > TRAIL_MAX) {
          steps.shift();
          base.current++;
        }
      }
    }

    const list = thugs.current;
    if (!list || paused) return;
    let gone = 0;
    for (const t of list) {
      const m = t.motion;
      const pos = m.position;
      const toPx = p.x - pos.x, toPz = p.z - pos.z;
      const distPlayer = Math.hypot(toPx, toPz);

      let target: { x: number; y?: number; z: number } | undefined;
      let speed = WALK;
      if (t.phase === 'leave') {
        t.leaveT += dt;
        if (t.leaveT > LEAVE_SECONDS) { gone++; continue; }
        while (t.exit.length > 1 && Math.hypot(t.exit[0].x - pos.x, t.exit[0].z - pos.z) < 0.5) t.exit.shift();
        target = t.exit[0];
        speed = RUN;
      } else {
        if (t.phase === 'follow' && distPlayer < CLOSE) {
          t.phase = 'close';
          t.anchor = { x: p.x, z: p.z, yaw: pm.rotationY };
        } else if (t.phase !== 'follow' && distPlayer > CLOSE + 2) {
          t.phase = 'follow';
          t.anchor = null;
        } else if (t.anchor && Math.hypot(p.x - t.anchor.x, p.z - t.anchor.z) > 2) {
          t.phase = 'close';
          t.anchor = { x: p.x, z: p.z, yaw: pm.rotationY };
        }

        if (t.phase === 'follow') {
          const newest = base.current + trail.current.length - 1;
          if (t.next < 0) t.next = newest;
          const atStep = (i: number) => trail.current[Math.max(0, i - base.current)];
          let step = atStep(t.next);
          while (step && t.next < newest && Math.hypot(step.x - pos.x, step.z - pos.z) < 0.6) step = atStep(++t.next);
          // At the newest footstep (the player drove off, or stands still out of reach): wait there.
          const waiting = step && t.next >= newest && Math.hypot(step.x - pos.x, step.z - pos.z) < 0.3;
          target = waiting ? undefined : step ?? p;
        } else {
          const s = spot(t);
          const off = Math.hypot(s.x - pos.x, s.z - pos.z);
          if (t.phase === 'close' && off < 0.25) t.phase = 'stand';
          else if (t.phase === 'stand' && off > 1.2) t.phase = 'close';
          if (t.phase === 'close') target = s;
        }
      }

      if (target) {
        let mx = target.x - pos.x, mz = target.z - pos.z;
        const len = Math.hypot(mx, mz);
        // Step round the player rather than through them.
        if (t.phase !== 'leave' && distPlayer < 1.4 && distPlayer > 1e-3) {
          const push = (1.4 - distPlayer) * 2;
          mx -= (toPx / distPlayer) * push;
          mz -= (toPz / distPlayer) * push;
        }
        const ml = Math.hypot(mx, mz);
        if (ml > 1e-3 && len > 1e-3) {
          const move = Math.min(speed * dt, len);
          pos.x += (mx / ml) * move;
          pos.z += (mz / ml) * move;
          m.velocity.set((mx / ml) * speed, 0, (mz / ml) * speed);
          m.rotationY = turn(m.rotationY, yawTo(mx, mz), 6 * dt);
          m.animation = speed >= RUN ? 'run' : 'walk';
        }
        const y = target.y ?? p.y;
        pos.y += (y - pos.y) * Math.min(1, dt * 4);
      } else {
        // Standing: face the player.
        m.velocity.set(0, 0, 0);
        m.animation = 'idle';
        if (distPlayer > 0.1) m.rotationY = turn(m.rotationY, yawTo(toPx, toPz), 4 * dt);
        pos.y += (p.y - pos.y) * Math.min(1, dt * 4);
      }
    }
    if (gone === list.length) {
      thugs.current = null;
      setShown(false);
    }
  });

  if (!shown || !thugs.current) return null;
  return (
    <group name="underworld-threat">
      {thugs.current.map((t, k) => (
        <Suspense key={k} fallback={null}>
          <GltfCharacter
            motion={t.motion}
            position={{ x: 0, y: 0, z: 0 }}
            rotationY={0}
            velocity={{ x: 0, y: 0, z: 0 }}
            animation="idle"
            displayName={threat === 'kidnap-ambush' ? 'Ambusher' : 'Area boy'}
            assetId={crew[k]}
            npc
            gender="male"
            clothColor={null}
            fade={() => (t.phase === 'leave' ? Math.max(0, Math.min(1, LEAVE_SECONDS - t.leaveT)) : 1)}
          />
        </Suspense>
      ))}
    </group>
  );
};
