import React, { useEffect, useState } from 'react';
import { worldToGeo } from '@naija-life/shared';
import { TAXI_PICKUP_MS, taxiService, useTaxi } from '../../gameplay/localTransport';
import { taxiDriver } from '../../gameplay/taxiDriver';
import { taxiCar } from '../../gameplay/taxiCar';
import { aiDrive } from '../../gameplay/vehicleDriving';
import { useVehicleOccupancy, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { boarding } from '../../gameplay/boarding';
import { useEconomy } from '../../gameplay/demoEconomy';

/**
 * Ride status in the HUD (the game's own ride-hailing service, "Ride": not a real company). With a visible
 * car it names the car, its in-game plate and the (fictional) driver, tracks the car to the pickup, says when to
 * get in, shows the ride, and ends with a receipt (fare, wallet, transaction).
 * Taxi status in the HUD: on its way (cancel for free) → here (walk to it, get in and pay) → the ride →
 * arrived (get out). With a visible taxi the ride is driven in the world; without one it is shown as a
 * journey screen along the planned route. Failures and refunds are explained.
 */
export const TaxiPanel: React.FC = () => {
  const s = useTaxi();
  const occ = useVehicleOccupancy();
  const inTaxi = occ?.instanceId === 'taxi';
  const econ = useEconomy();
  const [, force] = useState(0);
  useEffect(() => { if (!s) return; const t = setInterval(() => force((n) => n + 1), 250); return () => clearInterval(t); }, [s]);
  // finished trips close themselves after a moment
  useEffect(() => { if (!s || !['arrived', 'cancelled'].includes(s.trip.phase) || inTaxi) return; const t = setTimeout(() => taxiService.dismiss(), 4000); return () => clearTimeout(t); }, [s, inTaxi]);
  if (!s) return null;
  const { trip } = s;
  const fare = `₦${trip.quote.fare.toLocaleString()}`;
  const who = s.ride ? `${s.ride.model} · ${s.ride.plate} · driver ${s.ride.driver}` : null;
  const tx = econ.transactions.find((t) => t.id === `taxi:${trip.id}`);
  if (trip.phase === 'riding' && s.driven) {
    const a = aiDrive.status('taxi');
    const gettingIn = boarding.entering() || !a || a.status !== 'driving' && a.length - a.s > 3 && !taxiCar.exitAllowed();
    const left = a && !gettingIn ? Math.max(0, Math.round(a.length - a.s)) : null;
    return (
      <div className="glass-panel ui-interactive" role="status" data-testid="taxi-riding" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 'var(--taxi-panel-bottom)', zIndex: 30, width: 'min(380px, calc(100vw - 24px))', padding: 12, color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 26 }}>🚗</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800 }}>{gettingIn ? 'Getting in…' : `On the way to ${trip.destination.label}`}</div>
            <div style={{ fontSize: 13, color: '#cbd5e1' }}>{gettingIn ? `To ${trip.destination.label}` : left != null ? `${left >= 1000 ? (left / 1000).toFixed(1) + ' km' : left + ' m'} to go` : 'Driving'} · paid {fare}</div>
            {who && <div style={{ fontSize: 12, color: '#94a3b8' }} data-testid="ride-identity">{who}</div>}
          </div>
        </div>
      </div>
    );
  }
  if (trip.phase === 'riding') {
    const f = Math.min(1, (Date.now() - s.startedAt) / s.rideMs);
    return <RideScreen points={s.route.points} progress={f} label={trip.destination.label} minutes={trip.quote.minutes} />;
  }
  const here = taxiService.taxiHere();
  const wait = Math.max(0, Math.ceil((TAXI_PICKUP_MS - (Date.now() - s.startedAt)) / 1000));
  const away = s.vehicle ? taxiDriver.distanceToPickup() : null;
  const atDoor = s.vehicle ? taxiService.atTaxiDoor() : true;
  return (
    <div className="glass-panel ui-interactive" role="status" data-testid="taxi-panel"
      style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 'var(--taxi-panel-bottom)', zIndex: 30, width: 'min(380px, calc(100vw - 24px))', padding: 12, color: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 26 }}>🚗</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800 }}>{trip.phase === 'requested' ? (here ? 'Your ride is here' : 'Your ride is on its way') : trip.phase === 'arrived' ? 'Arrived' : trip.phase === 'cancelled' ? 'Ride cancelled' : trip.phase === 'refunded' ? 'Ride refunded' : trip.phase === 'failed' ? "Ride couldn't be booked" : 'Ride'}</div>
          <div style={{ fontSize: 13, color: '#cbd5e1' }}>
            {trip.phase === 'requested' ? `To ${trip.destination.label} · ${fare}${here ? (s.vehicle && !atDoor ? ' · walk to the car to get in' : ' · get in at a passenger door') : s.vehicle ? (away != null ? ` · ${away} m away` : '') : ` · arriving in ${wait} s`}` : trip.message.replace(/taxi/gi, 'ride')}
          </div>
          {who && trip.phase === 'requested' && <div style={{ fontSize: 12, color: '#94a3b8' }} data-testid="ride-identity">{who}</div>}
          {trip.phase === 'arrived' && tx && <div style={{ fontSize: 12, color: '#94a3b8' }} data-testid="ride-receipt">Trip complete · paid {fare} once · wallet ₦{econ.balance.toLocaleString()} · receipt {tx.id.replace(/^taxi:tx_taxi_/, 'RIDE-').toUpperCase()}</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {trip.phase === 'requested' && (
          <>
            <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} disabled={!here || !atDoor} onClick={() => taxiService.board()} data-testid="taxi-board">{here ? (atDoor ? `Get in · pay ${fare}` : 'Walk to the car') : 'Waiting…'}</button>
            <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 14px' }} onClick={() => taxiService.cancel()} data-testid="taxi-cancel">Cancel</button>
          </>
        )}
        {inTaxi && taxiCar.exitAllowed() && <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} onClick={() => vehicleOccupancy.exit()} data-testid="taxi-exit">Get out</button>}
        {!inTaxi && ['failed', 'refunded', 'arrived', 'cancelled'].includes(trip.phase) && <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => taxiService.dismiss()}>OK</button>}
      </div>
    </div>
  );
};

