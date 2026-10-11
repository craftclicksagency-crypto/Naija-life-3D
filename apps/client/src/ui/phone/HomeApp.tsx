import React, { useState } from 'react';
import { HomeGuest } from '@naija-life/shared';

export const HomeApp: React.FC = () => {
  const [guests, setGuests] = useState<HomeGuest[]>([
    { id: 'g_01', guestName: 'Tunde_V', relationship: 'Friend', canEnter: true, isInsideNow: true },
    { id: 'g_02', guestName: 'Amina_Bello', relationship: 'Associate', canEnter: true, isInsideNow: false },
    { id: 'g_03', guestName: 'Citizen_Visitor_9', relationship: 'Visitor', canEnter: false, isInsideNow: false },
  ]);

  const [notification, setNotification] = useState('');

  const togglePermission = (id: string) => {
    setGuests((prev) =>
      prev.map((g) => {
        if (g.id === id) {
          const nextVal = !g.canEnter;
          return {
            ...g,
            canEnter: nextVal,
            isInsideNow: nextVal ? g.isInsideNow : false,
          };
        }
        return g;
      })
    );
  };

  const handleEvictAll = () => {
    setGuests((prev) =>
      prev.map((g) => ({ ...g, isInsideNow: false }))
    );
    setNotification('All current visitors safely moved to exterior building exit.');
    setTimeout(() => setNotification(''), 4000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '10px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wuse 2 Starter Residence</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Manage apartment permissions, guest list, and safe departures.
        </p>
      </div>

      {notification && (
        <div
          style={{
            background: 'rgba(0, 214, 125, 0.15)',
            border: '1px solid #00d67d',
            borderRadius: '8px',
            padding: '8px',
            fontSize: '0.72rem',
            color: '#00d67d',
            marginBottom: '10px',
            textAlign: 'center',
          }}
        >
          ✓ {notification}
        </div>
      )}

      {/* Apartment Status Card */}
      <div
        style={{
          background: 'rgba(255, 255, 255, 0.04)',
          border: '1px solid var(--color-border)',
          borderRadius: '12px',
          padding: '12px',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>Apt 4B, Aminu Kano Heights</div>
            <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>Status: Active Residential Lease</div>
          </div>
          <span className="naija-badge" style={{ fontSize: '0.66rem' }}>PRIVATE ROOM</span>
        </div>
        <div style={{ fontSize: '0.68rem', color: '#f5a623', marginTop: '6px' }}>
          Guests cannot access storage or spend funds. Revoking entry moves guests to the safe ground-floor exit.
        </div>
      </div>

      {/* Guest Permissions List */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontWeight: 700, fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
          Registered Guest Permissions
        </div>
        {guests.map((g) => (
          <div
            key={g.id}
            style={{
              background: 'rgba(0,0,0,0.3)',
              padding: '10px',
              borderRadius: '8px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.78rem' }}>{g.guestName}</div>
              <div style={{ fontSize: '0.66rem', color: 'var(--color-text-muted)' }}>
                {g.relationship} • {g.isInsideNow ? '🟢 Currently inside' : '⚪ Outside'}
              </div>
            </div>
            <button
              onClick={() => togglePermission(g.id)}
              className={g.canEnter ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '4px 10px', fontSize: '0.7rem' }}
            >
              {g.canEnter ? 'Access Granted' : 'Revoked'}
            </button>
          </div>
        ))}
      </div>

      {/* Emergency Evict All Button */}
      <div style={{ marginTop: '10px' }}>
        <button
          className="btn-danger"
          onClick={handleEvictAll}
          style={{ width: '100%', padding: '8px', fontSize: '0.74rem' }}
        >
          🚪 Safely Remove All Guests To Exit
        </button>
      </div>
    </div>
  );
};
