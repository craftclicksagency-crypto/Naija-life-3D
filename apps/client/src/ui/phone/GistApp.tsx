import React, { useState } from 'react';
import { roleTitleForPillar } from '@naija-life/shared';
import { economy, useEconomy, type GistTag } from '../../gameplay/demoEconomy';

const TAG_COLORS: Record<GistTag, { bg: string; fg: string }> = {
  CLOUT: { bg: 'rgba(251, 191, 36, 0.18)', fg: '#fcd34d' },
  SCANDAL: { bg: 'rgba(244, 63, 94, 0.2)', fg: '#fda4af' },
  POLITICS: { bg: 'rgba(56, 189, 248, 0.2)', fg: '#7dd3fc' },
  CRIME: { bg: 'rgba(239, 68, 68, 0.2)', fg: '#fca5a5' },
  WHIP: { bg: 'rgba(16, 185, 129, 0.2)', fg: '#6ee7b7' },
};

const FLEX_PRESETS: Array<{ label: string; headline: string; body: string; tag: GistTag }> = [
  {
    label: 'VIP Flex',
    headline: '🍾 Bottle Service & Naira Rain in Wuse II!',
    body: 'Sources confirm a rising Abuja VIP just turned Aminu Kano Crescent into a movie.',
    tag: 'CLOUT',
  },
  {
    label: 'Convoy Alert',
    headline: '🚨 Heavy Escort Sighted Near Three Arms Zone',
    body: 'Tinted whips and siren outriders clearing traffic — power moves only.',
    tag: 'POLITICS',
  },
  {
    label: 'Drip Check',
    headline: '✨ Custom Abuja Senator & Gold Chain Spotted',
    body: 'Fashion watchers say the Wuse Threads drip level just hit 100.',
    tag: 'SCANDAL',
  },
];

export const GistApp: React.FC = () => {
  const econ = useEconomy();
  const [selectedPreset, setSelectedPreset] = useState(0);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const postFlex = () => {
    const pay = economy.payForService('naija_gist', 'NaijaGist Media', 'Sponsored Street Flex Post', 500);
    if (!pay.ok) {
      setStatus({ ok: false, text: pay.message });
      return;
    }
    const preset = FLEX_PRESETS[selectedPreset] ?? FLEX_PRESETS[0];
    const nextClout = economy.addClout(10, 'Posted Street Flex on NaijaGist');
    const title = roleTitleForPillar(econ.pillar, nextClout);
    economy.postGist({
      handle: '@NaijaGistLive',
      headline: preset.headline,
      body: `${preset.body} (${title} · +10 ⭐)`,
      tag: preset.tag,
      cloutDelta: 10,
    });
    setStatus({ ok: true, text: 'Flex posted to @NaijaGistLive! +10 ⭐ Clout' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#fb7185' }}>📰 NaijaGist</h3>
          <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
            Abuja live scandal, clout &amp; street feed
          </p>
        </div>
        <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#fcd34d' }}>⭐ {econ.clout}</span>
      </div>

      <div
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 12,
          padding: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {FLEX_PRESETS.map((p, idx) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setSelectedPreset(idx)}
              style={{
                minHeight: 44,
                padding: '6px 10px',
                borderRadius: 8,
                border: selectedPreset === idx ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.15)',
                background: selectedPreset === idx ? 'rgba(0, 214, 125, 0.16)' : 'rgba(0,0,0,0.25)',
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                flex: '1 1 80px',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-primary"
          data-testid="gist-post-flex"
          style={{ minHeight: 44, width: '100%', fontSize: '0.78rem', fontWeight: 800 }}
          onClick={postFlex}
        >
          📢 Post Street Flex (₦500 → +10 ⭐)
        </button>
        {status && (
          <div style={{ fontSize: '0.72rem', color: status.ok ? '#86efac' : '#fca5a5' }} role="status">
            {status.text}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {econ.gistFeed.map((post) => {
          const pill = TAG_COLORS[post.tag] ?? TAG_COLORS.CLOUT;
          return (
            <article
              key={post.id}
              style={{
                background: 'rgba(14, 21, 30, 0.85)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#94a3b8' }}>
                  {post.handle} · {post.timestamp}
                </span>
                <span
                  style={{
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: pill.bg,
                    color: pill.fg,
                  }}
                >
                  {post.tag}
                </span>
              </div>
              <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#f8fafc' }}>{post.headline}</div>
              <div style={{ fontSize: '0.73rem', color: '#cbd5e1', lineHeight: 1.35 }}>{post.body}</div>
            </article>
          );
        })}
      </div>
    </div>
  );
};

