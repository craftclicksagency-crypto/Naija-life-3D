import React, { useState } from 'react';
import { useEconomy } from '../../gameplay/demoEconomy';
import {
  FIREARM_LICENSE_COST,
  WEAPONS,
  WEAPON_IDS,
  armory,
  useArmory,
  type OwnedWeaponId,
} from '../../gameplay/armory';
import {
  AMBUSH_CLOUT,
  KIDNAP_RANSOM,
  SHAKEDOWN_FEE,
  THREAT_LABELS,
  underworld,
  useUnderworld,
} from '../../gameplay/underworld';
import {
  COMPANIONS,
  WEDDING_COST,
  romance,
  useRomance,
} from '../../gameplay/romance';

type LifeTab = 'armory' | 'companions' | 'family';

export const LifeStyleApp: React.FC = () => {
  const econ = useEconomy();
  const arm = useArmory();
  const uw = useUnderworld();
  const rom = useRomance();

  const [tab, setTab] = useState<LifeTab>('armory');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [partnerInput, setPartnerInput] = useState('Adaeze');
  const [familyInput, setFamilyInput] = useState('Okafor');
  const [heirInput, setHeirInput] = useState('Chidi Jr.');

  const partnerName = romance.partnerName();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#fff' }}>💎 Life &amp; Armory</div>
          <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
            Wallet ₦{econ.balance.toLocaleString()} · ⭐ {econ.clout} · 🔥 {econ.streetHeat}%
          </div>
        </div>
        {rom.familyName && (
          <span
            data-testid="family-dynasty-badge"
            style={{ fontSize: '0.68rem', fontWeight: 800, padding: '3px 8px', borderRadius: 999, background: 'rgba(16,185,129,0.2)', color: '#6ee7b7' }}
          >
            👑 {rom.familyName}
          </span>
        )}
      </div>

      {/* Sub-tabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        <button
          type="button"
          data-testid="tab-armory"
          onClick={() => setTab('armory')}
          style={{
            minHeight: 44,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: tab === 'armory' ? '#047857' : 'rgba(255,255,255,0.05)',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🔫 Armory
        </button>
        <button
          type="button"
          data-testid="tab-companions"
          onClick={() => setTab('companions')}
          style={{
            minHeight: 44,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: tab === 'companions' ? '#be185d' : 'rgba(255,255,255,0.05)',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          🥂 Dating
        </button>
        <button
          type="button"
          data-testid="tab-family"
          onClick={() => setTab('family')}
          style={{
            minHeight: 44,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: tab === 'family' ? '#7c3aed' : 'rgba(255,255,255,0.05)',
            color: '#fff',
            fontSize: '0.72rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          💍 Family
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="lifestyle-feedback"
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            fontSize: '0.75rem',
            fontWeight: 600,
            background: feedback.ok ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.18)',
            color: feedback.ok ? '#6ee7b7' : '#fca5a5',
            border: `1px solid ${feedback.ok ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}`,
          }}
        >
          {feedback.text}
        </div>
      )}

      {tab === 'armory' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* License Card */}
          <div style={{ padding: 10, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.09)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#fff' }}>
                  🛡️ Federal Firearm License
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                  {arm.hasFirearmLicense ? 'Active — Licensed for VIP & Self-Defense' : `₦${FIREARM_LICENSE_COST.toLocaleString()} · Requires Heat < 40%`}
                </div>
              </div>
              {arm.hasFirearmLicense ? (
                <span data-testid="license-status" style={{ fontSize: '0.72rem', fontWeight: 800, color: '#34d399' }}>✓ Licensed</span>
              ) : (
                <button
                  type="button"
                  data-testid="buy-license-btn"
                  onClick={() => {
                    const r = armory.buyFirearmLicense();
                    setFeedback(r.ok ? { ok: true, text: '🛡️ Federal Firearm License issued (+15 ⭐ Clout).' } : { ok: false, text: r.message });
                  }}
                  style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}
                >
                  Buy ₦5k
                </button>
              )}
            </div>
          </div>

          {/* Weapons Catalogue */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#cbd5e1' }}>Weapons Arsenal</span>
              {arm.equippedWeapon !== 'none' && (
                <button
                  type="button"
                  data-testid="holster-weapon-btn"
                  onClick={() => {
                    armory.equipWeapon('none');
                    setFeedback({ ok: true, text: 'Weapon holstered.' });
                  }}
                  style={{ minHeight: 34, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#cbd5e1', fontSize: '0.7rem', cursor: 'pointer' }}
                >
                  Holster
                </button>
              )}
            </div>
            {WEAPON_IDS.map((id: OwnedWeaponId) => {
              const spec = WEAPONS[id];
              const owned = arm.ownedWeapons.includes(id);
              const equipped = arm.equippedWeapon === id;
              return (
                <div
                  key={id}
                  style={{
                    padding: 10,
                    borderRadius: 12,
                    background: equipped ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${equipped ? 'rgba(16,185,129,0.45)' : 'rgba(255,255,255,0.08)'}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fff' }}>
                      {spec.illicit ? '🏴‍☠️' : '🛡️'} {spec.name}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
                      {spec.description}
                    </div>
                  </div>
                  {owned ? (
                    <button
                      type="button"
                      data-testid={`equip-weapon-${id}`}
                      disabled={equipped}
                      onClick={() => {
                        armory.equipWeapon(id);
                        setFeedback({ ok: true, text: `Equipped ${spec.name}.` });
                      }}
                      style={{
                        minHeight: 44,
                        minWidth: 74,
                        borderRadius: 10,
                        border: 'none',
                        background: equipped ? '#334155' : '#0284c7',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '0.72rem',
                        cursor: equipped ? 'default' : 'pointer',
                      }}
                    >
                      {equipped ? 'Equipped' : 'Equip'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`buy-weapon-${id}`}
                      onClick={() => {
                        const r = armory.buyWeapon(id);
                        setFeedback(r.ok ? { ok: true, text: `Purchased & equipped ${spec.name}.` } : { ok: false, text: r.message });
                      }}
                      style={{
                        minHeight: 44,
                        minWidth: 78,
                        borderRadius: 10,
                        border: 'none',
                        background: spec.illicit ? '#dc2626' : '#059669',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                      }}
                    >
                      ₦{(spec.price / 1000).toFixed(1).replace(/\.0$/, '')}k
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Underworld Encounters */}
          <div style={{ padding: 10, borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#fca5a5' }}>
              ⚠️ Underworld Street Threats
            </div>
            {uw.activeThreat === 'none' ? (
              // DEV first, so the production build drops the test triggers entirely (import.meta.env.DEV is a constant).
              import.meta.env.DEV ? (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button
                    type="button"
                    data-testid="trigger-thug-btn"
                    onClick={() => {
                      const r = underworld.triggerThreat('thug-shakedown');
                      setFeedback({ ok: r.ok, text: r.message });
                    }}
                    style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#b45309', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                  >
                    Test Thug Shakedown
                  </button>
                  <button
                    type="button"
                    data-testid="trigger-kidnap-btn"
                    onClick={() => {
                      const r = underworld.triggerThreat('kidnap-ambush');
                      setFeedback({ ok: r.ok, text: r.message });
                    }}
                    style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#991b1b', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                  >
                    Test Kidnap Ambush
                  </button>
                </div>
              ) : (
                // In a player's game threats come from the street (underworld.ts: a roll every 3 minutes, only at high
                // Clout or Street Heat). The "Test" triggers above are development tools, like the wallet top-up.
                <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                  Quiet for now. Trouble finds people with a big name or high Street Heat, so stay alert in the city.
                </div>
              )
            ) : uw.activeThreat === 'thug-shakedown' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '0.74rem', color: '#fff', fontWeight: 700 }}>
                  {THREAT_LABELS['thug-shakedown'].title}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                  {THREAT_LABELS['thug-shakedown'].detail}
                </div>
                <button
                  type="button"
                  data-testid="resolve-shakedown-pay"
                  onClick={() => {
                    const r = underworld.resolveShakedown('pay');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  💵 Pay Them Off (-₦{SHAKEDOWN_FEE.toLocaleString()})
                </button>
                <button
                  type="button"
                  data-testid="resolve-shakedown-intimidate"
                  onClick={() => {
                    const r = underworld.resolveShakedown('intimidate');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  🔫 Draw Weapon (+10 🔥)
                </button>
                <button
                  type="button"
                  data-testid="resolve-shakedown-security"
                  onClick={() => {
                    const r = underworld.resolveShakedown('call-security');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#047857', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  🚓 Call Security / Cabinet Escort (Free for Pres/Security)
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: '0.74rem', color: '#fff', fontWeight: 700 }}>
                  {THREAT_LABELS['kidnap-ambush'].title}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                  {THREAT_LABELS['kidnap-ambush'].detail}
                </div>
                <button
                  type="button"
                  data-testid="resolve-kidnap-fight"
                  onClick={() => {
                    const r = underworld.resolveKidnap('fight');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  🔫 Fight Off Ambush (+{AMBUSH_CLOUT} ⭐)
                </button>
                <button
                  type="button"
                  data-testid="resolve-kidnap-ransom"
                  onClick={() => {
                    const r = underworld.resolveKidnap('ransom');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#b45309', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  💸 Pay Ransom (-₦{Math.round(KIDNAP_RANSOM * romance.familyProtectionMultiplier()).toLocaleString()})
                </button>
                <button
                  type="button"
                  data-testid="resolve-kidnap-crew"
                  onClick={() => {
                    const r = underworld.resolveKidnap('crew-rescue');
                    setFeedback({ ok: r.ok, text: r.message });
                  }}
                  style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '0.72rem', cursor: 'pointer' }}
                >
                  🤝 Emergency Crew Rescue (+30 ⭐)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'companions' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 12, background: 'rgba(190,24,93,0.12)', border: '1px solid rgba(244,114,182,0.3)' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#f9a8d4' }}>
              Active Partner: {partnerName ?? 'None yet'}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#cbd5e1', marginTop: 2 }}>
              Stamina {rom.stamina}% · Confidence {rom.confidence}% · Dates {rom.datesCount} · Intimate nights {rom.intimacyCount}
            </div>
            <button
              type="button"
              data-testid="intimacy-action-btn"
              onClick={() => {
                const r = romance.triggerBedroomIntimacy();
                setFeedback(
                  r.ok
                    ? { ok: true, text: `💞 Intimate Suite evening with ${r.partner}! +40 ⭐ Clout${r.scandal ? ' · 👀 @NaijaGistLive scandal!' : ''}` }
                    : { ok: false, text: r.message },
                );
              }}
              style={{
                marginTop: 8,
                width: '100%',
                minHeight: 44,
                borderRadius: 10,
                border: 'none',
                background: '#db2777',
                color: '#fff',
                fontWeight: 800,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              💞 Intimate Suite / Bedroom Encounter (+40 ⭐)
            </button>
          </div>

          {COMPANIONS.map((c) => {
            const active = rom.activeCompanionId === c.id;
            return (
              <div
                key={c.id}
                style={{
                  padding: 10,
                  borderRadius: 12,
                  background: active ? 'rgba(219,39,119,0.14)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${active ? 'rgba(244,114,182,0.5)' : 'rgba(255,255,255,0.08)'}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#fff' }}>
                    🥂 {c.name} · {c.title}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
                    {c.vibe} · Needs {c.cloutRequired} ⭐
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`meet-companion-${c.id}`}
                  onClick={() => {
                    const r = romance.meetCompanion(c.id);
                    setFeedback(r.ok ? { ok: true, text: `🥂 VIP table with ${c.name}! +25 ⭐ Clout` } : { ok: false, text: r.message });
                  }}
                  style={{
                    minHeight: 44,
                    minWidth: 78,
                    borderRadius: 10,
                    border: 'none',
                    background: active ? '#9d174d' : '#be185d',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                  }}
                >
                  {active ? 'Date Again' : `₦${(c.dateCost / 1000).toFixed(1).replace(/\.0$/, '')}k`}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'family' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!rom.spouseName ? (
            <div style={{ padding: 12, borderRadius: 12, background: 'rgba(124,58,237,0.12)', border: '1px solid rgba(167,139,250,0.3)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#ddd6fe' }}>
                💍 Marriage &amp; Owambe Wedding (₦{WEDDING_COST.toLocaleString()})
              </div>
              <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                Host a grand Wuse II Owambe Wedding (+120 ⭐ Clout) and establish your Family Dynasty.
              </div>
              <input
                type="text"
                data-testid="marry-partner-name"
                value={partnerInput}
                onChange={(e) => setPartnerInput(e.target.value)}
                placeholder="Partner's name"
                style={{ minHeight: 44, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#0f172a', color: '#fff', fontSize: '0.8rem' }}
              />
              <input
                type="text"
                data-testid="marry-family-name"
                value={familyInput}
                onChange={(e) => setFamilyInput(e.target.value)}
                placeholder="Family surname (e.g. Okafor)"
                style={{ minHeight: 44, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#0f172a', color: '#fff', fontSize: '0.8rem' }}
              />
              <button
                type="button"
                data-testid="marry-partner-btn"
                onClick={() => {
                  const r = romance.proposeAndMarry(partnerInput, familyInput);
                  setFeedback(r.ok ? { ok: true, text: `💍 Congratulations! Founded ${r.familyName} (+120 ⭐ Clout).` } : { ok: false, text: r.message });
                }}
                style={{ minHeight: 44, borderRadius: 10, border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 800, fontSize: '0.76rem', cursor: 'pointer' }}
              >
                💍 Propose &amp; Host Owambe Wedding (₦15,000)
              </button>
            </div>
          ) : (
            <div style={{ padding: 12, borderRadius: 12, background: 'rgba(124,58,237,0.12)', border: '1px solid rgba(167,139,250,0.35)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#fff' }}>
                👑 {rom.familyName}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#ddd6fe' }}>
                Spouse: <strong>{rom.spouseName}</strong> · Heirs: <strong>{rom.children.length}</strong>
                {rom.children.length > 0 && ' (50% Ransom Shield Active)'}
              </div>
              {rom.children.length > 0 && (
                <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>
                  Children: {rom.children.join(', ')}
                </div>
              )}
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  data-testid="family-heir-name"
                  value={heirInput}
                  onChange={(e) => setHeirInput(e.target.value)}
                  placeholder="Heir's name"
                  style={{ flex: 1, minHeight: 44, padding: '0 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#0f172a', color: '#fff', fontSize: '0.8rem' }}
                />
                <button
                  type="button"
                  data-testid="add-family-heir-btn"
                  onClick={() => {
                    const r = romance.buildFamilyMember(heirInput);
                    setFeedback(r.ok ? { ok: true, text: `👶 Welcomed ${heirInput} to ${rom.familyName} (+40 ⭐ Clout)!` } : { ok: false, text: r.message });
                  }}
                  style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: 'none', background: '#059669', color: '#fff', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}
                >
                  + Add Heir
                </button>
              </div>
            </div>
          )}

          {rom.milestones.length > 0 && (
            <div style={{ padding: 10, borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#cbd5e1', marginBottom: 4 }}>Family &amp; Lifestyle Log</div>
              {rom.milestones.map((m, i) => (
                <div key={i} style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', padding: '2px 0' }}>{m}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

