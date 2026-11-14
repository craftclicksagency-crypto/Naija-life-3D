import { economy } from './demoEconomy';
import { localPlayerMotion } from '../engine/playerMotion';
import { audio } from '../engine/audio/audio';

export interface NairaBurst {
  id: number;
  origin: { x: number; y: number; z: number };
  startedAt: number;
  durationMs: number;
}

const BURST_DURATION_MS = 2000;
let seq = 0;
let currentBurst: NairaBurst | null = null;
let lastFeedback: { ok: boolean; text: string; at: number } | null = null;
const listeners = new Set<() => void>();

function playSprayChime() {
  const a = audio();
  if (!a) return;
  try {
    const { ctx, out } = a;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66]; // bright celebratory D major arpeggio
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.045 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.24);
      osc.connect(gain).connect(out);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.25);
    });
  } catch {
    /* Web Audio unavailable */
  }
}

export function triggerNairaSpray(amount = 1000): { ok: boolean; message: string } {
  const res = economy.sprayCash(amount);
  if (!res.ok) {
    lastFeedback = { ok: false, text: res.message, at: Date.now() };
    listeners.forEach((l) => l());
    return { ok: false, message: res.message };
  }
  const p = localPlayerMotion.position;
  currentBurst = {
    id: ++seq,
    origin: { x: p.x, y: p.y, z: p.z },
    startedAt: performance.now(),
    durationMs: BURST_DURATION_MS,
  };
  lastFeedback = {
    ok: true,
    text: `Sprayed ₦${amount.toLocaleString()}! +${res.value.cloutAdded} ⭐ Clout`,
    at: Date.now(),
  };
  playSprayChime();
  listeners.forEach((l) => l());
  return { ok: true, message: lastFeedback.text };
}

export function activeNairaBurst(): NairaBurst | null {
  if (!currentBurst) return null;
  if (performance.now() - currentBurst.startedAt > currentBurst.durationMs) {
    currentBurst = null;
    return null;
  }
  return currentBurst;
}

export function lastSprayFeedback() {
  return lastFeedback;
}

export function subscribeNairaSpray(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
