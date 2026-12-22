/**
 * The car radio's own songs, written here note by note. Each has a street or coast mood, but every melody, bass line and
 * rhythm is original: nothing is sampled or taken from another song. synth.ts makes the sound, render.mjs the files.
 */
import { THEME, THEME_BPM, BARS, type Note, type Voice } from './score.ts';

export interface Song {
  id: string; bpm: number; bars: number; /** how late every second sixteenth comes, in sixteenths */ swing: number;
  /** notes of the key (0 = C), and notes one chord of the four may add */ key: number[]; borrowed?: { bar: number; note: number };
  mix: Partial<Record<Voice, number>>; notes: readonly Note[];
}
type Line = [step: number, note: number, length: number][];
type Section = { name: string; bars: number };

const song = (o: Omit<Song, 'notes' | 'bars'>, sections: Section[], write: (s: Section & { b: number; last: boolean; seen: number }, bar: number, add: (v: Voice, step: number, len: number, midi: number, level: number, more?: Partial<Note>) => void) => void): Song => {
  const notes: Note[] = [], count: Record<string, number> = {}; let bar = 0;
  for (const s of sections) {
    const seen = count[s.name] ?? 0; count[s.name] = seen + 1;
    for (let b = 0; b < s.bars; b++, bar++) { const at = bar * 16; write({ ...s, b, last: b === s.bars - 1, seen }, bar, (voice, step, len, midi, level, more) => notes.push({ voice, at: at + step, len, midi, level, ...more })); }
  }
  return { ...o, bars: bar, notes: notes.sort((a, b) => a.at - b.at) };
};
type Add = (v: Voice, step: number, len: number, midi: number, level: number, more?: Partial<Note>) => void;
/** A tune: each note slides from the one before when they touch. */
const sing = (add: Add, voice: Voice, line: Line, level: number) => line.forEach(([k, m, l], i) => { const p = line[i - 1]; add(voice, k, l, m, level, p && p[0] + p[2] === k ? { from: p[1] } : {}); });
const hits = (add: Add, voice: Voice, steps: number[], level: number, len = 1) => steps.forEach((k) => add(voice, k, len, 0, level));

// 1. Sunset Cruise: slow low-rider funk in G minor, a rubbery bass and a high gliding synth.
const C1 = [{ r: 31, k: [58, 62, 65, 69] }, { r: 36, k: [58, 62, 63, 67] }, { r: 27, k: [58, 62, 67, 70] }, { r: 26, k: [57, 60, 62, 66] }];
const L1: Line[] = [
  [[0, 86, 6], [6, 84, 2], [8, 82, 8]], [[0, 84, 4], [4, 82, 2], [6, 79, 9]], [[0, 82, 6], [6, 79, 2], [8, 75, 4], [12, 77, 4]], [[0, 78, 8], [8, 81, 4], [12, 84, 4]],
  [[0, 86, 6], [6, 87, 2], [8, 86, 4], [12, 84, 4]], [[0, 84, 4], [4, 87, 4], [8, 86, 7]], [[0, 82, 3], [3, 84, 3], [6, 82, 2], [8, 79, 7]], [[0, 78, 6], [6, 74, 2], [8, 78, 4], [12, 81, 3]]];
const sunset = song({ id: 'seed_sunset_cruise', bpm: 92, swing: 0.2, key: [7, 9, 10, 0, 2, 3, 5], borrowed: { bar: 3, note: 6 }, mix: { funk: 1, whistle: 0.9, keys: 1.1 } },
  [{ name: 'intro', bars: 4 }, { name: 'hook', bars: 8 }, { name: 'ride', bars: 8 }, { name: 'hook', bars: 8 }], (s, bar, add) => {
    const c = C1[bar % 4], up = C1[(bar + 1) % 4].r, full = s.name !== 'intro';
    if (s.b === 0) add('crash', 0, 12, 0, 0.4);
    hits(add, 'hat', [0, 2, 4, 6, 8, 10, 12, 14], 0.6); hits(add, 'shaker', [1, 3, 5, 7, 9, 11, 13, 15], 0.35);
    hits(add, 'snare', [4, 12], full ? 0.9 : 0.45);
    if (full) { hits(add, 'kick', bar % 2 ? [0, 6, 10] : [0, 3, 8, 10], 0.95, 2); hits(add, 'clap', [4, 12], 0.6); hits(add, 'openhat', [14], 0.5, 2); }
    if (full || s.b > 1) { for (const [k, l, o] of [[0, 3, 0], [3, 2, 0], [6, 1, 12], [8, 2, 0], [10, 2, 7], [12, 2, 12]]) add('funk', k, l, c.r + 12 + o, k ? 0.8 : 1); add('funk', 14, 2, up + 12, 0.8, { from: c.r + 24 }); }
    add('keys', 0, 5, 0, 0.8, { chord: c.k }); add('keys', 7, 3, 0, 0.5, { chord: c.k }); add('keys', 11, 2, 0, 0.45, { chord: c.k });
    if (s.name === 'ride') [2, 3, 6, 10, 11, 14].forEach((k, i) => { for (const m of c.k.slice(1)) add('guitar', k, 1, m + 12, i % 2 ? 0.3 : 0.45); });
    if (s.name === 'hook' || (s.name === 'ride' && s.b > 5)) sing(add, 'whistle', L1[s.b % 8], s.name === 'hook' ? 1 : 0.6);
    if (s.last) hits(add, 'tom', [12, 13, 14, 15], 0.6);
  });

