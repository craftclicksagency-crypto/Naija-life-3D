import { useSyncExternalStore } from 'react';

/**
 * Game sound (Web Audio). One audio context, created on the first user gesture (browsers only allow sound
 * after one), a master gain set from the player's sound settings (volume, mute: saved on this device), and a
 * listener that follows the camera so world sounds fade with distance (inverse distance, capped).
 *
 * Sounds are synthesised in code (no audio files, nothing to license).
 */
/** music: the theme on the title, character and arrival screens (the car radio has its own switch). */
export interface SoundSettings { volume: number; muted: boolean; music: boolean }
const KEY = 'naija.sound.v1';
const read = (): SoundSettings => {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j && typeof j.volume === 'number') return { volume: Math.max(0, Math.min(1, j.volume)), muted: !!j.muted, music: j.music !== false }; } catch { /* default */ }
  return { volume: 0.7, muted: false, music: true };
};
let settings: SoundSettings = typeof localStorage !== 'undefined' ? read() : { volume: 0.7, muted: false, music: true };
const listeners = new Set<() => void>();

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const applyMaster = () => { if (ctx && master) master.gain.setTargetAtTime(settings.muted ? 0 : settings.volume, ctx.currentTime, 0.02); };

export const soundSettings = {
  get: () => settings,
  set(next: Partial<SoundSettings>) {
    settings = { ...settings, ...next, volume: Math.max(0, Math.min(1, next.volume ?? settings.volume)) };
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* not saved */ }
    applyMaster();
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
};
export const useSoundSettings = () => useSyncExternalStore(soundSettings.subscribe, soundSettings.get, soundSettings.get);

/** The audio context, once the player has interacted with the page (null before that, or without Web Audio). */
export function audio(): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx || !master) return null;
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return { ctx, out: master };
}

function unlock() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined); return; }
  const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  // a gentle limiter so overlapping sounds never clip
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.15;
  master.connect(limiter).connect(ctx.destination);
  applyMaster();
}
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });

/** Put the listener at the camera (world x, y, z and its forward direction), once per frame. */
export function setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number) {
  if (!ctx) return;
  const l = ctx.listener;
  if (l.positionX) {
    const t = ctx.currentTime;
    l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t);
    l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t);
    l.upX.setValueAtTime(0, t); l.upY.setValueAtTime(1, t); l.upZ.setValueAtTime(0, t);
  } else {
    (l as unknown as { setPosition: (a: number, b: number, c: number) => void }).setPosition(x, y, z);
    (l as unknown as { setOrientation: (a: number, b: number, c: number, d: number, e: number, f: number) => void }).setOrientation(fx, fy, fz, 0, 1, 0);
  }
}

/** A sound source at a world position (null without audio): inverse distance, full volume within 4 m, silent past 150 m. */
export function worldPanner(x: number, y: number, z: number): PannerNode | null {
  const a = audio();
  if (!a) return null;
  const p = a.ctx.createPanner();
  p.panningModel = 'equalpower';
  p.distanceModel = 'inverse';
  p.refDistance = 4;
  p.maxDistance = 150;
  p.rolloffFactor = 1.1;
  if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else (p as unknown as { setPosition: (a: number, b: number, c: number) => void }).setPosition(x, y, z);
  p.connect(a.out);
  return p;
}
