import React from 'react';
import { ALL_ITEMS, SELF_ID, storageCount, useEconomy } from '../../gameplay/demoEconomy';
import { PENDING_ACTIVITIES } from '../../world/buildings/starterHome';

/** The player's starter home: where it is, ownership, lights and what's in storage (local demo). */
export const HomeApp: React.FC = () => {
  const econ = useEconomy();
  const home = econ.home;
  const owned = home.ownerId === SELF_ID;
  const stored = ALL_ITEMS.filter((i) => (home.storage[i.id] ?? 0) > 0);
  const used = storageCount(econ);

  const card: React.CSSProperties = { background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 4 };
  const label: React.CSSProperties = { fontSize: '0.64rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.78rem', gap: 8, overflowY: 'auto' }}>
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>My Home</h3>
        <p style={{ fontSize: '0.66rem', color: '#f5a623' }}>Local demo · ownership and storage live on this device and reset when the page reloads</p>
      </div>

      <div style={card}>
        <span style={label}>Address</span>
        <strong>{home.address}</strong>
        <span style={{ color: '#cbd5e1' }}>
          Starter bungalow on the west side of the street. From the start point, walk about 6 m ahead along the
          west sidewalk: the open gate with the <b>No. 12</b> plaque is on your left. The 🏠 icon marks it on the minimap.
        </span>
      </div>

      <div style={card}>
        <span style={label}>Ownership</span>
        <span>{owned ? '✓ Yours: free starter home (demo grant, no rent or payment)' : 'Not owned'}</span>
        <span style={label}>Lights</span>
        <span>{home.lightsOn ? '💡 On' : 'Off'} · switch by the front door</span>
        <span style={label}>Rooms</span>
        <span>Living area, kitchen, bedroom, bathroom</span>
      </div>

      <div style={card}>
        <span style={label}>
          Storage cupboard (bedroom) · {used} / {home.storageCapacity}
        </span>
        {stored.length === 0 && <span style={{ color: 'var(--color-text-muted)' }}>Empty. Store food and drink from your Bag at the cupboard.</span>}
        {stored.map((i) => (
          <span key={i.id}>
            {i.emoji} {i.name} × {home.storage[i.id]}
          </span>
        ))}
      </div>

      <div style={card}>
        <span style={label}>Not available yet</span>
        {PENDING_ACTIVITIES.map((a) => (
          <span key={a.id} style={{ color: 'var(--color-text-muted)' }}>
            {a.label}: pending ({a.reason})
          </span>
        ))}
        <span style={{ color: 'var(--color-text-muted)' }}>Guests and visitors: pending multiplayer.</span>
      </div>
    </div>
  );
};
