import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { taxiService, useTaxi } from '../../gameplay/localTransport';
import { taxiDriver } from '../../gameplay/taxiDriver';
import { taxiCar } from '../../gameplay/taxiCar';
import { useVehicleOccupancy, vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { useEconomy } from '../../gameplay/demoEconomy';

/**
 * Ride status in the HUD (the game's own ride-hailing service, "Ride": not a real company). With a visible
 * car it names the car, its in-game plate and the (fictional) driver, tracks the car to the pickup, says when to
 * get in, shows the ride, and ends with a receipt (fare, wallet, transaction).
 * Taxi status in the HUD: finding a driver → on its way (cancel for free) → here (walk to it, get in and pay) →
 * the ride, driven in the world → arrived (get out). If no driver can come, the booking is cancelled free of
 * charge; there is no ride without a car. Failures and refunds are explained.
 */
/**
 * How far up the panel must sit to clear the interaction buttons. The dock grows upwards with each prompt (on a
 * narrow phone two or three of them reach past the fixed offset), so the panel is kept above its top edge.
 */
function useClearOfDock(): [React.RefObject<HTMLDivElement | null>, string] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [lift, setLift] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current, box = el?.offsetParent?.getBoundingClientRect();
    const dock = document.querySelector('.interact-dock');
    const top = dock && dock.childElementCount ? dock.getBoundingClientRect().top : null;
    const next = box && top !== null ? Math.max(0, Math.round(box.bottom - top + 8)) : 0;
    if (next !== lift) setLift(next);
  });
  return [ref, lift ? `max(var(--taxi-panel-bottom), ${lift}px)` : 'var(--taxi-panel-bottom)'];
}

export const TaxiPanel: React.FC = () => {
  const s = useTaxi();
  const occ = useVehicleOccupancy();
  const inTaxi = occ?.instanceId === 'taxi';
  const econ = useEconomy();
  const [panelRef, panelBottom] = useClearOfDock();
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
    // owner, 22 Dec 2026: no ride card (the map shows the way); a button to skip to the destination instead
    const skippable = taxiDriver.canSkip();
    if (taxiDriver.skipping()) return <div data-testid="taxi-riding" className="taxi-skip-fade" aria-live="polite" style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'rgba(4,8,12,0.88)', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 800 }}>Arriving at {trip.destination.label}…</div>;
    if (!skippable) return <div data-testid="taxi-riding" style={{ display: 'none' }} />;
    return (
      <div className="ui-interactive" ref={panelRef} data-testid="taxi-riding" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: panelBottom, zIndex: 30 }}>
        <button type="button" className="btn-primary" style={{ minHeight: 46, padding: '0 20px', borderRadius: 999 }} onClick={() => taxiDriver.skip()} data-testid="taxi-skip">Skip ride ⏭</button>
      </div>
    );
  }
  const here = taxiService.taxiHere();
  const away = s.vehicle ? taxiDriver.distanceToPickup() : null;
  const atDoor = s.vehicle ? taxiService.atTaxiDoor() : true;
  const walkingThere = taxiService.walkingToTaxi();
  return (
    <div className="glass-panel ui-interactive" role="status" ref={panelRef} data-testid="taxi-panel"
      style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: panelBottom, zIndex: 30, width: 'min(380px, calc(100vw - 24px))', padding: 12, color: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 26 }}>🚗</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800 }}>{trip.phase === 'requested' ? (here ? 'Your ride is here' : s.vehicle ? 'Your ride is on its way' : 'Finding a driver…') : trip.phase === 'arrived' ? 'Arrived' : trip.phase === 'cancelled' ? 'Ride cancelled' : trip.phase === 'refunded' ? 'Ride refunded' : trip.phase === 'failed' ? "Ride couldn't be booked" : 'Ride'}</div>
          <div style={{ fontSize: 13, color: '#cbd5e1' }}>
            {trip.phase === 'requested' ? `To ${trip.destination.label} · ${fare}${here ? (s.vehicle && !atDoor ? ' · tap below to walk to the car and get in' : ' · get in at a passenger door') : s.vehicle ? (away != null ? ` · ${away} m away` : '') : ' · looking for a driver nearby'}` : trip.message.replace(/taxi/gi, 'ride')}
          </div>
          {who && trip.phase === 'requested' && <div style={{ fontSize: 12, color: '#94a3b8' }} data-testid="ride-identity">{who}</div>}
          {trip.phase === 'arrived' && tx && <div style={{ fontSize: 12, color: '#94a3b8' }} data-testid="ride-receipt">Trip complete · paid {fare} once · wallet ₦{econ.balance.toLocaleString()} · receipt {tx.id.replace(/^taxi:tx_taxi_/, 'RIDE-').toUpperCase()}</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        {trip.phase === 'requested' && (
          <>
            <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} disabled={!here || walkingThere} onClick={() => (atDoor ? taxiService.board() : taxiService.walkAndBoard())} data-testid="taxi-board">{!here ? 'Waiting…' : atDoor ? `Get in · pay ${fare}` : walkingThere ? 'Walking to the car…' : `Walk to the car · get in · ${fare}`}</button>
            <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 14px' }} onClick={() => taxiService.cancel()} data-testid="taxi-cancel">Cancel</button>
          </>
        )}
        {inTaxi && taxiCar.exitAllowed() && <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} onClick={() => vehicleOccupancy.exit()} data-testid="taxi-exit">Get out</button>}
        {!inTaxi && ['failed', 'refunded', 'arrived', 'cancelled'].includes(trip.phase) && <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => taxiService.dismiss()}>OK</button>}
      </div>
    </div>
  );
};
