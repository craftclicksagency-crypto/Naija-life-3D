import React, { useState } from 'react';
import { placeById } from '@naija-life/shared';
import { placeMenus, runService } from '../gameplay/services';
import { useEconomy } from '../gameplay/demoEconomy';

/**
 * Service menu of a place (interaction framework, level 2): the place's service kinds, their
 * actions and prices, run through the shared gameplay stores. Generic places say so (no business
 * names; evidence level shown).
 */
export const ServicePanel: React.FC<{ placeId: string; onClose: () => void; onTravel: (districtId: string) => void }> = ({ placeId, onClose, onTravel }) => {
  const econ = useEconomy();
  const place = placeById(placeId);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!place) return null;
  const menus = placeMenus(placeId);
  return (
    <div className="pause-backdrop ui-interactive" role="dialog" aria-modal="true" aria-label={place.name ?? 'Service'} onClick={onClose} data-testid="service-panel">
      <div className="glass-panel pause-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <h2 className="pause-title">{place.name}</h2>
        <p className="pause-note">Wallet ₦{econ.balance.toLocaleString()}</p>
        {menus.map((m) => (
          <div key={m.kind} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontWeight: 700, color: '#e5e7eb' }}>{m.title}</div>
            {!m.available && <div className="pause-note">{m.note}</div>}
            {m.available && m.note && <div className="pause-note">{m.note}</div>}
            {m.actions.map((a) => (
              <button key={a.id} type="button" className="btn-secondary pause-item" onClick={() => {
                const r = runService(placeId, m.kind, a.id);
                setMsg({ ok: r.ok, text: r.message });
                if (r.ok && r.travelTo) onTravel(r.travelTo);
              }}>
                {a.label}{a.price != null ? ` — ₦${a.price.toLocaleString()}` : ''}
              </button>
            ))}
          </div>
        ))}
        {msg && <div role="status" style={{ fontSize: '0.8rem', color: msg.ok ? '#86efac' : '#fca5a5' }}>{msg.text}</div>}
        <button type="button" className="btn-primary pause-item" onClick={onClose}>Close</button>
      </div>
    </div>
  );
};
