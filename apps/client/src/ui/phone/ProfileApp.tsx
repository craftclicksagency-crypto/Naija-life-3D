import React from 'react';
import { CAREER_PILLARS, roleTitleForPillar, type CareerPillar, type CharacterProfile } from '@naija-life/shared';
import { economy, useEconomy } from '../../gameplay/demoEconomy';
import { CLOTH_COLOR_SWATCHES, MELANIN_SWATCHES } from '../../wardrobe/catalogue';
import { authoritativeGameClient } from '../../gameplay/authoritativeGameClient';

interface ProfileAppProps {
  profile: CharacterProfile;
}

export const ProfileApp: React.FC<ProfileAppProps> = ({ profile }) => {
  const econ = useEconomy();
  const pillarSpec = CAREER_PILLARS[econ.pillar] ?? CAREER_PILLARS.celebrity;
  const dynamicRoleTitle = roleTitleForPillar(econ.pillar, econ.clout);
  const remoteAppearance = async (skinTone: string | null | undefined, clothColor: string | null | undefined) => {
    if (!authoritativeGameClient.authenticated) return;
    const result = await authoritativeGameClient.setAppearance(skinTone, clothColor);
    if (result.ok && result.profile) economy.applyServerProfile(result.profile);
  };
  const remotePillar = async (pillar: CareerPillar) => {
    if (!authoritativeGameClient.authenticated) return;
    const result = await authoritativeGameClient.setPillar(pillar);
    if (result.ok && result.profile) economy.applyServerProfile(result.profile);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, color: '#fff', fontSize: '0.8rem' }}>
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Citizen ID Card</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Abuja Federal Capital Territory • Resident Profile
        </p>
      </div>

      <div
        style={{
          background: 'radial-gradient(circle at top right, rgba(0, 135, 81, 0.35), rgba(9, 13, 18, 0.95))',
          border: '1px solid var(--color-border-accent)',
          borderRadius: '14px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src={profile.appearance?.gender === 'female' ? '/references/ref_character_female.jpg' : '/references/ref_character_male.jpg'}
            alt="Citizen Portrait"
            style={{
              width: '56px',
              height: '72px',
              borderRadius: '8px',
              objectFit: 'cover',
              border: '2px solid #00d67d',
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{profile.displayName}</div>
            <div style={{ fontSize: '0.74rem', color: '#00d67d', fontWeight: 700 }} data-testid="profile-role-title">
              {pillarSpec.badge} {dynamicRoleTitle}
            </div>
            <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Pillar: {pillarSpec.label}</div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.74rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Citizen ID:</span>
            <span>{profile.id}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Account Tier:</span>
            <span className="adult-badge" style={{ fontSize: '0.66rem' }}>Verified 18+ Adult</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Clout:</span>
            <span style={{ color: '#fcd34d', fontWeight: 800 }} data-testid="profile-clout">⭐ {econ.clout}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>Street Heat:</span>
              <span style={{ color: econ.streetHeat > 50 ? '#fb7185' : '#cbd5e1', fontWeight: 700 }} data-testid="profile-heat">
                🔥 {econ.streetHeat}%
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${econ.streetHeat}%`,
                  height: '100%',
                  background: econ.streetHeat > 60 ? '#ef4444' : '#f97316',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8' }}>Live Appearance (Skin &amp; Cloth)</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            aria-pressed={econ.wardrobe.skinTone === null}
            onClick={() => void remoteAppearance(null, econ.wardrobe.clothColor)}
            style={{
              minWidth: 32,
              height: 32,
              padding: '0 6px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: '0.62rem',
              fontWeight: 700,
              border: econ.wardrobe.skinTone === null ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
              cursor: 'pointer',
            }}
          >
            Auto
          </button>
          {MELANIN_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              title={sw.label}
              aria-label={`Skin tone: ${sw.label}`}
              aria-pressed={econ.wardrobe.skinTone === sw.hex}
              onClick={() => void remoteAppearance(sw.hex, econ.wardrobe.clothColor)}
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: sw.hex,
                border: econ.wardrobe.skinTone === sw.hex ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {CLOTH_COLOR_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              title={sw.label}
              aria-label={`Cloth color: ${sw.label}`}
              aria-pressed={econ.wardrobe.clothColor === sw.hex}
              onClick={() => void remoteAppearance(econ.wardrobe.skinTone, sw.hex)}
              style={{
                minWidth: 32,
                height: 32,
                padding: sw.hex ? 0 : '0 6px',
                borderRadius: 8,
                background: sw.hex ?? 'rgba(255,255,255,0.08)',
                color: '#fff',
                fontSize: '0.62rem',
                fontWeight: 700,
                border: econ.wardrobe.clothColor === sw.hex ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
                cursor: 'pointer',
              }}
            >
              {sw.hex ? '' : 'Orig'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8' }}>Switch Power Pillar</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {(Object.keys(CAREER_PILLARS) as CareerPillar[]).map((id) => {
            const spec = CAREER_PILLARS[id];
            const active = econ.pillar === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => void remotePillar(id)}
                style={{
                  minHeight: 44,
                  padding: '6px 8px',
                  borderRadius: 10,
                  border: active ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.12)',
                  background: active ? 'rgba(0, 214, 125, 0.16)' : 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  textAlign: 'left',
                  fontSize: '0.72rem',
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                }}
              >
                {spec.badge} {spec.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
