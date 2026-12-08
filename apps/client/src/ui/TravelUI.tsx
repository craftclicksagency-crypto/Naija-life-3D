import React from 'react';
import { DISTRICTS, type DistrictDef } from '@naija-life/shared';
import { getLoadedWorld } from '../world/worldLoaders';

/**
 * Location picker (pause menu "Travel" and the entry screen) and the loading transition. Lists
 * every registry district: playable ones can be chosen; planned ones are shown as future areas.
 * Travel is a loading transition: the districts are not connected seamlessly yet.
 */
export const LocationPicker: React.FC<{ current: string | null; onPick: (id: string) => void; compact?: boolean; showPlanned?: boolean }> = ({ current, onPick, compact = false, showPlanned = true }) => {
  const playable = DISTRICTS.filter((d) => d.status === 'playable' && d.entry);
  const planned = DISTRICTS.filter((d) => d.status === 'planned');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="location-picker">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {playable.map((d) => (
          <button key={d.id} type="button" className={d.id === current ? 'btn-primary' : 'btn-secondary'} aria-pressed={d.id === current} onClick={() => onPick(d.id)} style={{ flex: '1 1 140px', minHeight: 44, textAlign: compact ? 'center' : 'left', padding: '6px 10px' }} data-location={d.id}>
            <div style={{ fontWeight: 800 }}>{d.displayName}</div>
            {!compact && <div style={{ fontSize: '0.68rem', opacity: 0.85 }}>{label(d)}</div>}
          </button>
        ))}
      </div>
      {showPlanned && !compact && (
        <div style={{ fontSize: '0.66rem', color: '#8e9ea9' }}>
          Planned Abuja districts (not built yet): {planned.map((d) => d.displayName).join(', ')}.
        </div>
      )}
    </div>
  );
};
const label = (d: DistrictDef) => (d.world === 'abuja-estate' ? 'Your neighbourhood (made for the game)' : `Real streets of Abuja${d.coverage.kind === 'sample' ? ' · part of the district' : ''}`);

export const TravelOverlay: React.FC<{ to: string | null; road?: boolean }> = ({ to, road = false }) => {
  // Road transitions and already-preloaded districts enter directly with zero loading screen.
  if (!to || road || to === 'abuja-estate' || getLoadedWorld(to)) return null;
  const d = DISTRICTS.find((x) => x.id === to);
  return (
    <div className="fullscreen-screen" style={{ zIndex: 60, background: 'rgba(9,13,18,0.92)' }} role="status" aria-live="polite" data-testid="travel-overlay">
      <div className="glass-panel" style={{ padding: 22, textAlign: 'center' }}>
        <div style={{ fontWeight: 800, color: '#fff', fontSize: '1.1rem' }}>Travelling to {d?.displayName ?? to}…</div>
        <div style={{ fontSize: '0.75rem', color: '#8e9ea9', marginTop: 6 }}>Loading the location</div>
      </div>
    </div>
  );
};
