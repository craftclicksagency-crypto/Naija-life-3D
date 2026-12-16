import React, { useState } from 'react';
import {
  AI_STUDIO_FEE,
  GENRE_META,
  launchPaystackInlineIfConfigured,
  naijaBeats,
  PROMOTE_FEE,
  useNaijaBeats,
  type MusicGenre,
  type PaymentMethod,
  type RealUploadQuote,
  type RealUploadTier,
} from '../../gameplay/naijaBeats';
import { naijaBeatsAudio } from '../../engine/audio/naijaBeatsAudio';

type BeatsTab = 'chart' | 'ai-studio' | 'real-upload';

export const NaijaBeatsApp: React.FC = () => {
  const beats = useNaijaBeats();
  const [tab, setTab] = useState<BeatsTab>('chart');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // AI Studio state
  const [aiTitle, setAiTitle] = useState('');
  const [aiArtist, setAiArtist] = useState('Abuja Star');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiGenre, setAiGenre] = useState<MusicGenre>('afrobeats');
  const [aiBpm, setAiBpm] = useState<number>(GENRE_META.afrobeats.defaultBpm);

  // Real Artist Upload state
  const [realArtist, setRealArtist] = useState('');
  const [realTitle, setRealTitle] = useState('');
  const [realGenre, setRealGenre] = useState<MusicGenre>('afrobeats');
  const [realAudioUrl, setRealAudioUrl] = useState<string | undefined>(undefined);
  const [realFileName, setRealFileName] = useState<string | null>(null);
  const [tier, setTier] = useState<RealUploadTier>('standard-10k');
  const [activeQuote, setActiveQuote] = useState<RealUploadQuote | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('card');
  const [verifiedRef, setVerifiedRef] = useState<string | null>(null);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);

  const current = naijaBeats.currentTrack();
  const unclaimed = naijaBeats.totalUnclaimedRoyalties();

  const handleGenreChange = (g: MusicGenre) => {
    setAiGenre(g);
    setAiBpm(GENRE_META[g].defaultBpm);
  };

  const handlePreviewAiBeat = () => {
    naijaBeatsAudio.play({
      id: 'ai_preview',
      title: aiTitle.trim() || 'Studio Preview',
      artist: aiArtist.trim() || 'Abuja Star',
      genre: aiGenre,
      bpm: aiBpm,
    });
    setNotice({ ok: true, text: `Previewing ${GENRE_META[aiGenre].label} beat (${aiBpm} BPM)...` });
  };

  const handleGenerateAi = () => {
    const res = naijaBeats.generateAiSong({
      title: aiTitle,
      artist: aiArtist,
      prompt: aiPrompt,
      genre: aiGenre,
      bpm: aiBpm,
    });
    if (!res.ok) {
      setNotice({ ok: false, text: res.message });
      return;
    }
    setAiTitle('');
    setAiPrompt('');
    setTab('chart');
    setNotice({
      ok: true,
      text: `Released "${res.track.title}"! +${res.cloutAdded} ⭐ Clout & live on NaijaBeats FM.`,
    });
  };

  const handleOpenPaystack = () => {
    const quote = naijaBeats.createRealUploadQuote(tier);
    setActiveQuote(quote);
    const launchedInline = launchPaystackInlineIfConfigured(
      quote,
      'artist@naijalife.ng',
      (ref) => {
        const res = naijaBeats.verifyRealArtistPayment(quote.quoteId, payMethod, ref);
        if (res.ok) {
          setVerifiedRef(res.receipt.ref);
          setShowCheckoutModal(false);
          setNotice({ ok: true, text: `Paystack verified (${res.receipt.ref}). Ready to publish!` });
        }
      },
      () => setShowCheckoutModal(false),
    );
    if (!launchedInline) {
      setShowCheckoutModal(true);
    }
  };

  const handleCompleteVerifiedCheckout = () => {
    if (!activeQuote) return;
    const res = naijaBeats.verifyRealArtistPayment(activeQuote.quoteId, payMethod);
    if (!res.ok) {
      setNotice({ ok: false, text: res.message });
      return;
    }
    setVerifiedRef(res.receipt.ref);
    setShowCheckoutModal(false);
    setNotice({
      ok: true,
      text: `Payment Verified (${res.receipt.ref}) for ₦${res.receipt.feeNaira.toLocaleString()}. Click Publish!`,
    });
  };

  const handlePublishRealSong = () => {
    const res = naijaBeats.publishRealArtistSong({
      title: realTitle,
      artist: realArtist,
      genre: realGenre,
      audioUrl: realAudioUrl,
      verifiedReceiptRef: verifiedRef ?? undefined,
    });
    if (!res.ok) {
      setNotice({ ok: false, text: res.message });
      return;
    }
    setRealTitle('');
    setRealArtist('');
    setRealFileName(null);
    setRealAudioUrl(undefined);
    setVerifiedRef(null);
    setActiveQuote(null);
    setTab('chart');
    setNotice({
      ok: true,
      text: `Published "${res.track.title}" by ${res.track.artist}! +${res.cloutAdded} ⭐ Clout.`,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, color: '#fff', fontSize: '0.8rem' }}>
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#00d67d' }}>🎵 NaijaBeats</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Abuja Top Charts · AI Studio · Real-Artist Distribution
        </p>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        <button
          type="button"
          data-testid="tab-chart"
          onClick={() => setTab('chart')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'chart' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'chart' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.7rem',
            cursor: 'pointer',
          }}
        >
          📊 Chart &amp; Radio
        </button>
        <button
          type="button"
          data-testid="tab-ai-studio"
          onClick={() => setTab('ai-studio')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'ai-studio' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'ai-studio' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.7rem',
            cursor: 'pointer',
          }}
        >
          🤖 AI Studio
        </button>
        <button
          type="button"
          data-testid="tab-real-upload"
          onClick={() => setTab('real-upload')}
          style={{
            minHeight: 44,
            padding: '6px 4px',
            borderRadius: 10,
            border: tab === 'real-upload' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
            background: tab === 'real-upload' ? 'rgba(0, 214, 125, 0.18)' : 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.7rem',
            cursor: 'pointer',
          }}
        >
          🎤 Upload Real Song
        </button>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            fontSize: '0.73rem',
            background: notice.ok ? 'rgba(0, 214, 125, 0.14)' : 'rgba(239, 68, 68, 0.16)',
            border: `1px solid ${notice.ok ? 'rgba(0, 214, 125, 0.4)' : 'rgba(239, 68, 68, 0.45)'}`,
            color: notice.ok ? '#86efac' : '#fca5a5',
          }}
        >
          {notice.text}
        </div>
      )}

      {tab === 'chart' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Now Playing Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(0, 135, 81, 0.25), rgba(15, 23, 42, 0.92))',
              border: '1px solid rgba(0, 214, 125, 0.35)',
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: '0.68rem', color: '#86efac', fontWeight: 700, letterSpacing: '0.04em' }}>
              📻 NAIJABEATS FM · {beats.isPlaying ? 'ON AIR' : 'PAUSED'}
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>{current.title}</div>
              <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>
                {current.artist} · {GENRE_META[current.genre].label} · {current.bpm} BPM
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                data-testid="radio-toggle-btn"
                style={{ flex: 1, minHeight: 44, fontSize: '0.78rem', fontWeight: 800 }}
                onClick={() => naijaBeats.toggleRadioPlay()}
              >
                {beats.isPlaying ? '⏸ Pause' : '▶ Play'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                data-testid="radio-next-btn"
                style={{ minHeight: 44, minWidth: 84, fontSize: '0.78rem', fontWeight: 700 }}
                onClick={() => naijaBeats.nextRadioTrack()}
              >
                ⏭ Next
              </button>
            </div>
          </div>

          {/* Unclaimed Royalties Banner */}
          <div
            style={{
              background: 'rgba(251, 191, 36, 0.1)',
              border: '1px solid rgba(251, 191, 36, 0.3)',
              borderRadius: 10,
              padding: '8px 10px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div>
              <div style={{ fontSize: '0.68rem', color: '#fde68a' }}>Unclaimed Royalties</div>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#fcd34d' }}>
                ₦{unclaimed.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              className="btn-primary"
              data-testid="claim-royalties-btn"
              style={{ minHeight: 44, padding: '6px 12px', fontSize: '0.74rem', fontWeight: 800 }}
              onClick={() => {
                const res = naijaBeats.claimRoyalties();
                setNotice(
                  res.ok
                    ? { ok: true, text: `Claimed ₦${res.amount.toLocaleString()} into your Wallet!` }
                    : { ok: false, text: res.message },
                );
              }}
            >
              💰 Claim Royalties
            </button>
          </div>

          {/* Ranked Top Chart */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {beats.tracks.map((t, idx) => (
              <div
                key={t.id}
                style={{
                  background: 'rgba(14, 21, 30, 0.85)',
                  border:
                    t.id === beats.currentTrackId
                      ? '1px solid rgba(0, 214, 125, 0.5)'
                      : '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 10,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.82rem' }}>
                      #{idx + 1} {t.title}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      {t.artist} · {GENRE_META[t.genre].label} · {t.streams.toLocaleString()} streams
                    </div>
                  </div>
                  {t.source === 'real-upload' && (
                    <span
                      style={{
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(16, 185, 129, 0.2)',
                        color: '#6ee7b7',
                      }}
                    >
                      VERIFIED REAL ARTIST
                    </span>
                  )}
                  {t.source === 'ai-studio' && (
                    <span
                      style={{
                        fontSize: '0.6rem',
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 999,
                        background: 'rgba(56, 189, 248, 0.2)',
                        color: '#7dd3fc',
                      }}
                    >
                      AI STUDIO
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 44, padding: '6px 12px', fontSize: '0.74rem' }}
                    onClick={() => naijaBeats.selectTrack(t.id)}
                  >
                    ▶ Play
                  </button>
                  {t.isPlayerOwned && (
                    <button
                      type="button"
                      className="btn-primary"
                      data-testid="promote-track-btn"
                      style={{ flex: 1, minHeight: 44, padding: '6px 10px', fontSize: '0.72rem' }}
                      onClick={() => {
                        const res = naijaBeats.promoteTrack(t.id);
                        setNotice(
                          res.ok
                            ? { ok: true, text: `Promoted "${t.title}"! +5,000 streams & +20 ⭐ Clout.` }
                            : { ok: false, text: res.message },
                        );
                      }}
                    >
                      📈 Promote (₦{PROMOTE_FEE.toLocaleString()} → +5k Streams)
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'ai-studio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Song Title
            <input
              className="form-input"
              data-testid="ai-song-title"
              placeholder="e.g. Abuja Nights"
              value={aiTitle}
              onChange={(e) => setAiTitle(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Producer / Artist Name
            <input
              className="form-input"
              value={aiArtist}
              onChange={(e) => setAiArtist(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Vibe / Lyrics Prompt
            <input
              className="form-input"
              data-testid="ai-song-prompt"
              placeholder="e.g. Rooftop party, log drums, owambe vibes"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              Genre
              <select
                className="form-input"
                value={aiGenre}
                onChange={(e) => handleGenreChange(e.target.value as MusicGenre)}
              >
                {(Object.keys(GENRE_META) as MusicGenre[]).map((g) => (
                  <option key={g} value={g}>
                    {GENRE_META[g].label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
              BPM
              <input
                className="form-input"
                type="number"
                min={80}
                max={145}
                value={aiBpm}
                onChange={(e) => setAiBpm(Number(e.target.value) || 104)}
              />
            </label>
          </div>
          <button
            type="button"
            className="btn-secondary"
            style={{ minHeight: 44, fontWeight: 700 }}
            onClick={handlePreviewAiBeat}
          >
            🎧 Preview Beat
          </button>
          <button
            type="button"
            className="btn-primary"
            data-testid="generate-ai-song-btn"
            style={{ minHeight: 44, fontWeight: 800 }}
            onClick={handleGenerateAi}
          >
            🎹 Generate &amp; Release AI Song (₦{AI_STUDIO_FEE.toLocaleString()})
          </button>
        </div>
      )}

      {tab === 'real-upload' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Artist Stage Name
            <input
              className="form-input"
              data-testid="real-artist-name"
              placeholder="e.g. Wizzy Abuja"
              value={realArtist}
              onChange={(e) => setRealArtist(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Song Title
            <input
              className="form-input"
              data-testid="real-song-title"
              placeholder="e.g. Maitama Anthem"
              value={realTitle}
              onChange={(e) => setRealTitle(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Genre
            <select
              className="form-input"
              value={realGenre}
              onChange={(e) => setRealGenre(e.target.value as MusicGenre)}
            >
              {(Object.keys(GENRE_META) as MusicGenre[]).map((g) => (
                <option key={g} value={g}>
                  {GENRE_META[g].label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.72rem' }}>
            Audio File (MP3 / WAV / M4A)
            <input
              type="file"
              accept="audio/*"
              style={{ minHeight: 44, fontSize: '0.72rem' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setRealFileName(f.name);
                setRealAudioUrl(URL.createObjectURL(f));
              }}
            />
            {realFileName && <span style={{ color: '#86efac', fontSize: '0.68rem' }}>Selected: {realFileName}</span>}
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>
              Distribution Tier (Real-Money Checkout Required)
            </div>
            <button
              type="button"
              onClick={() => {
                setTier('standard-10k');
                setVerifiedRef(null);
              }}
              style={{
                minHeight: 44,
                padding: '8px 10px',
                borderRadius: 10,
                textAlign: 'left',
                border: tier === 'standard-10k' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.14)',
                background: tier === 'standard-10k' ? 'rgba(0, 214, 125, 0.16)' : 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Standard Radio Distribution — ₦10,000 (Real Money)
            </button>
            <button
              type="button"
              data-testid="tier-billboard-25k"
              onClick={() => {
                setTier('billboard-25k');
                setVerifiedRef(null);
              }}
              style={{
                minHeight: 44,
                padding: '8px 10px',
                borderRadius: 10,
                textAlign: 'left',
                border: tier === 'billboard-25k' ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.14)',
                background: tier === 'billboard-25k' ? 'rgba(0, 214, 125, 0.16)' : 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              #1 Abuja Billboard + Heavy Rotation — ₦25,000 (Real Money)
            </button>
          </div>

          <button
            type="button"
            className="btn-secondary"
            data-testid="pay-upload-fee-btn"
            style={{ minHeight: 44, fontWeight: 800, borderColor: '#38bdf8', color: '#7dd3fc' }}
            onClick={handleOpenPaystack}
          >
            💳 Pay Distribution Fee (₦{tier === 'billboard-25k' ? '25,000' : '10,000'})
          </button>

          <button
            type="button"
            className="btn-primary"
            data-testid="publish-real-song-btn"
            disabled={!verifiedRef}
            style={{
              minHeight: 44,
              fontWeight: 800,
              opacity: verifiedRef ? 1 : 0.45,
              cursor: verifiedRef ? 'pointer' : 'not-allowed',
            }}
            onClick={handlePublishRealSong}
          >
            🚀 Publish Verified Song {verifiedRef ? `(${verifiedRef})` : '(Pay First)'}
          </button>
        </div>
      )}

      {/* Paystack Checkout Modal */}
      {showCheckoutModal && activeQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Paystack Checkout"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.78)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 60,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 340,
              background: '#0f172a',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              borderRadius: 14,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              color: '#fff',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ color: '#38bdf8' }}>Paystack Checkout</strong>
              <span style={{ fontSize: '0.78rem', fontWeight: 800 }}>₦{activeQuote.feeNaira.toLocaleString()}</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{activeQuote.label}</div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {(['card', 'transfer', 'ussd'] as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMethod(m)}
                  style={{
                    minHeight: 44,
                    borderRadius: 8,
                    border: payMethod === m ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.14)',
                    background: payMethod === m ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.04)',
                    color: '#fff',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn-primary"
              data-testid="confirm-paystack-payment-btn"
              style={{ minHeight: 44, fontWeight: 800 }}
              onClick={handleCompleteVerifiedCheckout}
            >
              ✅ Complete Verified Payment
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 44 }}
              onClick={() => setShowCheckoutModal(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

