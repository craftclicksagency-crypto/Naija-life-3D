import React, { useState } from 'react';

interface PlayerCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPlayerName?: string;
  onSendTransferPrompt: (recipientName: string) => void;
}

export const PlayerCardModal: React.FC<PlayerCardModalProps> = ({
  isOpen,
  onClose,
  targetPlayerName = 'Mama_Chidi_Vendor',
  onSendTransferPrompt,
}) => {
  const [friendStatus, setFriendStatus] = useState<'none' | 'sent' | 'friends'>('none');
  const [isBlocked, setIsBlocked] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('Griefing');
  const [reportSuccess, setReportSuccess] = useState(false);

  if (!isOpen) return null;

  const handleFriendAction = () => {
    if (friendStatus === 'none') {
      setFriendStatus('sent');
      setTimeout(() => setFriendStatus('friends'), 1500);
    }
  };

  const handleReport = (e: React.FormEvent) => {
    e.preventDefault();
    setReportSuccess(true);
    setTimeout(() => {
      setShowReportForm(false);
      setReportSuccess(false);
    }, 2000);
  };

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(420px, calc(100vw - 32px))',
        padding: '24px',
        zIndex: 80,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              background: '#008751',
              border: '2px solid #00d67d',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.4rem',
            }}
          >
            👤
          </div>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fff' }}>{targetPlayerName}</h3>
            <span style={{ fontSize: '0.72rem', color: '#00d67d' }}>Wuse 2 Merchant / Citizen</span>
          </div>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#8e9ea9', fontSize: '1.2rem', cursor: 'pointer' }}
        >
          ✕
        </button>
      </div>

      {!showReportForm ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ background: 'rgba(0,0,0,0.3)', padding: '10px 12px', borderRadius: '8px', fontSize: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>Status:</span>
              <span style={{ color: '#00d67d' }}>Active Citizen (In District)</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>Reputation:</span>
              <span>Trusted Commercial Vendor (98)</span>
            </div>
          </div>

          {/* Social Actions */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
            <button
              className="btn-primary"
              onClick={() => {
                onClose();
                onSendTransferPrompt(targetPlayerName);
              }}
              style={{ fontSize: '0.76rem' }}
            >
              💳 Send ₦ Transfer
            </button>

            <button
              className="btn-secondary"
              onClick={handleFriendAction}
              style={{ fontSize: '0.76rem' }}
            >
              {friendStatus === 'none' ? '➕ Add Friend' : friendStatus === 'sent' ? '⏳ Request Sent' : '✓ Friends'}
            </button>
          </div>

          <button
            className="btn-secondary"
            onClick={() => alert(`Invited ${targetPlayerName} to visit your starter residence!`)}
            style={{ fontSize: '0.76rem' }}
          >
            🏠 Invite to Apartment
          </button>

          {/* Moderation Controls: Block / Report */}
          <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '10px', display: 'flex', gap: '8px' }}>
            <button
              className="btn-danger"
              onClick={() => setIsBlocked((b) => !b)}
              style={{ flex: 1, padding: '6px', fontSize: '0.72rem' }}
            >
              {isBlocked ? '✓ Unblock' : '🚫 Mute / Block'}
            </button>
            <button
              className="btn-danger"
              onClick={() => setShowReportForm(true)}
              style={{ flex: 1, padding: '6px', fontSize: '0.72rem' }}
            >
              ⚠️ Report User
            </button>
          </div>
        </div>
      ) : (
        /* Report Form */
        <form onSubmit={handleReport} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#ff6b6b' }}>
            Report {targetPlayerName}
          </div>
          {reportSuccess ? (
            <div style={{ color: '#00d67d', fontSize: '0.78rem', padding: '10px', textAlign: 'center' }}>
              ✓ Case submitted to Developer 2 prototype audit queue.
            </div>
          ) : (
            <>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '2px' }}>
                  Violation Category
                </label>
                <select
                  className="form-input"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                >
                  <option value="Harassment">Harassment / Unwanted DMs</option>
                  <option value="Griefing">Movement Obstruction / Griefing</option>
                  <option value="Economy Exploit">Exploit Attempt</option>
                  <option value="Impersonation">Identity Impersonation</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowReportForm(false)}
                  style={{ flex: 1, padding: '6px', fontSize: '0.74rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-danger"
                  style={{ flex: 1, padding: '6px', fontSize: '0.74rem' }}
                >
                  Submit Report
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
};
