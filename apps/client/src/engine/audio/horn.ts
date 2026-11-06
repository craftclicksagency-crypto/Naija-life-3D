import { audio, worldPanner } from './audio';

/**
 * Car horns, synthesised (no audio file): two detuned square-ish tones a minor third apart (the usual
 * twin-tone car horn, around 400 and 500 Hz), softly clipped and band-passed so it sounds like a horn and
 * not a beep, with a short attack and release. Played at the car, so it fades with distance.
 *
 * Limits, so traffic never becomes a din:
 *  - one horn per car at a time; a car's horn follows the car while it sounds and stops when it unloads;
 *  - the player's horn sounds while held, up to 2 s per press;
 *  - AI horns: at most one at a time in the whole world, at least 3 s apart, short (a tap or two), and only
 *    when the caller decides (traffic: held a while by something that is not traffic);
 *  - every horn is quieter than full scale and the master limiter (audio.ts) catches overlaps.
 */
export interface HornHandle { stop(): void; move(x: number, y: number, z: number): void; readonly live: boolean }

interface Active { key: string; stop: (at?: number) => void; panner: PannerNode | null; end: number; ai: boolean }
const active = new Map<string, Active>();
let lastAi = -Infinity;
const MAX_PLAYER_S = 2;
const AI_GAP_S = 3;

/** Waveshaper curve: soft clipping (adds the horn's buzz). */
let curve: Float32Array | null = null;
function softClip() {
  if (curve) return curve;
  const n = 1024; curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(2.5 * x); }
  return curve;
}

/**
 * Start a horn for `key` at a world position. `pattern`: [on, off, on, …] seconds (AI taps); omitted, it
 * sounds until stop() (the player's horn, capped at 2 s). Returns null if no sound can play.
 */
export function startHorn(key: string, x: number, y: number, z: number, opts: { ai?: boolean; pattern?: number[]; pitch?: number; gain?: number } = {}): HornHandle | null {
  const a = audio();
  if (!a) return null;
  const now = a.ctx.currentTime;
  if (opts.ai) {
    if (now - lastAi < AI_GAP_S || [...active.values()].some((h) => h.ai && h.end > now)) return null;
    lastAi = now;
  }
  active.get(key)?.stop();
  const panner = worldPanner(x, y, z);
  if (!panner) return null;
  const pitch = opts.pitch ?? 1;
  const env = a.ctx.createGain();
  env.gain.value = 0;
  const band = a.ctx.createBiquadFilter();
  band.type = 'bandpass'; band.frequency.value = 1100 * pitch; band.Q.value = 0.8;
  const shaper = a.ctx.createWaveShaper();
  shaper.curve = softClip() as Float32Array<ArrayBuffer>;
  const mix = a.ctx.createGain();
  mix.gain.value = 0.35;
  const oscs = [410 * pitch, 492 * pitch].map((f, i) => { const o = a.ctx.createOscillator(); o.type = i ? 'sawtooth' : 'square'; o.frequency.value = f; o.connect(mix); return o; });
  mix.connect(shaper).connect(band).connect(env).connect(panner);
  const level = 0.55 * (opts.gain ?? 1);
  const pattern = opts.pattern;
  let end: number;
  if (pattern?.length) {
    let t = now;
    for (let i = 0; i < pattern.length; i++) {
      if (i % 2 === 0) { env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(level, t + 0.012); env.gain.setValueAtTime(level, t + pattern[i] - 0.05); env.gain.linearRampToValueAtTime(0, t + pattern[i]); }
      t += pattern[i];
    }
    end = t;
  } else {
    env.gain.setValueAtTime(0, now); env.gain.linearRampToValueAtTime(level, now + 0.012);
    end = now + MAX_PLAYER_S;
    env.gain.setValueAtTime(level, end - 0.06); env.gain.linearRampToValueAtTime(0, end);
  }
  for (const o of oscs) { o.start(now); o.stop(end + 0.05); }
  let live = true;
  const cleanup = () => { if (!live) return; live = false; for (const o of oscs) o.disconnect(); mix.disconnect(); shaper.disconnect(); band.disconnect(); env.disconnect(); panner.disconnect(); if (active.get(key) === h) active.delete(key); };
  oscs[0].onended = cleanup;
  const h: Active = {
    key, panner, end, ai: !!opts.ai,
    stop: () => {
      if (!live) return;
      const t = a.ctx.currentTime;
      env.gain.cancelScheduledValues(t); env.gain.setValueAtTime(env.gain.value, t); env.gain.linearRampToValueAtTime(0, t + 0.06);
      for (const o of oscs) { try { o.stop(t + 0.08); } catch { /* already stopped */ } }
      h.end = t + 0.08;
    },
  };
  active.set(key, h);
  return {
    stop: () => h.stop(),
    move: (px, py, pz) => { if (live && panner.positionX) { panner.positionX.value = px; panner.positionY.value = py; panner.positionZ.value = pz; } },
    get live() { return live; },
  };
}

/** Stop a car's horn (it unloads, or the player lets go). */
export function stopHorn(key: string) { active.get(key)?.stop(); }
/** Horns sounding now (tests, diagnostics). */
export const hornsActive = () => [...active.values()].filter((h) => { const a = audio(); return !a || h.end > a.ctx.currentTime; }).map((h) => ({ key: h.key, ai: h.ai }));
/** Stop every horn (leaving the world). */
export function stopAllHorns() { for (const h of active.values()) h.stop(); }
