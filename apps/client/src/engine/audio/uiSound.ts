import { audio } from './audio';

/**
 * UI sounds (Phase 02, 22 Dec 2026): a soft tap for buttons, and short cues for a good result, a problem and a notice.
 * Synthesised in code, like every other game sound (engine/audio/audio.ts): original, no files, nothing to license.
 * They go through the master gain, so the player's volume and mute apply, and they sit well under the music.
 */
export type UiSoundKind = 'tap' | 'ok' | 'err' | 'notice';

/** One note: a sine (or triangle) with a quick attack and an exponential fall. */
function note(ctx: AudioContext, out: AudioNode, freq: number, at: number, length: number, level: number, type: OscillatorType = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(level, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + length + 0.02);
}

/** Notes for each cue: [frequency Hz, start s, length s, level, wave]. Gentle levels: a cue must never cover speech or music. */
const CUES: Record<UiSoundKind, [number, number, number, number, OscillatorType?][]> = {
  tap: [[1320, 0, 0.045, 0.05, 'triangle']],
  ok: [[784, 0, 0.12, 0.07], [1175, 0.07, 0.2, 0.07]], // G5 then D6: a light "done"
  err: [[330, 0, 0.14, 0.08, 'triangle'], [262, 0.09, 0.2, 0.07, 'triangle']], // E4 down to C4
  notice: [[988, 0, 0.16, 0.06], [1319, 0.1, 0.16, 0.05], [1568, 0.2, 0.28, 0.05]], // B5 E6 G6: a soft chime
};

let lastTap = -1e9;
export const uiSound = {
  play(kind: UiSoundKind) {
    const a = audio();
    if (!a) return; // no sound before the first touch or key press (browser rule), or without Web Audio
    const now = a.ctx.currentTime;
    // one tap per press, even for nested buttons (page clock: the audio clock stands at 0 until the browser lets sound play)
    if (kind === 'tap') { const t = performance.now(); if (t - lastTap < 60) return; lastTap = t; }
    for (const [f, t, len, lvl, type] of CUES[kind]) note(a.ctx, a.out, f, now + t, len, lvl, type);
  },
};

/**
 * Buttons: one listener for the whole page plays the tap on a button press. Held driving controls (pedals, steering
 * arrows, wheel, horn) and the walking stick stay silent: they are controls, not choices.
 */
const SILENT = '.drive-pedal, .drive-arrow, .drive-wheel, [data-testid="horn-button"], [data-testid="joystick"], [data-ui-silent]';
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const t = e.target instanceof Element ? e.target : null;
    const b = t?.closest('button, [role="button"], a[href]');
    if (!b || b.closest(SILENT) || (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true') return;
    // the very first press is also the one that turns sound on (audio.ts, after this listener): play just after it
    if (audio()) uiSound.play('tap'); else setTimeout(() => uiSound.play('tap'), 0);
  }, { capture: true, passive: true });
}
