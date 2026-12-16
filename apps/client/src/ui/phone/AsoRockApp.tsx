import React, { useState } from 'react';
import {
  government,
  RALLY_COST,
  TREASURY_ALLOCATION,
  useGovernment,
  type CabinetRoleId,
} from '../../gameplay/government';
import { useEconomy } from '../../gameplay/demoEconomy';

export const AsoRockApp: React.FC<{ citizenName?: string }> = ({ citizenName = 'Citizen' }) => {
  const gov = useGovernment();
  const econ = useEconomy();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingRole, setEditingRole] = useState<CabinetRoleId | null>(null);
  const [appointeeInput, setAppointeeInput] = useState('');

  const handleRally = () => {
    const r = government.runCampaignRally();
    setNotice(
      r.ok
        ? { ok: true, text: `Rally packed! Approval surged to ${r.approval}% (+30 ⭐ Clout).` }
        : { ok: false, text: r.message },
    );
  };

  const handleContest = () => {
    const r = government.contestPresidency(citizenName);
    setNotice(
      r.ok
        ? { ok: true, text: `Congratulations! Sworn in as ${r.roleTitle}!` }
        : { ok: false, text: r.message },
    );
  };

  const handleAppoint = (roleId: CabinetRoleId) => {
    const r = government.appointCabinetMember(roleId, appointeeInput);
    if (!r.ok) {
      setNotice({ ok: false, text: r.message });
      return;
    }
    setEditingRole(null);
    setAppointeeInput('');
    setNotice({ ok: true, text: 'Cabinet appointment confirmed!' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, color: '#fff', fontSize: '0.8rem' }}>
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#00d67d' }}>🏛️ Aso Rock Villa</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Presidency, Federal Cabinet &amp; National Treasury
        </p>
      </div>

      {/* Status Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, rgba(0, 135, 81, 0.25), rgba(15, 23, 42, 0.94))',
          border: '1px solid rgba(0, 214, 125, 0.35)',
          borderRadius: 12,
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>President of Nigeria</span>
          {gov.isPresident && (
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 800,
                padding: '2px 7px',
                borderRadius: 999,
                background: 'rgba(251, 191, 36, 0.2)',
                color: '#fcd34d',
              }}
            >
              GCFR ACTIVE
            </span>
          )}
        </div>
        <div style={{ fontWeight: 800, fontSize: '0.9rem' }} data-testid="aso-president-name">
          {gov.presidentName}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 4 }}>
          <div style={{ background: 'rgba(0,0,0,0.28)', borderRadius: 8, padding: 6 }}>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>Approval</div>
            <div style={{ fontWeight: 800, color: '#86efac' }} data-testid="aso-approval">
              {gov.approval}%
            </div>
          </div>
          <div style={{ background: 'rgba(0,0,0,0.28)', borderRadius: 8, padding: 6 }}>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>Tax Rate</div>
            <div style={{ fontWeight: 800, color: '#7dd3fc' }} data-testid="aso-tax-rate">
              {gov.taxRate}%
            </div>
          </div>
          <div style={{ background: 'rgba(0,0,0,0.28)', borderRadius: 8, padding: 6 }}>
            <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>Treasury</div>
            <div style={{ fontWeight: 800, color: '#fcd34d', fontSize: '0.72rem' }}>
              ₦{(gov.treasuryBalance / 1_000_000).toFixed(1)}M
            </div>
          </div>
        </div>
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

      {/* Campaign & Election */}
      {!gov.isPresident && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <button
            type="button"
            className="btn-secondary"
            data-testid="campaign-rally-btn"
            style={{ minHeight: 44, fontWeight: 700 }}
            onClick={handleRally}
          >
            📢 Hold Campaign Rally (₦{RALLY_COST.toLocaleString()} → +18% Votes)
          </button>
          <button
            type="button"
            className="btn-primary"
            data-testid="win-presidency-btn"
            style={{ minHeight: 44, fontWeight: 800 }}
            onClick={handleContest}
          >
            🗳️ Contest &amp; Win Presidency
          </button>
          <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>
            Requires 50% Approval ({gov.approval}%) or 180 ⭐ Clout ({econ.clout}).
          </div>
        </div>
      )}

      {/* Executive Controls */}
      {(gov.isPresident || econ.pillar === 'politician') && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>
            National Tax Rate Policy
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[5, 10, 15, 20].map((rate) => (
              <button
                key={rate}
                type="button"
                data-testid={`tax-rate-${rate}`}
                onClick={() => {
                  const r = government.setNationalTaxRate(rate);
                  setNotice(
                    r.ok
                      ? { ok: true, text: `National Tax Rate updated to ${r.taxRate}%.` }
                      : { ok: false, text: r.message },
                  );
                }}
                style={{
                  minHeight: 44,
                  borderRadius: 8,
                  border: gov.taxRate === rate ? '1px solid #00d67d' : '1px solid rgba(255,255,255,0.14)',
                  background: gov.taxRate === rate ? 'rgba(0, 214, 125, 0.2)' : 'rgba(255,255,255,0.04)',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: '0.76rem',
                  cursor: 'pointer',
                }}
              >
                {rate}%
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn-primary"
            data-testid="claim-treasury-btn"
            style={{ minHeight: 44, fontWeight: 800 }}
            onClick={() => {
              const r = government.claimTreasuryAllocation();
              setNotice(
                r.ok
                  ? { ok: true, text: `Claimed ₦${r.amount.toLocaleString()} Federal Allocation into Wallet!` }
                  : { ok: false, text: r.message },
              );
            }}
          >
            💰 Claim Federal Treasury Allocation (₦{TREASURY_ALLOCATION.toLocaleString()})
          </button>

          <button
            type="button"
            className="btn-secondary"
            data-testid="efcc-raid-btn"
            style={{ minHeight: 44, fontWeight: 700, borderColor: '#f87171', color: '#fca5a5' }}
            onClick={() => {
              const r = government.triggerEfccOperation('crackdown');
              setNotice(
                r.ok
                  ? { ok: true, text: `Capital Integrity Taskforce raid complete! Street Heat 0% · ₦${r.seized.toLocaleString()} recovered.` }
                  : { ok: false, text: r.message },
              );
            }}
          >
            🚨 Order Capital Integrity Taskforce Raid
          </button>
        </div>
      )}

      {/* President's Team (Cabinet) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>
          The President&apos;s Team (Federal Cabinet)
        </div>
        {gov.cabinet.map((c) => (
          <div
            key={c.roleId}
            style={{
              background: 'rgba(14, 21, 30, 0.85)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 10,
              padding: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <div>
                <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{c.title}</div>
                <div style={{ fontWeight: 700, fontSize: '0.78rem' }}>{c.assigneeName}</div>
              </div>
              {gov.isPresident && (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 44, padding: '4px 10px', fontSize: '0.7rem' }}
                  onClick={() => {
                    setEditingRole(editingRole === c.roleId ? null : c.roleId);
                    setAppointeeInput(c.assigneeName);
                  }}
                >
                  Appoint
                </button>
              )}
            </div>
            {editingRole === c.roleId && (
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="form-input"
                  value={appointeeInput}
                  onChange={(e) => setAppointeeInput(e.target.value)}
                  placeholder="Minister name"
                />
                <button
                  type="button"
                  className="btn-primary"
                  style={{ minHeight: 44, padding: '0 12px', fontSize: '0.72rem' }}
                  onClick={() => handleAppoint(c.roleId)}
                >
                  Save
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

