import { audio, soundSettings } from './audio';
import { THEME_SONG, gameSong, loopSeconds, type GameSong } from './songs';

/**
 * Plays the game's own songs (songs.ts): the theme on the title, character and arrival screens ("title", unless
 * Title music is off in Settings), and any of them as a car radio song ("radio"). A browser allows sound only after
 * the first tap or key, so it starts there.
 */
type Place = 'title' | 'radio';
const LEVEL: Record<Place, number> = { title: 0.75, radio: 0.55 };
const FADE: Record<Place, number> = { title: 1.6, radio: 0.15 };

const wanted = new Set<Place>();
let radioSong: GameSong = THEME_SONG, loaded: GameSong | null = null;
let players: HTMLAudioElement[] = [], gain: GainNode | null = null;
let turn = 0, playing = false, starting = false, last: Place = 'title';
let timer: number | undefined, quiet: number | undefined;

const place = (): Place | null => (wanted.has('radio') ? 'radio' : wanted.has('title') && soundSettings.get().music ? 'title' : null);
const songFor = (p: Place) => (p === 'radio' ? radioSong : THEME_SONG);

function setUp(): GainNode | null {
  const a = audio();
  if (!a) return null;
  if (!gain) {
    gain = a.ctx.createGain(); gain.gain.value = 0; gain.connect(a.out);
    players = [0, 1].map(() => { const p = new Audio(); p.preload = 'auto'; a.ctx.createMediaElementSource(p).connect(gain!); return p; });
  }
  return gain;
}
const fadeTo = (level: number, seconds: number) => { const a = audio(); if (!a || !gain) return; gain.gain.cancelScheduledValues(a.ctx.currentTime); gain.gain.setTargetAtTime(level, a.ctx.currentTime, seconds / 4); };

/** Start the other player as this one reaches the end of the loop. */
function watch() {
  window.clearTimeout(timer);
  if (!playing || !loaded) return;
  const left = loopSeconds(loaded) - players[turn].currentTime;
  if (left > 0.02) { timer = window.setTimeout(watch, left > 1 ? (left - 0.5) * 1000 : left * 1000); return; }
  turn = 1 - turn; players[turn].currentTime = 0;
  void players[turn].play().catch(() => undefined);
  timer = window.setTimeout(watch, 1000);
}
function refresh() {
  const p = document.hidden ? null : place();
  if (!p) {
    if (!playing) return;
    playing = false; window.clearTimeout(timer);
    const fade = document.hidden ? 0.05 : FADE[last];
    fadeTo(0, fade);
    quiet = window.setTimeout(() => players.forEach((x) => x.pause()), fade * 1000 + 50);
    return;
  }
  const song = songFor(p);
  if (playing && song === loaded) { if (p !== last) fadeTo(LEVEL[p], 0.4); last = p; return; }
  if (starting || !setUp()) return;
  window.clearTimeout(quiet); window.clearTimeout(timer); playing = false;
  if (song !== loaded) { turn = 0; players.forEach((x) => { x.pause(); x.src = song.file; }); loaded = song; }
  starting = true;
  players[turn].play().then(() => { playing = true; last = p; fadeTo(LEVEL[p], 0.2); watch(); }, () => undefined)
    .finally(() => { starting = false; const now = document.hidden ? null : place(); if (playing && (now !== last || songFor(now) !== loaded)) refresh(); });
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', refresh);
  soundSettings.subscribe(refresh);
  // after audio.ts has opened the sound on the same tap
  for (const ev of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(ev, () => { if (!playing) refresh(); }, { passive: true });
}

/** A radio song starts from the top; leaving the menu screens and coming back carries on. */
export const theme = {
  play(p: Place, songId?: string) {
    if (p === 'radio') { radioSong = (songId && gameSong(songId)) || THEME_SONG; if (!playing && loaded === radioSong) players.forEach((x) => { x.currentTime = 0; }); }
    wanted.add(p); refresh();
  },
  stop(p: Place) { if (wanted.delete(p)) refresh(); },
  state: () => ({ place: place(), song: loaded?.title ?? null, playing, at: players[turn]?.currentTime ?? 0, level: gain?.gain.value ?? 0 }),
};
if (import.meta.env.DEV) (window as unknown as { __theme: typeof theme }).__theme = theme;
