import { audio, soundSettings, worldPanner } from './audio';
import { ENGINES, nearestCars, revsAt, type EngineKind, type EngineSpec } from './engineSoundCore';

/**
 * Engine sounds, made in code like the game's other sounds (no audio files, nothing to license): two tones at the
 * engine's firing rate, opened up by the revs and the load, and the hiss of the tyres. Electric cars hum instead.
 * Each comes from its car, so it fades with distance, and follows the player's sound settings.
 *
 * Cheap on a phone: at most MAX_VOICES cars sound (the nearest, the player's own first), set ten times a second.
 */
export interface SoundingCar { key: string; kind: EngineKind; x: number; y: number; z: number; speed: number; top: number; own: boolean }
const MAX_VOICES = 5, REACH = 70, EVERY = 0.1;
/** Under the music, not over it (the owner found 0.85 and 1 too loud, 19 December 2026). */
const OWN_LEVEL = 0.28, OTHER_LEVEL = 0.4;

interface Voice { kind: EngineKind; spec: EngineSpec; tones: OscillatorNode[]; hum: GainNode; filter: BiquadFilterNode; tyre: GainNode; out: GainNode; panner: PannerNode; gear: number; speed: number; load: number; rpm: number; level: number; stop: () => void }
const voices = new Map<string, Voice>();
let hiss: AudioBuffer | null = null;

function noise(ctx: AudioContext) {
  if (!hiss || hiss.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

function makeVoice(c: SoundingCar): Voice | null {
  const a = audio(), panner = worldPanner(c.x, c.y, c.z);
  if (!a || !panner) return null;
  const { ctx } = a, electric = c.kind === 'electric';
  const out = ctx.createGain(), hum = ctx.createGain(), filter = ctx.createBiquadFilter(), tyre = ctx.createGain(), road = ctx.createBiquadFilter(), src = ctx.createBufferSource();
  out.gain.value = 0; hum.gain.value = 0; tyre.gain.value = 0;
  filter.type = 'lowpass'; filter.frequency.value = 300; filter.Q.value = 0.7;
  road.type = 'bandpass'; road.frequency.value = 650; road.Q.value = 0.5;
  // the firing rate, and half of it a hair out of tune: the uneven beat of an engine
  const tones = ([[electric ? 'sine' : 'sawtooth', 0, 0.6], [electric ? 'sine' : 'square', 7, 0.4]] as const).map(([type, detune, g]) => {
    const o = ctx.createOscillator(), m = ctx.createGain();
    o.type = type; o.detune.value = detune; o.frequency.value = 30; m.gain.value = g;
    o.connect(m).connect(filter); o.start();
    return o;
  });
  src.buffer = noise(ctx); src.loop = true; src.start();
  filter.connect(hum).connect(out); src.connect(road).connect(tyre).connect(out); out.connect(panner);
  return {
    kind: c.kind, spec: ENGINES[c.kind], tones, hum, filter, tyre, out, panner, gear: 1, speed: c.speed, load: 0, rpm: 0, level: 0,
    stop: () => {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.08);
      for (const n of [...tones, src]) n.stop(t + 0.5);
      src.onended = () => { for (const n of [...tones, src, filter, hum, road, tyre, out, panner]) n.disconnect(); };
    },
  };
}

function setVoice(v: Voice, c: SoundingCar, dt: number, now: number) {
  const accel = (Math.abs(c.speed) - Math.abs(v.speed)) / dt;
  v.speed = c.speed;
  v.load += (Math.max(0, Math.min(1, accel / 4)) - v.load) * 0.35;
  const r = revsAt(v.spec, c.speed, c.top, v.load, v.gear), fast = Math.min(1, Math.abs(c.speed) / 25), set = (p: AudioParam, x: number, ease = 0.07) => p.setTargetAtTime(x, now, ease);
  v.gear = r.gear; v.rpm = r.rpm;
  if (v.kind === 'electric') {
    const f = 90 + Math.abs(c.speed) * 24;
    set(v.tones[0].frequency, f); set(v.tones[1].frequency, f * 1.5); set(v.filter.frequency, 2200);
    set(v.hum.gain, (0.05 * Math.min(1, Math.abs(c.speed) / 4) + 0.1 * v.load) * v.spec.level);
  } else {
    const f = (r.rpm / 60) * v.spec.pulses;
    set(v.tones[0].frequency, f); set(v.tones[1].frequency, f / 2);
    set(v.filter.frequency, 240 + 900 * r.rise + 450 * v.load, 0.1);
    set(v.hum.gain, (0.16 + 0.2 * r.rise + 0.16 * v.load) * v.spec.level);
  }
  set(v.tyre.gain, 0.16 * fast * fast);
  v.level = c.own ? OWN_LEVEL : OTHER_LEVEL;
  set(v.out.gain, v.level, 0.15);
  const p = v.panner;
  if (p.positionX) { set(p.positionX, c.x, 0.04); set(p.positionY, c.y, 0.04); set(p.positionZ, c.z, 0.04); } else (p as unknown as { setPosition: (a: number, b: number, c: number) => void }).setPosition(c.x, c.y, c.z);
}

let since = 0;
/** Once per frame, with the listener's place and every car whose engine runs. `cars` is asked only when it is time to set the sounds. */
export function stepEngines(dt: number, ear: { x: number; z: number }, cars: () => Omit<SoundingCar, never>[]) {
  if ((since += dt) < EVERY) return;
  const step = since;
  since = 0;
  const a = audio(), { muted, volume } = soundSettings.get();
  if (!a || a.ctx.state !== 'running' || muted || volume <= 0) { stopAllEngines(); return; }
  const near = nearestCars(cars().map((c) => ({ ...c, d: Math.hypot(c.x - ear.x, c.z - ear.z) })), MAX_VOICES, REACH), keep = new Set(near.map((c) => c.key));
  for (const [key, v] of voices) if (!keep.has(key)) { v.stop(); voices.delete(key); }
  for (const c of near) {
    let v = voices.get(c.key);
    if (!v) { const made = makeVoice(c); if (!made) return; voices.set(c.key, (v = made)); }
    setVoice(v, c, step, a.ctx.currentTime);
  }
}
/** Silence (leaving the world, sound off, or the page put away). */
export function stopAllEngines() { for (const v of voices.values()) v.stop(); voices.clear(); }
// no frames are drawn while the page is hidden, so nothing would move the sounds on: they stop, and come back with the next frame
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) stopAllEngines(); });

/** Engines sounding now (tests, diagnostics). */
export const enginesActive = () => [...voices].map(([key, v]) => ({ key, kind: v.kind, gear: v.gear, rpm: Math.round(v.rpm), speed: +v.speed.toFixed(2) }));
if (import.meta.env?.DEV) (window as unknown as { __engineSound: unknown }).__engineSound = { active: enginesActive, voices };
