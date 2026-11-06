import React, { useMemo, useState } from 'react';
import type { Destination } from '@naija-life/shared';
import { carMinutes, journeyOptions, startCarJourney, startWalk, taxiService, useTaxi } from '../../gameplay/localTransport';
import { useAbujaNetwork } from '../../world/link/networkStore';
import { useEconomy } from '../../gameplay/demoEconomy';

/**
 * How to get to a reachable destination: walk (route guidance), taxi (fare first, paid on boarding)
 * or My Car (drive yourself / auto drive, once the player owns a car whose model is installed).
 */
export const JourneyPanel: React.FC<{ dest: Destination; onStarted: () => void }> = ({ dest, onStarted }) => {
  const network = useAbujaNetwork();
  const o = useMemo(() => (network ? journeyOptions(dest) : null), [dest, network]);
  const econ = useEconomy();
  const trip = useTaxi();
  const [carMode, setCarMode] = useState(false);
  const [carMsg, setCarMsg] = useState<string | null>(null);
  if (!network) return <div style={note}>Finding routes…</div>;
  if (!o) return <div style={note}>Directions aren't available for this place right now.</div>;
  const busy = !!trip && ['requested', 'boarded', 'riding'].includes(trip.trip.phase);
  const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
  return (
    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="journey-options">
      <Option icon="🚶" title="Walk" testid="journey-walk"
        detail={o.walk.ok ? `${km(o.walk.route.length)} · about ${o.walk.minutes} min` : o.walk.reason}
        action={o.walk.ok ? 'Start' : null} onAction={() => { startWalk(o); onStarted(); }} />
      <Option icon="🚗" title="Ride" testid="journey-taxi"
        detail={o.taxi.ok ? `₦${o.taxi.fare.toLocaleString()} · about ${o.taxi.minutes} min ride${econ.balance < o.taxi.fare ? ` · you have ₦${econ.balance.toLocaleString()}` : ''}` : o.taxi.reason}
        action={o.taxi.ok && !busy ? (econ.balance >= o.taxi.fare ? `Request · ₦${o.taxi.fare.toLocaleString()}` : null) : null}
        hint={o.taxi.ok && econ.balance < o.taxi.fare ? "You don't have enough money for this ride." : busy ? 'You already have a ride booked.' : o.taxi.ok ? "You'll pay when you get in. Cancel for free before that." : undefined}
        onAction={() => { taxiService.request(o); onStarted(); }} />
      <Option icon="🚗" title="My Car" testid="journey-car"
        detail={o.car.ok ? `${o.car.vehicle.name} · about ${o.taxi.ok ? carMinutes(o.taxi.route.length) : '—'} min` : o.car.message}
        action={o.car.ok ? 'Choose' : null} onAction={() => setCarMode(true)} />
      {carMode && o.car.ok && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => { const r = startCarJourney(o, 'self'); setCarMsg(r.message); if (r.ok) onStarted(); }}>Drive myself</button>
          <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => { const r = startCarJourney(o, 'auto'); setCarMsg(r.message); if (r.ok) onStarted(); }}>Auto drive</button>
        </div>
      )}
      {carMsg && <div role="status" style={note}>{carMsg}</div>}
    </div>
  );
};

const note: React.CSSProperties = { fontSize: 13, color: '#cbd5e1', marginTop: 8 };
const Option: React.FC<{ icon: string; title: string; detail: string; action: string | null; onAction: () => void; hint?: string; testid: string }> = ({ icon, title, detail, action, onAction, hint, testid }) => (
  <div data-testid={testid} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', opacity: action ? 1 : 0.7 }}>
    <span style={{ fontSize: 22 }}>{icon}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontWeight: 700, fontSize: 14 }}>{title}</div>
      <div style={{ fontSize: 12, color: '#cbd5e1' }}>{detail}</div>
      {hint && <div style={{ fontSize: 11, color: '#94a3b8' }}>{hint}</div>}
    </div>
    {action && <button type="button" className="btn-primary" style={{ minHeight: 44, padding: '0 14px', whiteSpace: 'nowrap' }} onClick={onAction}>{action}</button>}
  </div>
);
