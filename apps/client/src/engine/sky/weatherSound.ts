import { audio } from '../audio/audio';

/** Rain and thunder, made in code like the game's other sounds (no audio files). Follows the sound settings. */
let rain: { gain: GainNode; tone: BiquadFilterNode; stop: () => void } | null = null;
let hiss: AudioBuffer | null = null;
function noiseBuffer(ctx: AudioContext) {
  if (!hiss || hiss.sampleRate !== ctx.sampleRate) {
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return hiss;
}
/** How hard it rains (0 to 1), and whether the listener is under a roof. */
export function setRainSound(amount: number, indoors: boolean) {
  if (amount < 0.03) { if (rain) { rain.stop(); rain = null; } return; }
  const a = audio();
  if (!a) return;
  if (!rain) {
    const src = a.ctx.createBufferSource(), tone = a.ctx.createBiquadFilter(), low = a.ctx.createBiquadFilter(), gain = a.ctx.createGain();
    src.buffer = noiseBuffer(a.ctx); src.loop = true; tone.type = 'lowpass'; low.type = 'highpass'; low.frequency.value = 350; gain.gain.value = 0;
    src.connect(low).connect(tone).connect(gain).connect(a.out); src.start();
    rain = { gain, tone, stop: () => { const t = a.ctx.currentTime; gain.gain.setTargetAtTime(0, t, 0.2); src.stop(t + 1); } };
  }
  rain.gain.gain.setTargetAtTime(amount * (indoors ? 0.05 : 0.11), a.ctx.currentTime, 0.4);
  rain.tone.frequency.setTargetAtTime(indoors ? 900 : 5200, a.ctx.currentTime, 0.4);
}
/** A roll of thunder that arrives `delay` seconds after its flash. */
export function thunder(delay: number, loud: number) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + delay, src = a.ctx.createBufferSource(), low = a.ctx.createBiquadFilter(), gain = a.ctx.createGain();
  src.buffer = noiseBuffer(a.ctx); src.loop = true; low.type = 'lowpass'; low.frequency.setValueAtTime(260, t); low.frequency.exponentialRampToValueAtTime(70, t + 3.5);
  gain.gain.setValueAtTime(0.0001, t);
  for (const [at, g] of [[0.08, 1], [0.5, 0.35], [0.9, 0.7], [1.7, 0.28], [2.3, 0.4], [4.2, 0.0001]]) gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, g * loud * 0.9), t + at);
  src.connect(low).connect(gain).connect(a.out); src.start(t); src.stop(t + 4.4);
}