// 2. Midnight Run: half-time trap in C sharp minor, long sliding 808s and a cold bell.
const C2 = [{ r: 25, k: [56, 61, 64] }, { r: 25, k: [57, 61, 66] }, { r: 33, k: [57, 61, 64] }, { r: 32, k: [56, 60, 63] }];
const L2: Line[] = [[[0, 80, 3], [3, 76, 3], [6, 73, 2], [10, 75, 2], [12, 76, 4]], [[0, 78, 3], [3, 76, 3], [6, 73, 4], [12, 69, 2], [14, 71, 2]], [[0, 73, 3], [3, 76, 3], [6, 81, 4], [10, 80, 2], [12, 76, 4]], [[0, 75, 3], [3, 80, 3], [6, 78, 2], [8, 75, 4], [12, 72, 4]]];
const midnight = song({ id: 'seed_midnight_run', bpm: 140, swing: 0, key: [1, 3, 4, 6, 8, 9, 11], borrowed: { bar: 3, note: 0 }, mix: { sub808: 0.3, bell: 2.2, pad: 1.3, brass: 2.4, hat: 2, clap: 1.4, rim: 2 } },
  [{ name: 'intro', bars: 8 }, { name: 'drop', bars: 16 }, { name: 'break', bars: 8 }, { name: 'drop', bars: 16 }], (s, bar, add) => {
    const c = C2[bar % 4], drop = s.name === 'drop', late = drop && s.b > 7;
    add('pad', 0, 16, 0, drop ? 0.6 : 0.9, { chord: c.k });
    sing(add, 'bell', L2[bar % 4], late ? 0.75 : 1);
    if (drop) {
      if (s.b === 0) add('crash', 0, 14, 0, 0.6);
      hits(add, 'kick', bar % 2 ? [0, 5, 11] : [0, 7, 10], 1, 2); hits(add, 'snare', [8], 1); hits(add, 'clap', [8], 0.9);
      for (let k = 0; k < 16; k += 2) add('hat', k, 1, 0, k % 4 ? 0.5 : 0.75);
      for (const k of bar % 4 === 1 ? [13, 13.5, 14.5, 15, 15.5] : bar % 4 === 3 ? [4.67, 5.33, 12.5, 13, 13.5, 14.5, 15, 15.5] : [7]) add('hat', k, 1, 0, 0.45);
      add('sub808', 0, 6, c.r + 12, 1); add('sub808', bar % 2 ? 11 : 10, bar % 2 ? 5 : 4, c.r + 12, 0.9, bar % 4 === 3 ? { from: c.r + 24 } : {});
      if (late) for (const k of [0, 3, 6]) add('brass', k, k === 6 ? 3 : 2, 0, k ? 0.7 : 1, { chord: [c.k[0] - 12, c.k[0], c.k[1]] });
    } else {
      hits(add, 'rim', [8], 0.8); hits(add, 'hat', [0, 4, 8, 12], 0.35);
      if (s.name === 'break' || s.b > 3) add('sub808', 0, 14, c.r + 12, 0.7);
      if (s.last) { add('rise', 0, 16, 0, 1); for (let k = 8; k < 16; k += k < 12 ? 1 : 0.5) add('snare', k, 1, 0, 0.15 + (k - 8) * 0.07); }
    }
  });

