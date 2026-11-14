import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { naijaBeatsAudio } from '../engine/audio/naijaBeatsAudio';
import {
  AI_STUDIO_FEE,
  GENRE_META,
  PROMOTE_FEE,
  PROMOTE_ROYALTIES,
  PROMOTE_STREAMS,
  createNaijaBeatsStore,
  type MusicGenre,
  type MusicTrack,
  type NaijaBeatsState,
  type PaymentMethod,
  type RealUploadQuote,
  type RealUploadTier,
  type VerifiedPaymentReceipt,
} from './naijaBeatsCore';

export type {
  MusicGenre,
  MusicTrack,
  NaijaBeatsState,
  PaymentMethod,
  RealUploadQuote,
  RealUploadTier,
  VerifiedPaymentReceipt,
};
export { AI_STUDIO_FEE, GENRE_META, PROMOTE_FEE, PROMOTE_ROYALTIES, PROMOTE_STREAMS };

export const naijaBeats = createNaijaBeatsStore({
  payFromWallet: (vendorId, vendorName, description, amount) => {
    const res = economy.payForService(vendorId, vendorName, description, amount);
    return res.ok ? { ok: true } : { ok: false, message: res.message };
  },
  creditWallet: (sourceId, sourceName, description, amount) => {
    const res = economy.creditEarnings(sourceId, sourceName, description, amount);
    return res.ok ? { ok: true } : { ok: false, message: res.message };
  },
  addClout: (amount, reason) => economy.addClout(amount, reason),
  postGist: (input) => economy.postGist(input),
  playTrackAudio: (track) =>
    naijaBeatsAudio.play({
      id: track.id,
      title: track.title,
      artist: track.artist,
      genre: track.genre,
      bpm: track.bpm,
      audioUrl: track.audioUrl,
    }),
  stopTrackAudio: () => naijaBeatsAudio.stop(),
});

export function useNaijaBeats(): NaijaBeatsState {
  return useSyncExternalStore(naijaBeats.subscribe, naijaBeats.get, naijaBeats.get);
}

/**
 * Invokes Paystack Inline V2 when loaded on `window.PaystackPop` + `VITE_PAYSTACK_PUBLIC_KEY`
 * is configured; otherwise runs the verified in-app sandbox checkout modal flow.
 */
export function hasPaystackInlineKey(): string | null {
  const key = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_PAYSTACK_PUBLIC_KEY;
  return key && key.trim().length > 0 ? key.trim() : null;
}

export function launchPaystackInlineIfConfigured(
  quote: RealUploadQuote,
  email: string,
  onVerified: (ref: string) => void,
  onCancel: () => void,
): boolean {
  const key = hasPaystackInlineKey();
  const pop = (window as unknown as {
    PaystackPop?: {
      setup: (opts: {
        key: string;
        email: string;
        amount: number;
        currency: string;
        ref: string;
        callback: (res: { reference: string }) => void;
        onClose: () => void;
      }) => { openIframe: () => void };
    };
  }).PaystackPop;
  if (!key || !pop?.setup) return false;
  const ref = `PSK-NL3D-${Date.now().toString(36).toUpperCase()}`;
  const handler = pop.setup({
    key,
    email: email || 'artist@naijalife.ng',
    amount: quote.feeKobo,
    currency: 'NGN',
    ref,
    callback: (res) => onVerified(res?.reference || ref),
    onClose: onCancel,
  });
  handler.openIframe();
  return true;
}

if (import.meta.env.DEV) {
  (window as unknown as { __naijaBeats: typeof naijaBeats }).__naijaBeats = naijaBeats;
}

