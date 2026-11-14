import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { autoDrive, drivingState } from '../gameplay/vehicleDriving';
import { useVehicleOccupancy, vehicleName } from '../gameplay/vehicleOccupancy';
import { recoverCar } from '../gameplay/carRecovery';
import { playerHorn } from '../gameplay/playerHorn';
import { naijaBeats, useNaijaBeats } from '../gameplay/naijaBeats';

/**
 * While you drive a car of the approved collection: speed (km/h, R when reversing), the controls, and
 * auto drive's status with Cancel (any steering or throttle also takes over): turning round, waiting
 * behind something, passing it. A car stuck against a kerb or a wall gets a hint, and an offer to move it
 * back onto the road nearby. Passengers see nothing here (the taxi panel shows the ride).
 */
export const DrivingHUD: React.FC<{ touch: boolean }> = ({ touch }) => {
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
  if (!occ) return null;
  const isDriving = Boolean(occ.driver && occ.drivable);
  const track = naijaBeats.currentTrack();
  const radioTop = isDriving ? 'calc(var(--safe-top) + var(--hud-top-height) + 84px)' : 'calc(var(--safe-top) + var(--hud-top-height) + 10px)';

  const radioPill = (
    <div
      className="glass-panel ui-interactive"
      data-testid="car-radio-bar"
      style={{
        position: 'absolute',
        left: 'calc(12px + env(safe-area-inset-left))',
        top: radioTop,
        zIndex: 25,
        padding: '4px 8px',
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        maxWidth: 'calc(100vw - 172px)',
        borderRadius: 999,
        border: '1px solid rgba(0, 214, 125, 0.35)',
      }}
    >
      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#86efac', whiteSpace: 'nowrap' }}>
        📻 {beats.isPlaying ? 'FM' : 'FM (Paused)'}
      </span>
      <span style={{ fontSize: '0.72rem', color: '#e2e8f0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: touch ? 64 : 140 }}>
        {track.title} — {track.artist}
      </span>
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

  if (!isDriving) return radioPill;

  const v = drivingState.speed;
  const kmh = Math.round(Math.abs(v) * 3.6);
  const a = autoDrive.status();
  const doing = a?.status === 'driving' ? (a.activity === 'turning' ? 'turning round' : a.activity === 'signal' ? 'waiting at a red light' : a.activity === 'waiting' ? 'waiting: the road ahead is blocked' : a.activity === 'passing' ? 'passing an obstruction' : null) : null;
  return (
    <>
    {radioPill}
    <div className="glass-panel ui-interactive" data-testid="driving-hud" role="status"
      style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: 'calc(var(--safe-top) + var(--hud-top-height) + 10px)', zIndex: 25, padding: '8px 14px', color: '#fff', display: 'flex', alignItems: 'center', gap: 14, maxWidth: 'calc(100vw - 24px)' }}>
      <div style={{ textAlign: 'center', minWidth: 64 }}>
        <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1 }} data-testid="driving-speed">{v < -0.3 ? 'R ' : ''}{kmh}</div>
        <div style={{ fontSize: 10, color: '#94a3b8', letterSpacing: '0.08em' }}>KM/H</div>
      </div>
      <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.35 }}>
        <div style={{ fontWeight: 700, color: '#fff' }}>{vehicleName(occ.type)}</div>
        {a && a.status === 'driving' ? (
          <span data-testid="auto-drive-status">Auto drive · {Math.round(a.progress * 100)}%{doing ? ` · ${doing}` : ''} · steer or brake to take over{a.note && a.progress < 0.15 ? <><br />{a.note}</> : null}</span>
        ) : a ? (
          <span data-testid="auto-drive-status">{a.message}</span>
        ) : drivingState.stuck || recovery ? (
          <span data-testid="stuck-hint">{recovery ?? (touch ? 'Stuck? Pull the stick down to reverse out.' : 'Stuck? Hold S to reverse out.')}</span>
        ) : touch ? (
          <span>Stick: up to drive, down to brake and reverse, left/right to steer</span>
        ) : (
          <span>W / S drive and brake (hold S to reverse) · A / D steer · H horn · E get out when stopped</span>
        )}
      </div>
      {drivingState.stuck && !a && <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 12px' }} onClick={() => { const r = recoverCar(); setRecovery(r.message); setTimeout(() => setRecovery(null), 4000); }} data-testid="recover-car">Move car back onto the road</button>}
      {a?.status === 'driving' && <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 12px' }} onClick={() => autoDrive.cancel()} data-testid="auto-drive-cancel">Cancel</button>}
    </div>
      {touch && (
        // touch screens: hold to sound the horn (beside the camera buttons, clear of the stick)
        <button type="button" aria-label="Horn (hold)" data-testid="horn-button" className="ui-interactive"
          onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); playerHorn.press(); }}
          onPointerUp={() => playerHorn.release()} onPointerCancel={() => playerHorn.release()} onContextMenu={(e) => e.preventDefault()}
          style={{ position: 'fixed', right: 'calc(16px + env(safe-area-inset-right))', bottom: 'calc(var(--horn-bottom, 118px) + env(safe-area-inset-bottom))', width: 60, height: 60, borderRadius: 30, border: '2px solid rgba(255,255,255,0.35)', background: 'rgba(15,23,42,0.78)', color: '#fff', fontWeight: 800, fontSize: 12, touchAction: 'none', userSelect: 'none' }}>
          📯<br />HORN
        </button>
      )}
    </>
  );
};
