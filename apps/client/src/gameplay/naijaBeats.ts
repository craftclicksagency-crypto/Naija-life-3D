import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { naijaBeatsAudio } from '../engine/audio/naijaBeatsAudio';
import {
  AI_STUDIO_FEE,
  GENRE_META,
  PAID_UPLOADS_CLOSED,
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
export { AI_STUDIO_FEE, GENRE_META, PAID_UPLOADS_CLOSED, PROMOTE_FEE, PROMOTE_ROYALTIES, PROMOTE_STREAMS };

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

if (import.meta.env.DEV) {
  (window as unknown as { __naijaBeats: typeof naijaBeats }).__naijaBeats = naijaBeats;
}

