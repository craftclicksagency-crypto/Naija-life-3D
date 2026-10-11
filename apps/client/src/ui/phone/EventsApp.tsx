import React, { useState } from 'react';
import { SocietyEvent } from '@naija-life/shared';

export const EventsApp: React.FC = () => {
  const [events, setEvents] = useState<SocietyEvent[]>([
    {
      id: 'event_rooftop_01',
      title: 'Wuse 2 Rooftop Sundowner Mixer',
      venue: 'Skyview Lounge, Adetokunbo Ademola',
      dateTime: 'Tonight at 19:30 FCT',
      description: 'Adults-only social evening with Afrobeats DJ, fictional drink vouchers, and networking.',
      isPrivate: false,
      capacity: 40,
      rsvps: 18,
      admissionFee: 0,
      isUserRsvpd: false,
    },
    {
      id: 'event_art_02',
      title: 'Abuja Contemporary Art & Fashion Showcase',
      venue: 'Aminu Kano Cultural Hub',
      dateTime: 'Saturday 16:00 FCT',
      description: 'Private exhibition featuring Nigerian textiles, sculpture, and design dialogue.',
      isPrivate: true,
      capacity: 25,
      rsvps: 14,
      admissionFee: 0,
      isUserRsvpd: true,
    },
  ]);

  const toggleRsvp = (eventId: string) => {
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id === eventId) {
          const nextRsvpd = !ev.isUserRsvpd;
          return {
            ...ev,
            isUserRsvpd: nextRsvpd,
            rsvps: nextRsvpd ? ev.rsvps + 1 : ev.rsvps - 1,
          };
        }
        return ev;
      })
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '10px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Abuja Society Gatherings</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          RSVP to social, cultural, and evening events in Wuse 2.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1, overflowY: 'auto' }}>
        {events.map((ev) => (
          <div
            key={ev.id}
            style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: ev.isUserRsvpd ? '1px solid #00d67d' : '1px solid var(--color-border)',
              borderRadius: '12px',
              padding: '12px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{ev.title}</div>
                <div style={{ fontSize: '0.7rem', color: '#f5a623' }}>📍 {ev.venue}</div>
                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>⏰ {ev.dateTime}</div>
              </div>
              <span
                style={{
                  background: ev.isPrivate ? 'rgba(245, 166, 35, 0.2)' : 'rgba(0, 135, 81, 0.2)',
                  color: ev.isPrivate ? '#f5a623' : '#00d67d',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                }}
              >
                {ev.isPrivate ? 'INVITE ONLY' : 'PUBLIC'}
              </span>
            </div>

            <p style={{ fontSize: '0.72rem', color: '#cbd5e1', margin: '8px 0' }}>
              {ev.description}
            </p>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                Attending: <b>{ev.rsvps}</b> / {ev.capacity}
              </span>
              <button
                className={ev.isUserRsvpd ? 'btn-danger' : 'btn-primary'}
                onClick={() => toggleRsvp(ev.id)}
                style={{ padding: '6px 12px', fontSize: '0.72rem' }}
              >
                {ev.isUserRsvpd ? 'Cancel RSVP' : 'Confirm RSVP (Free)'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