// 3. Big Score: a tense chase in E minor, pulsing synth bass that never rests.
const C3 = [{ r: 28, k: [59, 64, 67] }, { r: 28, k: [59, 62, 67] }, { r: 24, k: [60, 64, 67] }, { r: 26, k: [57, 62, 66] }];
const L3: Line[] = [[[0, 76, 2], [3, 79, 2], [6, 83, 4], [12, 81, 2], [14, 79, 2]], [[0, 78, 6], [8, 74, 3], [11, 76, 5]], [[0, 76, 2], [3, 79, 2], [6, 84, 4], [12, 83, 2], [14, 79, 2]], [[0, 81, 6], [8, 78, 3], [11, 74, 4]]];
const score = song({ id: 'seed_big_score', bpm: 126, swing: 0, key: [4, 6, 7, 9, 11, 0, 2], mix: { pulse: 0.75, saw: 2.1, brass: 2.6, pad: 0.9, bell: 2.6, hat: 1.6, rim: 1.6 } },
  [{ name: 'intro', bars: 8 }, { name: 'chase', bars: 8 }, { name: 'lift', bars: 8 }, { name: 'break', bars: 8 }, { name: 'lift', bars: 8 }], (s, bar, add) => {
    const c = C3[bar % 4], lift = s.name === 'lift', go = lift || s.name === 'chase';
    for (let k = 0; k < 16; k++) if (s.name !== 'break' || k % 2 === 0) add('pulse', k, 1, c.r + 12 + (k % 8 === 3 || k % 8 === 6 ? 12 : 0), k % 4 ? 0.65 : 1, { bright: go ? 1 : 0.25 + 0.5 * (s.b / s.bars) });
    if (go) {
      if (s.b === 0) add('crash', 0, 14, 0, 0.6);
      hits(add, 'kick', [0, 4, 8, 12], 1, 2); hits(add, 'clap', [4, 12], 0.8); hits(add, 'snare', [4, 12], 0.5);
      hits(add, 'openhat', [2, 6, 10, 14], 0.5); for (let k = 0; k < 16; k++) add('shaker', k, 1, 0, k % 2 ? 0.35 : 0.55);
      for (const k of [0, 3, 6, 11]) if (bar % 2 === 0 || k < 6) add('brass', k, 2, 0, k ? 0.6 : 0.9, { chord: c.k });
    } else {
      add('pad', 0, 16, 0, 1, { chord: c.k }); hits(add, 'rim', [0, 3, 6, 10, 12], 0.5); hits(add, 'hat', [2, 6, 10, 14], 0.4);
      if (s.b > 3) hits(add, 'kick', [0, 8], 0.8, 2);
      if (s.name === 'break') sing(add, 'bell', L3[bar % 4].map(([k, m, l]) => [k, m, l] as [number, number, number]), 0.8);
      if (s.last) { add('rise', 0, 16, 0, 1); for (let k = 0; k < 16; k++) add('snare', k, 1, 0, 0.12 + k * 0.04); }
    }
    if (lift) { sing(add, 'saw', L3[bar % 4], 1); add('pad', 0, 16, 0, 0.5, { chord: c.k }); }
    if (go && s.last) hits(add, 'tom', [8, 10, 12, 13, 14, 15], 0.7);
  });

// 4. Neon Coast: 80s night-drive synths in A minor, big drums and a wide lead.
const C4 = [{ r: 33, k: [57, 60, 64, 67] }, { r: 29, k: [57, 60, 64, 65] }, { r: 26, k: [57, 60, 62, 65] }, { r: 28, k: [55, 59, 62, 64] }];
const L4: Line[] = [
  [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 74, 4]], [[0, 76, 4], [4, 81, 8], [12, 79, 4]], [[0, 77, 6], [6, 76, 2], [8, 74, 6], [14, 72, 2]], [[0, 71, 10], [12, 74, 4]],
  [[0, 76, 6], [6, 79, 2], [8, 81, 4], [12, 84, 4]], [[0, 83, 2], [2, 81, 2], [4, 77, 8], [12, 81, 4]], [[0, 81, 4], [4, 79, 2], [6, 77, 6], [12, 74, 4]], [[0, 76, 12]]];
const neon = song({ id: 'seed_neon_coast', bpm: 104, swing: 0, key: [9, 11, 0, 2, 4, 5, 7], mix: { pulse: 0.7, saw: 2, pad: 1.1, arp: 1.6 } },
  [{ name: 'intro', bars: 4 }, { name: 'ride', bars: 8 }, { name: 'hook', bars: 8 }, { name: 'break', bars: 4 }, { name: 'hook', bars: 8 }], (s, bar, add) => {
    const c = C4[bar % 4], full = s.name === 'ride' || s.name === 'hook';
    add('pad', 0, 16, 0, full ? 0.75 : 1, { chord: c.k });
    const order = [0, 1, 2, 3, 2, 1, 0, 2, 3, 2, 1, 3, 0, 1, 2, 3];
    for (let k = 0; k < 16; k++) add('arp', k, 1, c.k[order[k]] + 12 + (k % 8 === 7 ? 12 : 0), k % 4 ? 0.6 : 0.9);
    if (full) {
      if (s.b === 0) add('crash', 0, 14, 0, 0.6);
      hits(add, 'kick', bar % 2 ? [0, 8, 10] : [0, 6, 8], 1, 2); hits(add, 'gated', [4, 12], 1, 3);
      for (let k = 0; k < 16; k += 2) add('hat', k, 1, 0, k % 4 ? 0.7 : 0.45);
    }
    if (full || s.name === 'break') for (let k = 0; k < 16; k += 2) add('pulse', k, 2, c.r + 12 + (k % 4 === 2 ? 12 : 0), k % 4 ? 0.7 : 1, { bright: full ? 0.7 : 0.35 });
    if (s.name === 'hook') sing(add, 'saw', L4[s.b], 1);
    if (s.last) hits(add, 'tom', [8, 10, 11, 12, 14, 15], 0.8);
  });

