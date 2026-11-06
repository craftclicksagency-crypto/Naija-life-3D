import React, { useState } from 'react';
import { taxiService, useTaxi } from '../../gameplay/localTransport';
import { taxiDriver } from '../../gameplay/taxiDriver';

/**
 * Rides: the game's own ride-hailing service (not a real company). Choose where to go (the map opens on that
 * place with its route, fare and time, and "Request" sends a car); while a ride is booked it shows the car, its
 * in-game plate, the (fictional) driver, how far away it is, and the ride's progress. Paying, cancelling and
 * refunds are the trip rules (gameplay/taxiTrip.ts): charged once when you get in, free to cancel before.
 */
export const RidesApp: React.FC<{ onOpenMap: (query?: string) => void }> = ({ onOpenMap }) => {
  const s = useTaxi();
  const [q, setQ] = useState('');
  const box: React.CSSProperties = { background: 'rgba(255,255,255,0.06)', borderRadius: 10, padding: 10, marginBottom: 10, fontSize: '0.8rem', color: '#e2e8f0' };
  const active = s && ['requested', 'boarded', 'riding'].includes(s.trip.phase);
  const away = s ? taxiDriver.distanceToPickup() : null;
  return (
    <div data-testid="rides-app" style={{ color: '#fff' }}>
      <div style={{ fontWeight: 800, fontSize: '1rem', marginBottom: 8 }}>🚗 Rides</div>
      {active && s ? (
        <div style={box} data-testid="rides-status">
          <div style={{ fontWeight: 700 }}>{s.trip.phase === 'requested' ? (taxiService.taxiHere() ? 'Your ride is here' : 'Your ride is on its way') : 'On your ride'} · to {s.trip.destination.label}</div>
          {s.ride && <div style={{ color: '#94a3b8', marginTop: 4 }}>{s.ride.model} · {s.ride.plate} · driver {s.ride.driver}</div>}
          <div style={{ marginTop: 4 }}>₦{s.trip.quote.fare.toLocaleString()}{s.trip.phase === 'requested' ? (away != null ? ` · ${away} m away` : '') + ' · you pay when you get in' : ' · paid'}</div>
          {s.trip.phase === 'requested' && <button type="button" className="btn-secondary" style={{ marginTop: 8, minHeight: 40, width: '100%' }} onClick={() => taxiService.cancel()} data-testid="rides-cancel">Cancel (free)</button>}
        </div>
      ) : (
        <>
          <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) onOpenMap(q.trim()); }} style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Where to?" aria-label="Where to?" data-testid="rides-search"
              style={{ flex: 1, minHeight: 40, borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(0,0,0,0.3)', color: '#fff', padding: '0 10px' }} />
            <button type="submit" className="btn-primary" style={{ minHeight: 40, padding: '0 12px' }} data-testid="rides-go">Go</button>
          </form>
          <div style={box}>Pick a place: the map shows the route, the fare and the time. Choose <b>Ride</b> to request a car. A driver picks you up at the kerb nearby.</div>
        </>
      )}
      <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>In-game service. Drivers, names and plates are fictional.</div>
    </div>
  );
};
