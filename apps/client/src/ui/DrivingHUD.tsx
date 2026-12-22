import { BUS_KEY } from '../gameplay/busService';
import { useBodyClass } from './useBodyClass';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { autoDrive, drivingState } from '../gameplay/vehicleDriving';
import { useVehicleOccupancy } from '../gameplay/vehicleOccupancy';
import { recoverCar } from '../gameplay/carRecovery';
import { playerHorn } from '../gameplay/playerHorn';
import { naijaBeats, useNaijaBeats } from '../gameplay/naijaBeats';

/**
 * While you drive a car of the approved collection: the radio (wheel, pedals and speed: DrivingControls.tsx) and
 * auto drive's status with Cancel (any steering or throttle also takes over): turning round, waiting
 * behind something, passing it. A car stuck against a kerb or a wall gets a hint, and an offer to move it
 * back onto the road nearby. Passengers see nothing here (the taxi panel shows the ride).
 */
export const DrivingHUD = React.memo(function DrivingHUD({ touch }: { touch: boolean }) {
  const occ = useVehicleOccupancy();
  const beats = useNaijaBeats();
  useSyncExternalStore(autoDrive.subscribe, autoDrive.version, autoDrive.version);
  const [, tick] = useState(0);
  const [recovery, setRecovery] = useState<string | null>(null);
  useEffect(() => { if (!occ?.driver || !occ.drivable) return; const t = setInterval(() => tick((n) => n + 1), 150); return () => clearInterval(t); }, [occ]);
  // the horn: held H (keyboard)
  useEffect(() => {
    if (!occ?.driver) return;
    const down = (e: KeyboardEvent) => { if (e.code === 'KeyH' && !e.repeat && !(e.target instanceof HTMLInputElement)) playerHorn.press(); };
    const up = (e: KeyboardEvent) => { if (e.code === 'KeyH') playerHorn.release(); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); playerHorn.release(); };
  }, [occ?.driver]);
  useBodyClass('has-vehicle-controls', !!occ && occ.instanceId !== BUS_KEY);
  if (!occ || occ.instanceId === BUS_KEY) return null;
  const isDriving = Boolean(occ.driver && occ.drivable);
  const track = naijaBeats.currentTrack();

  const radioPill = (
    <div
      className="glass-panel ui-interactive"
      data-testid="car-radio-bar"
      style={{
        padding: isDriving ? '3px' : '4px 8px',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        maxWidth: '100%',
        borderRadius: 999,
        border: '1px solid rgba(0, 214, 125, 0.35)',
      }}
    >
      {!isDriving && <>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#86efac', whiteSpace: 'nowrap' }}>
        📻 {beats.isPlaying ? 'FM' : 'FM (Paused)'}
      </span>
      <span style={{ fontSize: '0.72rem', color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: touch ? 64 : 140 }}>
        {track.title} — {track.artist}
      </span>
      </>}
      <button
        type="button"
        className="btn-secondary"
        aria-label={beats.isPlaying ? 'Pause Car Radio' : 'Play Car Radio'}
        style={{ minHeight: 44, minWidth: 44, padding: '0 8px', borderRadius: 999, fontSize: '0.82rem' }}
        onClick={() => naijaBeats.toggleRadioPlay()}
      >
        ⏯
      </button>
      <button
        type="button"
        className="btn-secondary"
        aria-label="Next Car Radio Track"
        style={{ minHeight: 44, minWidth: 44, padding: '0 8px', borderRadius: 999, fontSize: '0.82rem' }}
        onClick={() => naijaBeats.nextRadioTrack()}
      >
        ⏭
      </button>
    </div>
  );

  if (!isDriving) return <div className="hud-vehicle-controls">{radioPill}</div>;

  const a = autoDrive.status();
  const doing = a?.status === 'driving' ? (a.activity === 'turning' ? 'turning round' : a.activity === 'signal' ? 'waiting at a red light' : a.activity === 'waiting' ? 'waiting: the road ahead is blocked' : a.activity === 'backing' ? 'backing up to make room' : a.activity === 'passing' ? 'passing an obstruction' : null) : null;
  return (
    <div className="hud-vehicle-controls">
    {(a || drivingState.stuck || recovery) && <div className="glass-panel ui-interactive" data-testid="driving-status" role="status"
      style={{ padding: '7px 10px', borderRadius: 16, color: '#fff', display: 'flex', alignItems: 'center', gap: 14, maxWidth: '100%', flexWrap: 'wrap' }}>
      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.35, maxWidth: 170 }}>
        {a && a.status === 'driving' ? (
          <span data-testid="auto-drive-status">Auto drive · {Math.round(a.progress * 100)}%{doing ? ` · ${doing}` : ''} · steer or brake to take over{a.note && a.progress < 0.15 ? <><br />{a.note}</> : null}</span>
        ) : a ? (
          <span data-testid="auto-drive-status">{a.message}</span>
        ) : drivingState.stuck || recovery ? (
          <span data-testid="stuck-hint">{recovery ?? (touch ? 'Stuck? Hold the brake pedal to reverse out.' : 'Stuck? Hold S to reverse out.')}</span>
        ) : null}
      </div>
      {drivingState.stuck && !a && <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 12px' }} onClick={() => { const r = recoverCar(); setRecovery(r.message); setTimeout(() => setRecovery(null), 4000); }} data-testid="recover-car">Recover car</button>}
      {a?.status === 'driving' && <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 12px' }} onClick={() => autoDrive.cancel()} data-testid="auto-drive-cancel">Cancel</button>}
    </div>}
    {!a && !drivingState.stuck && !recovery && radioPill}
    </div>
  );
});
