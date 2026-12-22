import { GAME_SONGS } from '../engine/audio/songs.ts';

export type MusicGenre = 'afrobeats' | 'amapiano' | 'street-pop' | 'fuji-fusion' | 'alte';

export type RealUploadTier = 'standard-10k' | 'billboard-25k';

export type PaymentMethod = 'card' | 'transfer' | 'ussd';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: MusicGenre;
  bpm: number;
  source: 'real-upload' | 'ai-studio' | 'chart-seed';
  audioUrl?: string;
  prompt?: string;
  streams: number;
  royaltiesUnclaimed: number;
  isPlayerOwned: boolean;
  verifiedReceiptRef?: string;
  billboardBoosted?: boolean;
}

export interface RealUploadQuote {
  quoteId: string;
  tier: RealUploadTier;
  feeNaira: number;
  feeKobo: number;
  label: string;
  createdAt: number;
}

export interface VerifiedPaymentReceipt {
  ref: string;
  quoteId: string;
  tier: RealUploadTier;
  feeNaira: number;
  method: PaymentMethod;
  verifiedAt: number;
  consumed: boolean;
}

export interface NaijaBeatsState {
  tracks: MusicTrack[];
  currentTrackId: string;
  isPlaying: boolean;
}

export interface BeatsEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  playTrackAudio: (track: MusicTrack) => void;
  stopTrackAudio: () => void;
  /**
   * The game server's own confirmation of a real payment for this quote, or null. Left out while real-money payments
   * are switched off: they need the owner's approval and a server check with the payment company first.
   */
  serverConfirmedPayment?: (quote: RealUploadQuote) => { ref: string } | null;
}

export const AI_STUDIO_FEE = 2500;
export const PROMOTE_FEE = 1000;
/** Shown while real-money payments are switched off (owner decision D6, 22 December 2026). */
export const PAID_UPLOADS_CLOSED = 'Paid song uploads are closed for now. No payment was taken.';
export const PROMOTE_STREAMS = 5000;
export const PROMOTE_ROYALTIES = 3500;

export const GENRE_META: Record<MusicGenre, { label: string; defaultBpm: number }> = {
  afrobeats: { label: 'Afrobeats', defaultBpm: 104 },
  amapiano: { label: 'Amapiano', defaultBpm: 112 },
  'street-pop': { label: 'Street-Pop', defaultBpm: 118 },
  'fuji-fusion': { label: 'Fuji-Fusion', defaultBpm: 108 },
  alte: { label: 'Alte', defaultBpm: 96 },
};

export function seededChartTracks(): MusicTrack[] {
  return [
    ...GAME_SONGS.map((g): MusicTrack => ({
      id: g.id,
      title: g.title,
      artist: 'Naija Life Sound',
      genre: g.genre,
      bpm: g.bpm,
      source: 'chart-seed',
      streams: g.streams,
      royaltiesUnclaimed: 0,
      isPlayerOwned: false,
    })),
    {
      id: 'seed_wuse_nights',
      title: 'Wuse II Midnight',
      artist: 'DJ Zuzu ft. Kola Blaze',
      genre: 'afrobeats',
      bpm: 104,
      source: 'chart-seed',
      streams: 10_400,
      royaltiesUnclaimed: 0,
      isPlayerOwned: false,
    },
    {
      id: 'seed_maitama_log',
      title: 'Maitama Log Drum',
      artist: 'Kubwa Keys',
      genre: 'amapiano',
      bpm: 112,
      source: 'chart-seed',
      streams: 8_200,
      royaltiesUnclaimed: 0,
      isPlayerOwned: false,
    },
    {
      id: 'seed_banex_cruise',
      title: 'Aminu Kano Cruise',
      artist: 'Seyi Waves Live',
      genre: 'street-pop',
      bpm: 118,
      source: 'chart-seed',
      streams: 6_500,
      royaltiesUnclaimed: 0,
      isPlayerOwned: false,
    },
  ];
}

