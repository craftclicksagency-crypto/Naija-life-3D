import React, { useState } from 'react';

export const MessagesApp: React.FC = () => {
  const [messages] = useState([
    {
      id: 'm1',
      sender: "Mama Chidi's Provisions",
      snippet: "I have a parcel that needs delivering. Open Jobs on your phone when you're ready for your first shift.",
      time: '14:20',
      unread: true,
    },
    {
      id: 'm2',
      sender: 'Tunde_V',
      snippet: 'How far! Will see you at the Skyview Lounge sundowner later.',
      time: '13:45',
      unread: false,
    },
    {
      id: 'm3',
      sender: 'Abuja City Administration',
      snippet: 'Welcome to Abuja. Look out for your neighbours and enjoy the city.',
      time: '12:00',
      unread: false,
    },
  ]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '10px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Private Messages</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Direct messages follow recipient privacy settings.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, overflowY: 'auto' }}>
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              background: m.unread ? 'rgba(0, 135, 81, 0.14)' : 'rgba(255, 255, 255, 0.04)',
              border: m.unread ? '1px solid #00d67d' : '1px solid var(--color-border)',
              borderRadius: '10px',
              padding: '10px',
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
              <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>{m.sender}</span>
              <span style={{ fontSize: '0.66rem', color: 'var(--color-text-muted)' }}>{m.time}</span>
            </div>
            <p style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>{m.snippet}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
