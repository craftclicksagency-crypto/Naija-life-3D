import { audio, soundSettings, type SoundSettings } from './audio';
import { theme } from './theme';
import { gameSong } from './songs';

export type SynthGenre = 'afrobeats' | 'amapiano' | 'street-pop' | 'fuji-fusion' | 'alte';

export interface PlayableBeatInput {
  id: string;
  title: string;
  artist: string;
  genre: SynthGenre;
  bpm: number;
  audioUrl?: string;
}

const GENRE_SCALES: Record<SynthGenre, number[]> = {
  afrobeats: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // C major pentatonic
  amapiano: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // A minor pentatonic
  'street-pop': [246.94, 293.66, 329.63, 369.99, 440.0, 493.88], // B minor bounce
  'fuji-fusion': [293.66, 329.63, 392.0, 440.0, 493.88, 587.33], // D mixolydian/pentatonic
  alte: [233.08, 277.18, 311.13, 349.23, 415.3, 466.16], // Bb minor 7th vibe
};

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

class NaijaBeatsAudioEngine {
  private timer: number | null = null;
  private htmlAudio: HTMLAudioElement | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeNodes = new Set<AudioScheduledSourceNode>();
  private playingId: string | null = null;
  private step = 0;
  private unsubSettings: (() => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.unsubSettings = soundSettings.subscribe(() => this.syncVolume());
    }
  }

  private syncVolume() {
    if (!this.htmlAudio) return;
    const s: SoundSettings = soundSettings.get();
    this.htmlAudio.muted = s.muted;
    this.htmlAudio.volume = Math.max(0, Math.min(1, s.volume));
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private trackNode(node: AudioScheduledSourceNode) {
    this.activeNodes.add(node);
    node.onended = () => {
      this.activeNodes.delete(node);
    };
  }

  private triggerKick(ctx: AudioContext, out: AudioNode, time: number, deep: boolean) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(deep ? 128 : 145, time);
    osc.frequency.exponentialRampToValueAtTime(deep ? 38 : 48, time + (deep ? 0.22 : 0.14));
    gain.gain.setValueAtTime(deep ? 0.34 : 0.28, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + (deep ? 0.24 : 0.16));
    osc.connect(gain).connect(out);
    this.trackNode(osc);
    osc.start(time);
    osc.stop(time + (deep ? 0.25 : 0.17));
  }

  private triggerPerc(ctx: AudioContext, out: AudioNode, time: number, freq: number, dur = 0.06, level = 0.11) {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(2.5, time);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    src.connect(filter).connect(gain).connect(out);
    this.trackNode(src);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private triggerWoodblock(ctx: AudioContext, out: AudioNode, time: number, pitch = 780) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, time);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, time + 0.05);
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.065);
    osc.connect(gain).connect(out);
    this.trackNode(osc);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  private triggerTalkingDrum(ctx: AudioContext, out: AudioNode, time: number, up: boolean) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const startF = up ? 140 : 250;
    const endF = up ? 270 : 125;
    osc.frequency.setValueAtTime(startF, time);
    osc.frequency.exponentialRampToValueAtTime(endF, time + 0.14);
    gain.gain.setValueAtTime(0.22, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain).connect(out);
    this.trackNode(osc);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private triggerTone(
    ctx: AudioContext,
    out: AudioNode,
    time: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    level: number,
  ) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(type === 'sawtooth' ? 1400 : 2400, time);
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(filter).connect(gain).connect(out);
    this.trackNode(osc);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  play(track: PlayableBeatInput) {
    this.stop();
    this.playingId = track.id;
    if (gameSong(track.id)) { theme.play('radio', track.id); return; }

    if (track.audioUrl && typeof Audio !== 'undefined') {
      try {
        const el = new Audio(track.audioUrl);
        el.loop = true;
        this.htmlAudio = el;
        this.syncVolume();
        void el.play().catch(() => undefined);
        return;
      } catch {
        /* Fallback to procedural synth if HTMLAudio fails */
      }
    }

    if (typeof window === 'undefined') return;
    const bpm = Math.max(70, Math.min(160, track.bpm || 104));
    const stepMs = (60 / bpm / 4) * 1000; // 16th-note grid
    const seed = hashSeed(`${track.title}|${track.artist}|${track.genre}|${bpm}`);
    const scale = GENRE_SCALES[track.genre] ?? GENRE_SCALES.afrobeats;
    const melodyPattern = Array.from({ length: 16 }, (_, i) => {
      const n = (seed >> ((i * 3) % 24)) ^ (i * 7);
      return scale[Math.abs(n) % scale.length];
    });
    const bassPattern = Array.from({ length: 16 }, (_, i) => {
      const n = (seed >> ((i * 5) % 20)) + i;
      return scale[Math.abs(n) % 3] * 0.5;
    });

    this.step = 0;
    const tick = () => {
      const a = audio();
      const s = this.step % 16;
      this.step = (this.step + 1) % 64;
      if (!a) return;
      const { ctx, out } = a;
      const t = ctx.currentTime + 0.015;

      if (track.genre === 'afrobeats') {
        if (s % 4 === 0) this.triggerKick(ctx, out, t, false);
        if (s === 3 || s === 6 || s === 10 || s === 14) this.triggerWoodblock(ctx, out, t, s === 10 ? 860 : 740);
        if (s % 2 === 1) this.triggerPerc(ctx, out, t, 5200, 0.04, 0.05);
        if (s === 0 || s === 6 || s === 12) {
          this.triggerTone(ctx, out, t, melodyPattern[s], 0.22, 'triangle', 0.09);
        }
        if (s === 0 || s === 3 || s === 8 || s === 11) {
          this.triggerTone(ctx, out, t, bassPattern[s], 0.24, 'sine', 0.14);
        }
      } else if (track.genre === 'amapiano') {
        if (s % 4 === 0) this.triggerKick(ctx, out, t, true);
        this.triggerPerc(ctx, out, t, 6800, 0.04, s % 2 === 0 ? 0.07 : 0.04); // continuous shaker
        // Log-drum syncopated bass
        if (s === 3 || s === 7 || s === 10 || s === 14 || s === 15) {
          this.triggerKick(ctx, out, t, true);
          this.triggerTone(ctx, out, t, bassPattern[s], 0.2, 'sine', 0.18);
        }
        if (s === 0 || s === 8) {
          this.triggerTone(ctx, out, t, melodyPattern[s], 0.55, 'sine', 0.07);
          this.triggerTone(ctx, out, t, melodyPattern[(s + 2) % 16], 0.55, 'triangle', 0.05);
        }
      } else if (track.genre === 'street-pop') {
        if (s % 4 === 0 || s === 14) this.triggerKick(ctx, out, t, false);
        if (s === 4 || s === 12) this.triggerPerc(ctx, out, t, 2200, 0.09, 0.14);
        if (s % 2 === 0) this.triggerPerc(ctx, out, t, 6400, 0.035, 0.06);
        if (s % 3 === 0) this.triggerTone(ctx, out, t, melodyPattern[s], 0.16, 'sawtooth', 0.06);
        if (s === 0 || s === 6 || s === 10) this.triggerTone(ctx, out, t, bassPattern[s], 0.18, 'triangle', 0.15);
      } else if (track.genre === 'fuji-fusion') {
        if (s % 4 === 0) this.triggerKick(ctx, out, t, false);
        if (s === 2 || s === 6 || s === 9 || s === 13) this.triggerTalkingDrum(ctx, out, t, s % 2 === 0);
        if (s % 2 === 1) this.triggerWoodblock(ctx, out, t, 920);
        if (s === 0 || s === 4 || s === 10) this.triggerTone(ctx, out, t, melodyPattern[s], 0.2, 'triangle', 0.08);
      } else {
        // alte
        if (s === 0 || s === 6 || s === 10) this.triggerKick(ctx, out, t, true);
        if (s === 4 || s === 12) this.triggerPerc(ctx, out, t, 3100, 0.07, 0.08);
        if (s === 0 || s === 8) {
          this.triggerTone(ctx, out, t, melodyPattern[s], 0.6, 'sine', 0.08);
          this.triggerTone(ctx, out, t, bassPattern[s], 0.45, 'sine', 0.12);
        }
      }
    };

    tick();
    this.timer = window.setInterval(tick, stepMs);
  }

  stop() {
    this.playingId = null;
    theme.stop('radio');
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause();
        this.htmlAudio.src = '';
      } catch {
        /* ignore */
      }
      this.htmlAudio = null;
    }
    this.activeNodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        /* ignore */
      }
    });
    this.activeNodes.clear();
  }

  getPlayingId() {
    return this.playingId;
  }

  dispose() {
    this.stop();
    this.unsubSettings?.();
    this.unsubSettings = null;
  }
}

export const naijaBeatsAudio = new NaijaBeatsAudioEngine();

