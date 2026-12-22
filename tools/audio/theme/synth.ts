import type { Note, Voice } from './score.ts';

/** Plays a song with plain oscillators and noise on an offline context: render.mjs uses it to make the files. */
export interface ThemeBus { play(n: Note, loopStart: number): void; out: GainNode; close(): void }
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Seconds from the start of the loop for a place in sixteenths; every second sixteenth comes late by the song's swing. */
export const timeOf = (at: number, song: { bpm: number; swing: number }) => ((at + (at % 2 === 1 ? song.swing : 0)) * 15) / song.bpm;

export function createThemeBus(ctx: BaseAudioContext, to: AudioNode, song: { bpm: number; swing: number; mix: Partial<Record<Voice, number>> }): ThemeBus {
  const secondsFor = (len: number) => (len * 15) / song.bpm;
  const out = ctx.createGain(); out.connect(to);
  const gain = (v: number, dest: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; };
  const filter = (type: BiquadFilterType, f: number, q: number, dest: AudioNode) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; x.connect(dest); return x; };
  const side = (pan: number, dest: AudioNode): AudioNode => { if (!ctx.createStereoPanner) return dest; const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest); return p; };

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noise.getChannelData(0); let s = 22222; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; } }

  // an echo of three sixteenths, for the whistle and the guitar
  const echo = ctx.createDelay(1); echo.delayTime.value = secondsFor(3);
  const echoTone = filter('lowpass', 2400, 0.5, gain(0.5, out)); echo.connect(echoTone); echoTone.connect(gain(0.36, echo));

  // the sub is pushed a little so a phone speaker, which cannot play 40 Hz, still carries it
  const drive = ctx.createWaveShaper(); drive.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(((i - 512) / 512) * 2.6));
  drive.connect(filter('lowpass', 900, 0.4, gain(0.42, out)));
  const duck = gain(1, drive);

  const whistleOut = filter('lowpass', 3200, 0.7, gain(0.17, out)); whistleOut.connect(gain(0.09, echo));
  const guitarOut = filter('highpass', 350, 0.5, side(0.35, gain(0.3, out))); guitarOut.connect(gain(0.1, echo));
  const keysOut = filter('lowpass', 1900, 0.6, side(-0.2, gain(0.24, out)));
  const drums = gain(0.9, out), right = side(0.3, drums), left = side(-0.35, drums);

  // the pad, arpeggio and chords make room for every kick
  const pump = gain(1, out);
  const padOut = filter('lowpass', 1100, 0.5, gain(0.1, pump));
  const arpOut = side(0.25, gain(0.075, pump)); (arpOut as AudioNode).connect(gain(0.03, echo));
  const brassOut = filter('lowpass', 1500, 0.8, gain(0.12, pump));
  const stabOut = filter('highpass', 300, 0.5, side(-0.25, gain(0.12, pump)));
  const leadOut = filter('lowpass', 3000, 0.6, gain(0.12, out)); leadOut.connect(gain(0.05, echo));
  const bellOut = side(0.15, gain(0.2, out)); bellOut.connect(gain(0.09, echo));
  const woodOut = side(-0.15, gain(0.28, out)); woodOut.connect(gain(0.05, echo));
  const fluteOut = filter('lowpass', 3500, 0.5, gain(0.2, out)); fluteOut.connect(gain(0.08, echo));
  const pulseOut = gain(0.3, duck);

  const wobble = ctx.createOscillator(); wobble.frequency.value = 5.4;
  const wobbleDepth = ctx.createGain(); wobbleDepth.gain.value = 14; wobble.connect(wobbleDepth); wobble.start();

  /** Level from silence to v, held, then faded by the end. */
  const shape = (t: number, attack: number, len: number, v: number, dest: AudioNode, hold = false) => {
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + attack);
    if (hold) { g.gain.setValueAtTime(v, t + Math.max(attack, len - 0.05)); g.gain.linearRampToValueAtTime(0.0001, t + len); } else g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    g.connect(dest); return g;
  };
  const osc = (type: OscillatorType, f: number, t: number, len: number, dest: AudioNode, vibrato = false) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (vibrato) wobbleDepth.connect(o.detune);
    o.connect(dest); o.start(t); o.stop(t + len + 0.02);
    o.onended = () => { if (vibrato) wobbleDepth.disconnect(o.detune); o.disconnect(); };
    return o;
  };
  const hiss = (t: number, len: number, v: number, type: BiquadFilterType, f: number, q: number, dest: AudioNode, attack = 0.001) => {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const g = shape(t, attack, len, v, dest), x = filter(type, f, q, g); s.connect(x);
    s.start(t, (t * 7.3) % 0.9); s.stop(t + len + 0.02); s.onended = () => { s.disconnect(); x.disconnect(); g.disconnect(); };
    return x;
  };

  const play = (n: Note, loopStart: number) => {
    const t = loopStart + timeOf(n.at, song), len = secondsFor(n.len), v = n.level * (song.mix[n.voice] ?? 1);
    switch (n.voice) {
      case 'kick': {
        const o = osc('sine', 150, t, 0.3, shape(t, 0.002, 0.3, v, drums)); o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
        hiss(t, 0.015, v * 0.35, 'highpass', 2500, 0.5, drums);
        duck.gain.setValueAtTime(0.45, t); duck.gain.linearRampToValueAtTime(1, t + 0.14);
        pump.gain.setValueAtTime(0.35, t); pump.gain.linearRampToValueAtTime(1, t + 0.2); break;
      }
      case 'snare': { const o = osc('triangle', 235, t, 0.13, shape(t, 0.001, 0.13, v * 0.5, drums)); o.frequency.exponentialRampToValueAtTime(170, t + 0.05); hiss(t, 0.19, v * 0.5, 'highpass', 1400, 0.5, drums); break; }
      case 'gated': { const o = osc('triangle', 210, t, 0.2, shape(t, 0.001, 0.2, v * 0.6, drums)); o.frequency.exponentialRampToValueAtTime(150, t + 0.06); const g = shape(t, 0.002, 0.24, v * 0.4, drums, true); const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; const x = filter('bandpass', 1900, 0.4, g); s.connect(x); s.start(t, 0.2); s.stop(t + 0.26); s.onended = () => { s.disconnect(); x.disconnect(); g.disconnect(); }; break; }
      case 'openhat': hiss(t, 0.22, v * 0.2, 'highpass', 7500, 0.5, right); break;
      case 'tom': { const f = 170 - ((n.at % 16) - 8) * 9, o = osc('sine', f * 1.5, t, 0.3, shape(t, 0.002, 0.3, v * 0.7, n.at % 4 < 2 ? left : right)); o.frequency.exponentialRampToValueAtTime(f, t + 0.08); break; }
      case 'sub808': {
        const o = osc('sine', hz(n.from ?? n.midi), t, len, shape(t, 0.004, len, v * 0.95, duck, true)); if (n.from !== undefined) o.frequency.exponentialRampToValueAtTime(hz(n.midi), t + Math.min(len * 0.7, 0.3)); break;
      }
      case 'funk': {
        const x = filter('lowpass', 320, 5, shape(t, 0.005, len * 1.05, v * 0.42, duck)); x.frequency.setValueAtTime(1500, t); x.frequency.exponentialRampToValueAtTime(280, t + 0.16);
        for (const [type, d] of [['sawtooth', 0], ['square', -12]] as const) { const o = osc(type, hz((n.from ?? n.midi) + d), t, len * 1.05, x); if (n.from !== undefined) o.frequency.exponentialRampToValueAtTime(hz(n.midi + d), t + len * 0.7); } break;
      }
      case 'pulse': {
        const x = filter('lowpass', 400, 4, shape(t, 0.004, len * 1.1, v, pulseOut)); x.frequency.setValueAtTime(500 + 2200 * (n.bright ?? 0.7), t); x.frequency.exponentialRampToValueAtTime(220, t + len);
        osc('sawtooth', hz(n.midi), t, len * 1.1, x); osc('sawtooth', hz(n.midi + 0.08), t, len * 1.1, x); break;
      }
      case 'pad': for (const m of n.chord ?? []) for (const d of [-0.09, 0.09]) osc('sawtooth', hz(m + d), t, len * 1.08, shape(t, len * 0.18, len * 1.08, v * 0.4, padOut, true)); break;
      case 'brass': for (const m of n.chord ?? []) for (const d of [-0.07, 0.07]) osc('sawtooth', hz(m + d), t, len * 1.1, shape(t, 0.02, len * 1.1, v * 0.45, brassOut)); break;
      case 'stab': for (const m of n.chord ?? []) osc('sawtooth', hz(m + 12), t, 0.13, shape(t, 0.003, 0.13, v * 0.4, stabOut)); break;
      case 'arp': { const x = filter('lowpass', 900, 2, shape(t, 0.003, len * 1.4, v, arpOut)); x.frequency.setValueAtTime(3400, t); x.frequency.exponentialRampToValueAtTime(700, t + len * 1.2); osc('square', hz(n.midi), t, len * 1.4, x); break; }
      case 'bell': osc('sine', hz(n.midi), t, 0.9, shape(t, 0.002, 0.9, v * 0.55, bellOut)); osc('sine', hz(n.midi) * 2.76, t, 0.3, shape(t, 0.001, 0.3, v * 0.2, bellOut)); osc('triangle', hz(n.midi + 12), t, 0.4, shape(t, 0.002, 0.4, v * 0.15, bellOut)); break;
      case 'wood': osc('sine', hz(n.midi), t, 0.28, shape(t, 0.002, 0.28, v * 0.7, woodOut)); osc('sine', hz(n.midi) * 4, t, 0.06, shape(t, 0.001, 0.06, v * 0.3, woodOut)); break;
      case 'saw': for (const d of [-0.1, 0, 0.1]) { const o = osc('sawtooth', hz((n.from ?? n.midi) + d), t, len, shape(t, 0.015, len, v * 0.42, leadOut, true), true); o.frequency.exponentialRampToValueAtTime(hz(n.midi + d), t + 0.05); } break;
      case 'flute': { const o = osc('triangle', hz((n.from ?? n.midi - 0.4)), t, len, shape(t, 0.035, len, v * 0.8, fluteOut, true), true); o.frequency.exponentialRampToValueAtTime(hz(n.midi), t + 0.05); hiss(t, Math.min(len, 0.18), v * 0.12, 'bandpass', hz(n.midi) * 2, 4, fluteOut, 0.02); break; }
      case 'clap': for (const d of [0, 0.011, 0.023]) hiss(t + d, d ? 0.15 : 0.03, v * 0.6, 'bandpass', 1500, 0.9, drums); break;
      case 'rim': osc('triangle', 830, t, 0.05, shape(t, 0.001, 0.05, v * 0.4, right)); hiss(t, 0.03, v * 0.25, 'bandpass', 2600, 3, right); break;
      case 'shaker': hiss(t, 0.06, v * 0.17, 'highpass', 6500, 0.5, left, 0.012); break;
      case 'hat': hiss(t, 0.07, v * 0.2, 'highpass', 8500, 0.5, right); break;
      case 'conga': { const o = osc('sine', hz(n.midi) * 1.25, t, 0.16, shape(t, 0.002, 0.16, v * 0.4, left)); o.frequency.exponentialRampToValueAtTime(hz(n.midi), t + 0.04); break; }
      case 'talk': { const o = osc('triangle', hz(n.from ?? n.midi), t, 0.26, shape(t, 0.004, 0.26, v * 0.55, left)); o.frequency.exponentialRampToValueAtTime(hz(n.midi), t + 0.15); break; }
      case 'crash': hiss(t, 1.6, v * 0.22, 'highpass', 5200, 0.4, drums); break;
      case 'rise': { const f = hiss(t, len, v * 0.16, 'bandpass', 500, 1.4, drums, len * 0.95); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(7000, t + len); break; }
      case 'bass': {
        const g = shape(t, 0.006, len * 1.15, v * 0.8, duck);
        const o = osc('sine', hz(n.from ?? n.midi), t, len * 1.15, g); if (n.from !== undefined) o.frequency.exponentialRampToValueAtTime(hz(n.midi), t + len * 0.8); break;
      }
      case 'keys': for (const m of n.chord ?? []) {
        osc('triangle', hz(m), t, len * 1.3, shape(t, 0.008, len * 1.3, v * 0.55, keysOut)); osc('sine', hz(m + 12), t, len * 0.7, shape(t, 0.004, len * 0.7, v * 0.3, keysOut));
      } break;
      case 'guitar': osc('triangle', hz(n.midi), t, 0.32, shape(t, 0.003, 0.32, v * 0.7, guitarOut)); osc('sawtooth', hz(n.midi), t, 0.09, shape(t, 0.002, 0.09, v * 0.25, guitarOut)); break;
      case 'whistle': for (const [type, level, octave] of [['sawtooth', 0.42, 0], ['sine', 0.6, 12]] as const) {
        const o = osc(type, hz((n.from ?? n.midi - 0.6) + octave), t, len, shape(t, 0.02, len, v * level, whistleOut, true), true);
        o.frequency.exponentialRampToValueAtTime(hz(n.midi + octave), t + 0.06);
      } break;
    }
  };
  return { play, out, close: () => { try { wobble.stop(); } catch { /* already stopped */ } out.disconnect(); } };
}