/** The ride: the route drawn north-up with the taxi's progress. */
const RideScreen: React.FC<{ points: [number, number][]; progress: number; label: string; minutes: number }> = ({ points, progress, label, minutes }) => {
  const g = points.map(([x, z]) => worldToGeo(x, z));
  const lons = g.map((p) => p.lon), lats = g.map((p) => p.lat);
  const x0 = Math.min(...lons), x1 = Math.max(...lons), y0 = Math.min(...lats), y1 = Math.max(...lats);
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const W = 300, H = 200, pad = 16;
  const s = Math.min((W - 2 * pad) / Math.max(1e-6, (x1 - x0) * k), (H - 2 * pad) / Math.max(1e-6, y1 - y0));
  const P = (p: { lon: number; lat: number }) => [pad + (p.lon - x0) * k * s + (W - 2 * pad - (x1 - x0) * k * s) / 2, H - pad - (p.lat - y0) * s - (H - 2 * pad - (y1 - y0) * s) / 2];
  // position along the route
  let total = 0; const seg: number[] = [];
  for (let i = 1; i < points.length; i++) { const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); seg.push(d); total += d; }
  let t = progress * total, i = 0;
  while (i < seg.length - 1 && t > seg[i]) { t -= seg[i]; i++; }
  const a = points[i], b = points[i + 1] ?? a, f = seg[i] ? t / seg[i] : 0;
  const car = P(worldToGeo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f));
  return (
    <div className="ui-interactive" role="status" data-testid="taxi-ride" style={{ position: 'fixed', inset: 0, zIndex: 85, background: 'rgba(6,10,14,0.92)', display: 'grid', placeItems: 'center', color: '#fff' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: '#94a3b8', letterSpacing: '0.08em', fontWeight: 700 }}>RIDE</div>
        <div style={{ fontSize: 20, fontWeight: 800, margin: '4px 0 10px' }}>On the way to {label}</div>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#1f2a24', borderRadius: 14 }}>
          <path d={g.map((p, j) => `${j ? 'L' : 'M'}${P(p)[0].toFixed(1)},${P(p)[1].toFixed(1)}`).join('')} fill="none" stroke="#3b82f6" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={P(g[g.length - 1])[0]} cy={P(g[g.length - 1])[1]} r={6} fill="#ef4444" stroke="#fff" strokeWidth={2} />
          <circle cx={car[0]} cy={car[1]} r={7} fill="#facc15" stroke="#111" strokeWidth={2} />
        </svg>
        <div style={{ marginTop: 10, fontSize: 14, color: '#cbd5e1' }}>About {minutes} min · {Math.round(progress * 100)}%</div>
        <div style={{ height: 6, width: W, background: 'rgba(255,255,255,0.12)', borderRadius: 3, margin: '8px auto 0' }}>
          <div style={{ height: 6, width: `${progress * 100}%`, background: '#facc15', borderRadius: 3 }} />
        </div>
      </div>
    </div>
  );
};