function sortChart(tracks: MusicTrack[]): MusicTrack[] {
  return [...tracks].sort((a, b) => {
    if (b.streams !== a.streams) return b.streams - a.streams;
    if (Boolean(b.billboardBoosted) !== Boolean(a.billboardBoosted)) {
      return b.billboardBoosted ? 1 : -1;
    }
    return a.title.localeCompare(b.title);
  });
}

export function createNaijaBeatsStore(env: BeatsEnv) {
  let seq = 0;
  const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${(++seq).toString(36)}`;

  const quotes = new Map<string, RealUploadQuote>();
  const receipts = new Map<string, VerifiedPaymentReceipt>();
  const listeners = new Set<() => void>();

  let state: NaijaBeatsState = {
    tracks: sortChart(seededChartTracks()),
    currentTrackId: 'seed_naija_life_theme',
    isPlaying: false,
  };

  const commit = (next: NaijaBeatsState) => {
    state = { ...next, tracks: sortChart(next.tracks) };
    listeners.forEach((l) => l());
  };

  const currentTrack = (): MusicTrack =>
    state.tracks.find((t) => t.id === state.currentTrackId) ?? state.tracks[0];

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    currentTrack,
    topTrack(): MusicTrack {
      return state.tracks[0];
    },
    totalUnclaimedRoyalties(): number {
      return state.tracks
        .filter((t) => t.isPlayerOwned)
        .reduce((sum, t) => sum + t.royaltiesUnclaimed, 0);
    },

    createRealUploadQuote(tier: RealUploadTier): RealUploadQuote {
      const feeNaira = tier === 'billboard-25k' ? 25000 : 10000;
      const quote: RealUploadQuote = {
        quoteId: nextId('nb_quote'),
        tier,
        feeNaira,
        feeKobo: feeNaira * 100,
        label:
          tier === 'billboard-25k'
            ? '#1 Abuja Billboard + Heavy Rotation'
            : 'Standard Radio Distribution',
        createdAt: Date.now(),
      };
      quotes.set(quote.quoteId, quote);
      return quote;
    },

    /**
     * A paid upload counts as paid only when the game server confirms the payment itself. Neither a reference handed
     * over by the page nor one made up here is proof. The game gives no `serverConfirmedPayment` while real-money
     * payments are switched off, so this always refuses and nothing is charged.
     */
    verifyRealArtistPayment(
      quoteId: string,
      method: PaymentMethod,
    ): { ok: true; receipt: VerifiedPaymentReceipt } | { ok: false; message: string } {
      if (!env.serverConfirmedPayment) {
        return { ok: false, message: PAID_UPLOADS_CLOSED };
      }
      const quote = quotes.get(quoteId);
      if (!quote) {
        return { ok: false, message: 'Payment quote expired or not found.' };
      }
      const ref = env.serverConfirmedPayment(quote)?.ref.trim();
      if (!ref || receipts.has(ref)) {
        return { ok: false, message: 'The game server has not confirmed this payment.' };
      }
      const receipt: VerifiedPaymentReceipt = {
        ref,
        quoteId: quote.quoteId,
        tier: quote.tier,
        feeNaira: quote.feeNaira,
        method,
        verifiedAt: Date.now(),
        consumed: false,
      };
      receipts.set(ref, receipt);
      return { ok: true, receipt };
    },

    publishRealArtistSong(input: {
      title: string;
      artist: string;
      genre: MusicGenre;
      bpm?: number;
      audioUrl?: string;
      verifiedReceiptRef?: string;
    }):
      | { ok: true; track: MusicTrack; cloutAdded: number }
      | { ok: false; reason: 'PAYMENT_REQUIRED' | 'INVALID_INPUT'; message: string } {
      const ref = input.verifiedReceiptRef?.trim();
      const receipt = ref ? receipts.get(ref) : undefined;
      if (!receipt || receipt.consumed) {
        return {
          ok: false,
          reason: 'PAYMENT_REQUIRED',
          message: 'Real-money Paystack distribution payment must be verified before publishing.',
        };
      }
      const title = input.title.trim();
      const artist = input.artist.trim();
      if (!title || !artist) {
        return {
          ok: false,
          reason: 'INVALID_INPUT',
          message: 'Enter both Artist Stage Name and Song Title.',
        };
      }
      receipt.consumed = true;
      const isBillboard = receipt.tier === 'billboard-25k';
      const topStreams = state.tracks[0]?.streams ?? 10000;
      const initialStreams = isBillboard ? Math.max(15000, topStreams + 2500) : 1500;
      const cloutAdded = isBillboard ? 150 : 80;
      const bpm = input.bpm ?? GENRE_META[input.genre].defaultBpm;

      const track: MusicTrack = {
        id: nextId('real'),
        title,
        artist,
        genre: input.genre,
        bpm,
        source: 'real-upload',
        audioUrl: input.audioUrl,
        streams: initialStreams,
        royaltiesUnclaimed: isBillboard ? 5000 : 1000,
        isPlayerOwned: true,
        verifiedReceiptRef: receipt.ref,
        billboardBoosted: isBillboard,
      };

      env.addClout(cloutAdded, `Published real song: ${title}`);
      env.postGist({
        tag: 'CLOUT',
        headline: isBillboard
          ? `🚨 #1 BILLBOARD TAKEOVER: "${title}" by ${artist}!`
          : `🎤 Verified Release: "${title}" by ${artist} Hits NaijaBeats FM!`,
        body: isBillboard
          ? `Abuja streets & radio waves locked in — verified artist drop straight to #1 (+${cloutAdded} ⭐ Clout)!`
          : `Fresh verified release now spinning across Wuse II & Abuja Estate (+${cloutAdded} ⭐ Clout).`,
        cloutDelta: cloutAdded,
      });

      commit({
        ...state,
        tracks: [track, ...state.tracks],
        currentTrackId: track.id,
        isPlaying: true,
      });
      env.playTrackAudio(track);
      return { ok: true, track, cloutAdded };
    },

    generateAiSong(input: {
      title: string;
      artist: string;
      prompt: string;
      genre: MusicGenre;
      bpm?: number;
    }): { ok: true; track: MusicTrack; cloutAdded: number } | { ok: false; message: string } {
      const title = input.title.trim();
      const artist = input.artist.trim() || 'Abuja AI Producer';
      if (!title) {
        return { ok: false, message: 'Enter a song title for your AI track.' };
      }
      const pay = env.payFromWallet(
        'naijabeats_studio',
        'NaijaBeats AI Studio',
        `AI Studio Session: ${title} (${GENRE_META[input.genre].label})`,
        AI_STUDIO_FEE,
      );
      if (!pay.ok) {
        return { ok: false, message: pay.message };
      }

      const bpm = input.bpm ?? GENRE_META[input.genre].defaultBpm;
      const track: MusicTrack = {
        id: nextId('ai'),
        title,
        artist,
        genre: input.genre,
        bpm,
        source: 'ai-studio',
        prompt: input.prompt.trim() || 'Abuja street anthem',
        streams: 1200,
        royaltiesUnclaimed: 600,
        isPlayerOwned: true,
      };

      const cloutAdded = 35;
      env.addClout(cloutAdded, `Released AI song: ${title}`);
      env.postGist({
        tag: 'CLOUT',
        headline: `🤖 AI Studio Drop: "${title}" by ${artist}!`,
        body: `Fresh ${GENRE_META[input.genre].label} beat cooked in Abuja (+${cloutAdded} ⭐ Clout).`,
        cloutDelta: cloutAdded,
      });

      commit({
        ...state,
        tracks: [track, ...state.tracks],
        currentTrackId: track.id,
        isPlaying: true,
      });
      env.playTrackAudio(track);
      return { ok: true, track, cloutAdded };
    },

    promoteTrack(trackId: string): { ok: true; track: MusicTrack } | { ok: false; message: string } {
      const target = state.tracks.find((t) => t.id === trackId && t.isPlayerOwned);
      if (!target) {
        return { ok: false, message: 'Only your own songs can be promoted.' };
      }
      const pay = env.payFromWallet(
        'naijabeats_promo',
        'NaijaBeats Promo Desk',
        `Radio & Street Promo: ${target.title}`,
        PROMOTE_FEE,
      );
      if (!pay.ok) {
        return { ok: false, message: pay.message };
      }
      env.addClout(20, `Promoted ${target.title}`);
      const updated: MusicTrack = {
        ...target,
        streams: target.streams + PROMOTE_STREAMS,
        royaltiesUnclaimed: target.royaltiesUnclaimed + PROMOTE_ROYALTIES,
      };
      commit({
        ...state,
        tracks: state.tracks.map((t) => (t.id === trackId ? updated : t)),
      });
      return { ok: true, track: updated };
    },

    claimRoyalties(): { ok: true; amount: number } | { ok: false; message: string } {
      const total = state.tracks
        .filter((t) => t.isPlayerOwned)
        .reduce((sum, t) => sum + t.royaltiesUnclaimed, 0);
      if (total <= 0) {
        return { ok: false, message: 'No unclaimed royalties yet. Release or promote a song!' };
      }
      const credit = env.creditWallet(
        'naijabeats_royalties',
        'NaijaBeats Royalties',
        'NaijaBeats Streaming Royalties',
        total,
      );
      if (!credit.ok) {
        return { ok: false, message: credit.message };
      }
      commit({
        ...state,
        tracks: state.tracks.map((t) =>
          t.isPlayerOwned ? { ...t, royaltiesUnclaimed: 0 } : t,
        ),
      });
      return { ok: true, amount: total };
    },

    toggleRadioPlay(): boolean {
      const track = currentTrack();
      if (state.isPlaying) {
        env.stopTrackAudio();
        commit({ ...state, isPlaying: false });
        return false;
      }
      env.playTrackAudio(track);
      commit({ ...state, currentTrackId: track.id, isPlaying: true });
      return true;
    },

    selectTrack(id: string) {
      const found = state.tracks.find((t) => t.id === id);
      if (!found) return;
      env.playTrackAudio(found);
      commit({ ...state, currentTrackId: found.id, isPlaying: true });
    },

    nextRadioTrack() {
      if (state.tracks.length === 0) return;
      const idx = state.tracks.findIndex((t) => t.id === state.currentTrackId);
      const next = state.tracks[(idx + 1) % state.tracks.length];
      env.playTrackAudio(next);
      commit({ ...state, currentTrackId: next.id, isPlaying: true });
    },

    prevRadioTrack() {
      if (state.tracks.length === 0) return;
      const idx = state.tracks.findIndex((t) => t.id === state.currentTrackId);
      const prev = state.tracks[(idx - 1 + state.tracks.length) % state.tracks.length];
      env.playTrackAudio(prev);
      commit({ ...state, currentTrackId: prev.id, isPlaying: true });
    },

    snapshot(): { playerTracks: MusicTrack[] } {
      return {
        playerTracks: JSON.parse(
          JSON.stringify(state.tracks.filter((t) => t.isPlayerOwned)),
        ) as MusicTrack[],
      };
    },

    hydrate(saved: unknown) {
      const s = saved as { playerTracks?: MusicTrack[] } | null | undefined;
      const playerTracks = Array.isArray(s?.playerTracks) ? s.playerTracks : [];
      const merged = [...playerTracks, ...seededChartTracks()];
      const sorted = sortChart(merged);
      commit({
        tracks: sorted,
        currentTrackId: sorted[0]?.id ?? 'seed_naija_life_theme',
        isPlaying: false,
      });
    },

    reset() {
      env.stopTrackAudio();
      quotes.clear();
      receipts.clear();
      const seeded = sortChart(seededChartTracks());
      commit({
        tracks: seeded,
        currentTrackId: seeded[0].id,
        isPlaying: false,
      });
    },
  };
}

