/**
 * "Naija Life": the game's own theme. An original beat, written here note by note: a street groove in F minor with
 * sub bass, an Afrobeats rim and shaker pattern, highlife guitar, talking drum and a whistling synth lead.
 * Nothing is sampled or taken from another song. This file is only the score; synth.ts makes the sound and render.mjs writes the file the game plays.
 */
export const THEME_BPM = 98;
export const STEPS = 16; // sixteenth notes in a bar
export const BARS = 32;

export type Voice = 'kick' | 'clap' | 'rim' | 'shaker' | 'hat' | 'conga' | 'talk' | 'bass' | 'keys' | 'guitar' | 'whistle' | 'crash' | 'rise'
  | 'snare' | 'gated' | 'openhat' | 'tom' | 'sub808' | 'funk' | 'pulse' | 'pad' | 'brass' | 'stab' | 'arp' | 'bell' | 'wood' | 'saw' | 'flute';
/** at and len in sixteenths from the start of the loop; from: the note a tune or bass slides from; chord: the notes of a chord voice; bright: 0 to 1, how open a pulse bass is. */
export interface Note { voice: Voice; at: number; len: number; midi: number; level: number; from?: number; chord?: number[]; bright?: number }

const CHORDS = [
  { root: 29, keys: [56, 60, 63, 67], arp: [68, 72, 75, 79] }, // F minor 9
  { root: 25, keys: [53, 56, 60, 63], arp: [68, 72, 73, 77] }, // D flat major 9
  { root: 34, keys: [53, 56, 61, 65], arp: [68, 70, 73, 77] }, // B flat minor 7
  { root: 24, keys: [52, 58, 60, 67], arp: [67, 70, 72, 76] }, // C 7
];
/** The hook, eight bars: [step, note, length]. */
const HOOK: [number, number, number][][] = [
  [[3, 72, 3], [6, 75, 2], [8, 77, 5], [14, 79, 2]],
  [[0, 80, 4], [4, 79, 2], [6, 77, 4], [11, 75, 2], [13, 77, 3]],
  [[3, 82, 3], [6, 80, 2], [8, 77, 4], [12, 80, 2], [14, 82, 2]],
  [[0, 84, 6], [7, 82, 1], [8, 79, 3], [11, 76, 5]],
  [[3, 72, 3], [6, 75, 2], [8, 77, 5], [14, 79, 2]],
  [[0, 80, 4], [4, 82, 2], [6, 84, 5], [12, 80, 2], [14, 82, 2]],
  [[0, 85, 4], [4, 84, 2], [6, 82, 3], [9, 80, 2], [11, 77, 5]],
  [[0, 79, 3], [3, 80, 2], [5, 79, 2], [7, 76, 3], [10, 72, 6]],
];
export const SECTIONS = [
  { name: 'intro', bar: 0, bars: 4 }, { name: 'hook', bar: 4, bars: 8 }, { name: 'ride', bar: 12, bars: 8 },
  { name: 'break', bar: 20, bars: 4 }, { name: 'hook', bar: 24, bars: 8 },
] as const;

function write(): Note[] {
  const out: Note[] = [];
  for (const s of SECTIONS) for (let b = 0; b < s.bars; b++) {
    const bar = s.bar + b, c = CHORDS[bar % 4], at = bar * STEPS, full = s.name === 'hook' || s.name === 'ride', last = b === s.bars - 1;
    const add = (voice: Voice, step: number, len: number, midi: number, level: number, from?: number) => out.push({ voice, at: at + step, len, midi, level, ...(from === undefined ? {} : { from }) });

    if (full) {
      if (b === 0) add('crash', 0, 12, 0, 0.5);
      for (const k of bar % 2 ? [0, 7, 8, 14] : [0, 8, 11]) add('kick', k, 2, 0, k % 8 ? 0.7 : 1);
      for (const k of [4, 12]) add('clap', k, 1, 0, k === 12 ? 1 : 0.8);
      for (const k of [3, 6, 10, 14]) add('rim', k, 1, 0, k === 3 ? 0.9 : 0.65);
      for (const k of [2, 6, 10, 14]) add('hat', k, 1, 0, 0.55);
      for (const [k, m] of [[7, 60], [9, 55], [15, 62]]) add('conga', k, 1, m, 0.6);
      // the sub: it answers the kick, then slides into the next chord
      const up = CHORDS[(bar + 1) % 4].root;
      for (const [k, l, o, v] of [[0, 3, 0, 1], [3, 2, 0, 0.75], [6, 2, 12, 0.7], [8, 2, 0, 0.9], [11, 2, 0, 0.8]] as const) add('bass', k, l, c.root + o, v);
      add('bass', 14, 2, up, 0.8, c.root + 12);
      for (const k of [2, 5, 10]) add('keys', k, 2, c.keys[0], k === 2 ? 0.8 : 0.6);
    } else {
      add('keys', 0, 14, c.keys[0], 0.75);
      if (s.name === 'break') { add('bass', 0, 13, c.root, 0.9); add('kick', 0, 2, 0, 1); for (const k of [3, 6, 10, 12]) add('rim', k, 1, 0, 0.6); for (const k of b % 2 ? [8, 9, 10, 11, 12, 13, 14, 15] : [2, 6, 10, 14]) add('hat', k, 1, 0, 0.35); }
      if (last) { add('rise', 0, 16, 0, 0.7); for (const k of [8, 10, 12, 13, 14, 15]) add('clap', k, 1, 0, 0.3 + k / 30); }
    }
    for (let k = 0; k < STEPS; k++) if (!(last && !full && k > 11)) add('shaker', k, 1, 0, k % 4 === 2 ? 0.9 : k % 2 ? 0.4 : 0.6);
    if (s.name === 'ride' || (s.name === 'hook' && s.bar > 4)) [0, 2, 3, 5, 6, 8, 10, 11, 13, 14].forEach((k, i) => add('guitar', k, 2, c.arp[[0, 2, 1, 3, 2, 1, 3, 2, 1, 0][i]], s.name === 'ride' ? 0.85 : 0.5));
    if (s.name === 'break' || last || b % 4 === 3) for (const [k, from, to] of [[9, 57, 64], [11, 64, 55], [13, 55, 65]]) add('talk', k, 2, to, 0.75, from);
    if (s.name === 'hook' || s.name === 'intro') {
      const line = HOOK[b % 8];
      line.forEach(([k, m, l], i) => { const p = line[i - 1]; add('whistle', k, l, m, s.name === 'hook' ? 1 : 0.55, p && p[0] + p[2] === k ? p[1] : undefined); });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
const chordAt = (at: number) => CHORDS[Math.floor(at / STEPS) % 4].keys;
export const THEME: readonly Note[] = write().map((n) => (n.voice === 'keys' ? { ...n, chord: chordAt(n.at) } : n));
