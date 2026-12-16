import { economy, STREET_TIP_RECIPIENT } from './demoEconomy';
import { audio } from '../engine/audio/audio';

/**
 * The HUD Tip button (key G): the player hands ₦1,000 to a street vendor. The money is handed over, never thrown:
 * scattering ("spraying") naira notes is an offence under the CBN Act s.21, so the game has no flying-notes effect.
 * While the hand-over lasts, the local player's character plays the `give_cash` state (a clip hook that falls back to
 * standing until a hand-over clip is supplied).
 */
const GESTURE_MS = 1200;
let gestureStartedAt = -Infinity;

function playTipChime() {
  const a = audio();
  if (!a) return;
  try {
    const { ctx, out } = a;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0]; // short, warm D major "thank you" arpeggio
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.1, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.24);
      osc.connect(gain).connect(out);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.25);
    });
  } catch {
    /* Web Audio unavailable */
  }
}

export function triggerCashTip(amount = 1000): { ok: boolean; message: string } {
  const res = economy.tipCash(amount, STREET_TIP_RECIPIENT);
  if (!res.ok) return { ok: false, message: res.message };
  gestureStartedAt = performance.now();
  playTipChime();
  return { ok: true, message: `🤝 You tipped ${STREET_TIP_RECIPIENT.phrase} ₦${amount.toLocaleString()}! +${res.value.cloutAdded} ⭐ Clout` };
}

/** True while the local player is handing a tip over. */
export function tipGestureActive(): boolean {
  return performance.now() - gestureStartedAt < GESTURE_MS;
}
