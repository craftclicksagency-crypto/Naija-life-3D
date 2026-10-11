import React, { useState } from 'react';
import { ModerationCase } from '@naija-life/shared';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({ isOpen, onClose }) => {
  const [cases, setCases] = useState<ModerationCase[]>([
    {
      id: 'case_101',
      reporterName: 'Amina_Bello',
      targetUser: 'Citizen_Troll_04',
      category: 'Harassment',
      description: 'Repeated unwanted nearby chat spam and blocking transit doorway.',
      timestamp: 'Today, 14:10 FCT',
      status: 'Open',
    },
    {
      id: 'case_102',
      reporterName: 'System_Audit',
      targetUser: 'Test_Bot_99',
      category: 'Economy Exploit',
      description: 'Suspicious rapid reward claim attempts flagged by rate limiter.',
      timestamp: 'Today, 13:30 FCT',
      status: 'Open',
    },
  ]);

  const [activeCase, setActiveCase] = useState<ModerationCase | null>(cases[0]);
  const [actionNotice, setActionNotice] = useState('');

  if (!isOpen) return null;

  const handleApplyAction = (action: string) => {
    if (!activeCase) return;
    setCases((prev) =>
      prev.map((c) => (c.id === activeCase.id ? { ...c, status: 'Reviewed' } : c))
    );
    setActionNotice(`Applied "${action}" to ${activeCase.targetUser}. Recorded in audit log.`);
    setTimeout(() => setActionNotice(''), 4000);
  };

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(640px, calc(100vw - 32px))',
        maxHeight: '85vh',
        padding: '24px',
        zIndex: 85,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="adult-badge" style={{ background: 'rgba(245, 166, 35, 0.2)', color: '#f5a623', borderColor: '#f5a623' }}>
              🛡️ Moderation Console
            </span>
            <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
              Developer 2 Audit System
            </span>
          </div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', marginTop: '2px' }}>
            Incident Reports & Platform Integrity
          </h3>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#8e9ea9', fontSize: '1.2rem', cursor: 'pointer' }}
        >
          ✕
        </button>
      </div>

      {actionNotice && (
        <div
          style={{
            background: 'rgba(0, 214, 125, 0.2)',
            border: '1px solid #00d67d',
            borderRadius: '8px',
            padding: '8px 12px',
            fontSize: '0.74rem',
            color: '#00d67d',
            marginBottom: '10px',
          }}
        >
          ✓ {actionNotice}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) minmax(260px, 1.4fr)', gap: '14px', flex: 1, overflow: 'hidden' }}>
        {/* Cases List */}
        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--color-text-muted)' }}>
            Reported Cases ({cases.length})
          </div>
          {cases.map((c) => (
            <div
              key={c.id}
              onClick={() => setActiveCase(c)}
              style={{
                background: activeCase?.id === c.id ? 'rgba(0, 135, 81, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                border: activeCase?.id === c.id ? '1px solid #00d67d' : '1px solid var(--color-border)',
                borderRadius: '8px',
                padding: '8px 10px',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: '0.76rem', color: '#fff' }}>{c.targetUser}</span>
                <span
                  style={{
                    fontSize: '0.64rem',
                    color: c.status === 'Open' ? '#ff6b6b' : '#00d67d',
                    fontWeight: 700,
                  }}
                >
                  {c.status}
                </span>
              </div>
              <div style={{ fontSize: '0.68rem', color: '#f5a623' }}>{c.category}</div>
              <div style={{ fontSize: '0.64rem', color: 'var(--color-text-muted)' }}>{c.timestamp}</div>
            </div>
          ))}
        </div>

        {/* Case Detail */}
        {activeCase ? (
          <div style={{ background: 'rgba(0,0,0,0.3)', padding: '14px', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Incident Case #{activeCase.id}</div>
              <h4 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
                Target: {activeCase.targetUser}
              </h4>
              <div style={{ fontSize: '0.72rem', color: '#00d67d' }}>Reporter: {activeCase.reporterName}</div>
            </div>

            <div style={{ fontSize: '0.75rem', color: '#cbd5e1', background: 'rgba(255,255,255,0.03)', padding: '8px', borderRadius: '6px' }}>
              <b>Statement:</b> {activeCase.description}
            </div>

            <div style={{ fontSize: '0.68rem', color: '#f5a623' }}>
              ⚠️ Administrative actions are logged for audit compliance. No political-role access.
            </div>

            {/* Moderation Actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: 'auto' }}>
              <button
                className="btn-danger"
                onClick={() => handleApplyAction('Formal Warning Issued')}
                style={{ padding: '6px', fontSize: '0.74rem' }}
              >
                ⚠️ Issue Formal Warning
              </button>
              <button
                className="btn-danger"
                onClick={() => handleApplyAction('Mute 24h Applied')}
                style={{ padding: '6px', fontSize: '0.74rem' }}
              >
                🔇 Mute Nearby & Direct Chat (24h)
              </button>
              <button
                className="btn-secondary"
                onClick={() => handleApplyAction('Case Dismissed')}
                style={{ padding: '6px', fontSize: '0.74rem' }}
              >
                Dismiss Case (No Violation)
              </button>
            </div>
          </div>
        ) : (
          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.78rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            Select a case to inspect
          </div>
        )}
      </div>
    </div>
  );
};
