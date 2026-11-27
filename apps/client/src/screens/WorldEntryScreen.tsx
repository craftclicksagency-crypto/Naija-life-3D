import React, { useRef, useSyncExternalStore } from 'react';
import { useProgress } from '@react-three/drei';
import { streetLayout, subscribeStreetLayout } from '../world/streetlife/physics';
import { CHARACTER_ASSETS } from '../character/config/characterAssets';
import { districtById } from '@naija-life/shared';
import { LocationPicker } from '../ui/TravelUI';

interface WorldEntryScreenProps {
  citizenName: string;
  onEnterWorld: () => void;
  onLeaveWorld: () => void;
  /** Clears the failed asset and loads it again. */
  onRetry: () => void;
  retryCount: number;
  /** Location system (world registry): chosen location, its readiness, and a saved game to continue. */
  location?: string;
  onSelectLocation?: (id: string) => void;
  locationReady?: boolean;
  saved?: { location: string; savedAt: number } | null;
  onContinue?: () => void;
}

const CHARACTER_URL = CHARACTER_ASSETS.politician_agbada.glbUrl ?? '';

/**
 * Enter World: real loading state (character model download/decode progress from the
 * three.js loading manager, street geometry + collision readiness), error and retry.
 * There is no server in this build; the connection line says so.
 */
export const WorldEntryScreen: React.FC<WorldEntryScreenProps> = ({ citizenName, onEnterWorld, onLeaveWorld, onRetry, retryCount, location = 'abuja-estate', onSelectLocation, locationReady = true, saved = null, onContinue }) => {
  const { active, progress, errors, item } = useProgress();
  const estateReady = useSyncExternalStore(subscribeStreetLayout, () => streetLayout !== null, () => false);
  const isEstate = location === 'abuja-estate';
  const streetReady = isEstate ? estateReady : locationReady;
  const district = districtById(location);
  const savedName = saved ? districtById(saved.location)?.displayName ?? saved.location : null;

  // Errors raised since the last Retry (failures before this screen opened still count).
  const baseline = useRef({ count: 0, retry: retryCount });
  if (baseline.current.retry !== retryCount) baseline.current = { count: errors.length, retry: retryCount };
  const recentErrors = errors.slice(baseline.current.count);
  const failed = recentErrors.length > 0;

  const characterDone = !active && !failed;
  const characterPct = characterDone ? 100 : Math.round(progress);
  const overall = Math.round((characterPct + (streetReady ? 100 : 0)) / 2);
  const ready = characterDone && streetReady;

  return (
    <div className="fullscreen-screen">
      <div className="glass-panel" style={{ width: '100%', maxWidth: '560px', padding: '22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="naija-badge">{district?.displayName ?? 'Abuja Estate'}</span>
            <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>● Single-player · saved on this device</span>
          </div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 800, color: '#fff', marginTop: '6px' }}>
            Enter World
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Welcome, <b>{citizenName}</b>. {isEstate ? 'Explore Abuja Estate on foot, or follow the guided walk from the HUD.' : 'Explore the streets of Wuse II on foot or by taxi.'}
          </p>
        </div>

        {onSelectLocation && <LocationPicker current={location} onPick={onSelectLocation} compact showPlanned={false} />}
        {isEstate && <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid rgba(0,214,125,0.4)' }}>
          <div style={{ height: 110, position: 'relative' }}>
            <img src="/references/ref_wuse2_street.jpg" alt="Wuse 2 street" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(9,13,18,0.92), transparent 60%)' }} />
            <div style={{ position: 'absolute', left: 12, bottom: 8 }}>
              <div style={{ fontWeight: 800, color: '#fff' }}>Abuja Estate</div>
              <div style={{ fontSize: '0.72rem', color: '#00d67d' }}>Sidewalks, road, parking apron and shop arcades</div>
            </div>
          </div>
        </div>}

        <div style={{ background: 'rgba(0,0,0,0.35)', padding: '12px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: 6 }} aria-live="polite">
          <LoadRow label="Character model" done={characterDone} failed={failed} detail={failed ? 'failed' : `${characterPct}%`} />
          <LoadRow label={isEstate ? 'Street geometry & collision' : `${district?.displayName ?? 'World'} geometry & collision`} done={streetReady} failed={false} detail={streetReady ? 'ready' : 'building…'} />
          <div style={{ width: '100%', height: 6, background: 'rgba(255,255,255,0.1)', borderRadius: 3, overflow: 'hidden', marginTop: 4 }}>
            <div style={{ width: `${failed ? 100 : overall}%`, height: '100%', background: failed ? '#ef4444' : 'linear-gradient(90deg, #008751, #00d67d)', transition: 'width 0.2s' }} />
          </div>
          {active && item && !failed && <div style={{ fontSize: '0.66rem', color: '#8e9ea9', wordBreak: 'break-all' }}>Loading {item}</div>}
        </div>

        {failed && (
          <div role="alert" style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: 8, padding: '10px 12px', fontSize: '0.78rem', color: '#fecaca' }}>
            Couldn't load {recentErrors.includes(CHARACTER_URL) ? 'the character model' : 'a game asset'} ({recentErrors[recentErrors.length - 1]}).
            Check your connection and retry.
          </div>
        )}

        {saved && onContinue && (
          <button type="button" className="btn-secondary" onClick={onContinue} style={{ minHeight: 40 }} data-testid="continue-saved">
            ▶ Continue saved game ({savedName}, {new Date(saved.savedAt).toLocaleString()})
          </button>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn-secondary" onClick={onLeaveWorld} style={{ flex: 1, minHeight: 44 }}>
            ← Main menu
          </button>
          {failed ? (
            <button type="button" className="btn-primary" onClick={onRetry} style={{ flex: 2, minHeight: 44 }}>
              ↻ Retry
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={onEnterWorld}
              disabled={!ready}
              style={{ flex: 2, minHeight: 44, opacity: ready ? 1 : 0.6 }}
            >
              {ready ? 'Enter World →' : `Loading… ${overall}%`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const LoadRow: React.FC<{ label: string; done: boolean; failed: boolean; detail: string }> = ({ label, done, failed, detail }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
    <span style={{ color: '#cbd5e1' }}>
      {failed ? '✕' : done ? '✓' : '…'} {label}
    </span>
    <span style={{ color: failed ? '#f87171' : done ? '#00d67d' : '#8e9ea9', fontWeight: 700 }}>{detail}</span>
  </div>
);
