import { useEffect, useState, useSyncExternalStore } from 'react';
import { createTaxiPreview } from './taxiPreview';
import './taxiAuthority.css';

const naira = (value: number) => '₦' + value.toLocaleString('en-NG');

export function TaxiAuthorityScreen() {
  const [client] = useState(() => createTaxiPreview(fetch, Number(import.meta.env.VITE_TAXI_PREVIEW_PORT ?? 18787)));
  const state = useSyncExternalStore(client.subscribe, client.snapshot);
  const { ride, estimate, busy, connected, registered, balance, error } = state;
  const motion = ride?.motion;
  const [trail, setTrail] = useState<Array<{ x: number; z: number }>>([]);

  useEffect(() => {
    if (!ride) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void client.refresh();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [client, ride?.id]);

  useEffect(() => { setTrail([]); }, [ride?.id]);
  useEffect(() => {
    if (!motion) return;
    setTrail(points => [...points.slice(-39), { x: motion.x, z: motion.z }]);
  }, [motion?.revision, motion?.vehicleId]);

  return (
    <main className="taxi-preview">
      <section>
        <header>
          <strong>NAIJA LIFE / TAXI</strong>
          <span>{connected ? 'Local server' : 'Disconnected'}</span>
        </header>
        <h1>Estate → Wuse II</h1>
        <p>Development only · Simulated account · No charge or boarding</p>
        <div className="taxi-tracker">
          <svg viewBox="0 0 320 150" role="img" aria-label="Live taxi position and recent path in Abuja coordinates">
            <defs>
              <pattern id="taxi-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M20 0H0V20" stroke="#294344" fill="none" />
              </pattern>
            </defs>
            <rect width="320" height="150" fill="url(#taxi-grid)" />
            {motion ? <>
              <polyline fill="none" stroke="#52dea4" strokeWidth="2.5" strokeLinecap="round"
                points={trail.map(p => [160 + p.x - motion.x, 75 + p.z - motion.z].join(',')).join(' ')} />
              <g transform={'translate(160 75) rotate(' + (-motion.yaw * 180 / Math.PI) + ')'}>
                <circle r="17" fill="#edb52c" opacity=".18" />
                <path d="M0 11L-8 -7L0 -4L8 -7Z" fill="#ffd463" />
              </g>
              <text x="12" y="138">20 m / square</text>
            </> : <text x="160" y="78" textAnchor="middle">Waiting for server position</text>}
          </svg>
        </div>
        <dl>
          <div><dt>Ride</dt><dd>{ride?.phase ?? (estimate ? 'Quoted' : 'Not dispatched')}</dd></div>
          <div><dt>Test balance</dt><dd>{balance === null ? '—' : naira(balance)}</dd></div>
          {estimate && <>
            <div><dt>Fare estimate only</dt><dd>{naira(estimate.fare)}</dd></div>
            <div><dt>Route</dt><dd>{(estimate.routeM / 1000).toFixed(1)} km · {estimate.minutes} min</dd></div>
          </>}
          {motion && <>
            <div><dt>{motion.model} · {motion.leg}</dt><dd>{(motion.speed * 3.6).toFixed(1)} km/h</dd></div>
            <div><dt>Revision</dt><dd>{motion.revision}</dd></div>
            <div><dt>Abuja X / Z</dt><dd>{motion.x.toFixed(1)} / {motion.z.toFixed(1)}</dd></div>
          </>}
        </dl>
        {error && <p role="alert">{error}</p>}
        <div className="taxi-actions">
          {!connected ? (
            <button disabled={busy} onClick={client.connect}>{registered ? 'Sign in & resume' : 'Create test account'}</button>
          ) : <>
            {ride ? (
              <button disabled={busy || ride.phase === 'paid'} onClick={client.cancel}>Cancel pickup</button>
            ) : balance === null ? (
              <button disabled={busy} onClick={client.refresh}>Check active ride</button>
            ) : estimate ? (
              <button disabled={busy} onClick={client.dispatch}>Dispatch test taxi · No charge</button>
            ) : (
              <button disabled={busy} onClick={client.quote}>Get fare estimate</button>
            )}
            <button className="secondary" disabled={busy} onClick={client.disconnect}>Sign out</button>
          </>}
        </div>
        <p>Sign out and back in to test recovery. Reloading forgets this test account.</p>
      </section>
    </main>
  );
}
