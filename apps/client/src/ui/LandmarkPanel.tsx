import React, { useState } from 'react';
import { useEconomy } from '../gameplay/demoEconomy';
import { executeLandmarkAction, landmarkActionsFor, type LandmarkPhoneApp } from '../gameplay/landmarkActions';
import { flagshipVenueById } from '../world/wuse2/wuse2Places';

interface Props {
  venueId: string;
  onClose: () => void;
  onOpenPhoneApp?: (app: LandmarkPhoneApp) => void;
}

export const LandmarkPanel: React.FC<Props> = ({ venueId, onClose, onOpenPhoneApp }) => {
  const econ = useEconomy();
  const venue = flagshipVenueById(venueId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!venue) return null;
  const actions = landmarkActionsFor(venue.id);

  return (
    <div
      className="pause-backdrop ui-interactive"
      role="dialog"
      aria-modal="true"
      aria-label={venue.name}
      onClick={onClose}
      data-testid="landmark-panel"
    >
      <div className="glass-panel pause-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: '1.6rem' }}>{venue.icon}</span>
          <div>
            <h2 className="pause-title" style={{ margin: 0 }}>{venue.name}</h2>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{venue.subtitle}</div>
          </div>
        </div>
        <p className="pause-note" style={{ margin: '6px 0 8px' }}>
          Wallet ₦{econ.balance.toLocaleString()} · {econ.clout} ⭐ Clout · {econ.streetHeat} 🔥 Heat
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {actions.map((a) => (
            <button
              key={a.id}
              type="button"
              className="btn-secondary pause-item"
              data-testid={`landmark-action-${a.id}`}
              style={{ textAlign: 'left', padding: '10px 12px' }}
              onClick={() => {
                const res = executeLandmarkAction(venue.id, a.id);
                setMsg({ ok: res.ok, text: res.message });
                if (res.openPhoneApp && onOpenPhoneApp) {
                  onClose();
                  onOpenPhoneApp(res.openPhoneApp);
                }
              }}
            >
              <div style={{ fontWeight: 700 }}>{a.label}</div>
              <div style={{ fontSize: '0.72rem', opacity: 0.78, marginTop: 2 }}>{a.description}</div>
            </button>
          ))}
        </div>

        {msg && (
          <div
            role="status"
            data-testid="landmark-status"
            style={{
              marginTop: 8,
              fontSize: '0.82rem',
              fontWeight: 600,
              color: msg.ok ? '#86efac' : '#fca5a5',
            }}
          >
            {msg.text}
          </div>
        )}

        <button type="button" className="btn-primary pause-item" onClick={onClose} style={{ marginTop: 8 }}>
          Close
        </button>
      </div>
    </div>
  );
};