// 5. Palm Heat: a beach party in D minor, a Caribbean drum pattern, a wooden riff and a flute.
const C5 = [{ r: 26, k: [57, 62, 65] }, { r: 34, k: [58, 62, 65] }, { r: 31, k: [58, 62, 67] }, { r: 33, k: [57, 61, 64] }];
const R5: Line[] = [[[0, 74, 2], [3, 77, 2], [6, 81, 2], [8, 79, 1], [10, 77, 2], [12, 74, 2], [14, 77, 2]], [[0, 74, 2], [3, 77, 2], [6, 82, 2], [8, 81, 1], [10, 77, 2], [13, 74, 2]], [[0, 74, 2], [3, 79, 2], [6, 82, 2], [8, 81, 1], [10, 79, 2], [12, 74, 2], [14, 79, 2]], [[0, 73, 2], [3, 76, 2], [6, 81, 2], [8, 79, 1], [10, 76, 2], [13, 73, 2]]];
const L5: Line[] = [
  [[2, 81, 2], [4, 82, 2], [6, 81, 4], [12, 77, 2], [14, 79, 2]], [[0, 77, 6], [8, 74, 3], [11, 77, 4]], [[2, 79, 2], [4, 81, 2], [6, 82, 4], [12, 79, 2], [14, 77, 2]], [[0, 76, 6], [8, 73, 3], [11, 76, 4]],
  [[2, 81, 2], [4, 82, 2], [6, 86, 4], [12, 84, 2], [14, 82, 2]], [[0, 81, 6], [8, 77, 3], [11, 82, 4]], [[2, 82, 2], [4, 81, 2], [6, 79, 4], [12, 77, 2], [14, 79, 2]], [[0, 81, 4], [4, 79, 2], [6, 76, 2], [8, 73, 6]]];
const palm = song({ id: 'seed_palm_heat', bpm: 98, swing: 0.06, key: [2, 4, 5, 7, 9, 10, 0], borrowed: { bar: 3, note: 1 }, mix: { sub808: 0.18, wood: 2, flute: 1, stab: 4, conga: 1.2, rim: 1.6 } },
  [{ name: 'intro', bars: 4 }, { name: 'party', bars: 8 }, { name: 'hook', bars: 8 }, { name: 'break', bars: 4 }, { name: 'hook', bars: 8 }], (s, bar, add) => {
    const c = C5[bar % 4], full = s.name === 'party' || s.name === 'hook', low = c.r < 30 ? c.r + 12 : c.r;
    sing(add, 'wood', R5[bar % 4], s.name === 'hook' ? 0.6 : 1);
    for (let k = 0; k < 16; k++) add('shaker', k, 1, 0, k % 4 === 2 ? 0.8 : 0.45);
    for (const [k, m] of [[5, 62], [7, 57], [13, 60], [15, 64]]) add('conga', k, 1, m, 0.7);
    if (full) {
      if (s.b === 0) add('crash', 0, 12, 0, 0.5);
      hits(add, 'kick', [0, 4, 8, 12], 0.95, 2); hits(add, 'snare', [3, 6, 11, 14], 0.75); hits(add, 'clap', [11], 0.4);
      for (const [k, l] of [[0, 3], [3, 3], [6, 2], [8, 3], [11, 3], [14, 2]]) add('sub808', k, l, low + (k === 6 || k === 14 ? 7 : 0), k % 8 ? 0.75 : 1);
      for (const k of [2, 6, 10, 14]) add('stab', k, 1, 0, 0.7, { chord: c.k });
    } else { add('pad', 0, 16, 0, 0.8, { chord: c.k }); hits(add, 'rim', [3, 6, 11, 14], 0.7); if (s.name === 'break') add('sub808', 0, 8, low, 0.8); if (s.last) { add('rise', 0, 16, 0, 0.9); hits(add, 'snare', [8, 10, 12, 13, 14, 15], 0.5); } }
    if (s.name === 'hook') sing(add, 'flute', L5[s.b], 1);
    if (full && s.last) hits(add, 'tom', [12, 13, 14, 15], 0.6);
  });

export const SONGS: Song[] = [
  { id: 'seed_naija_life_theme', bpm: THEME_BPM, bars: BARS, swing: 0.16, key: [5, 7, 8, 10, 0, 1, 3], borrowed: { bar: 3, note: 4 }, mix: {}, notes: THEME },
  sunset, midnight, score, neon, palm,
];
export const secondsOf = (s: Song) => (s.bars * 4 * 60) / s.bpm;
