import React from 'react';
import { NIGERIAN_STATES } from '@naija-life/shared';

/**
 * Travel app: interstate travel between Nigerian states (statesRegistry). Only the FCT has content,
 * so every other state is listed as coming soon and nothing is charged. Moving around Abuja is the
 * Locations app.
 */
export const TravelApp: React.FC<{ onOpenLocations: () => void }> = ({ onOpenLocations }) => {
  const current = NIGERIAN_STATES.find((s) => s.status === 'current')!;
  const others = NIGERIAN_STATES.filter((s) => s.status !== 'current');
  return (
    <div data-testid="travel-app">
      <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#fff' }}>✈️ Travel</h3>
      <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 10 }}>Interstate travel across Nigeria</div>

      <div style={{ background: 'rgba(0,214,125,0.1)', border: '1px solid rgba(0,214,125,0.4)', borderRadius: 12, padding: 10, marginBottom: 12 }}>
        <div style={{ fontSize: '0.66rem', color: '#00d67d', fontWeight: 800 }}>YOU ARE IN</div>
        <div style={{ fontWeight: 800, color: '#fff' }}>{current.name}</div>
        <div style={{ fontSize: '0.7rem', color: '#cbd5e1', margin: '2px 0 8px' }}>{current.note}</div>
        <button type="button" onClick={onOpenLocations} style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(0,214,125,0.5)', background: 'rgba(0,214,125,0.12)', color: '#e5e7eb', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' }}>
          📍 Open Locations
        </button>
      </div>

      <div style={{ fontSize: '0.7rem', color: '#00d67d', fontWeight: 800, letterSpacing: '0.06em', marginBottom: 4 }}>OTHER STATES</div>
      <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginBottom: 8 }}>
        More states are coming soon. When a state opens, you'll see the fare before you pay.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }} data-testid="travel-states">
        {others.map((s) => (
          <div key={s.id} aria-disabled="true" style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ fontSize: '0.76rem', color: '#cbd5e1', fontWeight: 600 }}>{s.name}</div>
            <div style={{ fontSize: '0.6rem', color: '#94a3b8' }}>Coming soon</div>
          </div>
        ))}
      </div>
    </div>
  );
};
