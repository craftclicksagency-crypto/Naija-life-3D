import React, { useRef, useSyncExternalStore } from 'react';
import { useProgress } from '@react-three/drei';
import { streetLayout, subscribeStreetLayout } from '../world/streetlife/physics';
import { CHARACTER_ASSETS } from '../character/config/characterAssets';
import { districtById, playableDistricts } from '@naija-life/shared';
import './arrival.css';

interface WorldEntryScreenProps {
  citizenName: string;
  onEnterWorld: () => void;
  onLeaveWorld: () => void;
  /** Clears the failed asset and loads it again. */
  onRetry: () => void;
  retryCount: number;
  /** Chosen starting district and its readiness. */
  location?: string;
  onSelectLocation?: (id: string) => void;
  locationReady?: boolean;
}

const CHARACTER_URL = CHARACTER_ASSETS.politician_agbada.glbUrl ?? '';

/**
 * Enter World: real loading state (character model download/decode progress from the
 * three.js loading manager, street geometry + collision readiness), error and retry.
 * There is no server in this build; the connection line says so.
 */
export const WorldEntryScreen: React.FC<WorldEntryScreenProps> = ({ citizenName, onEnterWorld, onLeaveWorld, onRetry, retryCount, location = 'abuja-estate', onSelectLocation, locationReady = true }) => {
  const { active, progress, errors } = useProgress();
  const estateReady = useSyncExternalStore(subscribeStreetLayout, () => streetLayout !== null, () => false);
  const isEstate = location === 'abuja-estate';
  const streetReady = locationReady && (!isEstate || estateReady);
  const district = districtById(location);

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
    <main className="arrival enter-city">
      <section className="arrival-hero" style={{backgroundImage: 'url(/references/' + location + '.webp)'}}>
        <div className="arrival-brand"><i /> ABUJA, NIGERIA</div>
        <h1>{district?.displayName}</h1>
        <p>{isEstate ? 'Quiet streets, local shops and a guided walk.' : 'City streets, market stalls and busy taxi ranks.'}</p>
      </section>
      <section className="arrival-sheet">
        <div className="arrival-body">
          <small className="arrival-eyebrow">WELCOME, {citizenName}</small>
          <h2>Choose your district</h2>
          {onSelectLocation && <div className="district-options" data-testid="location-picker">
            {playableDistricts().filter(d => d.entry).map(d =>
              <button type="button" key={d.id} data-location={d.id} aria-pressed={d.id === location} onClick={() => onSelectLocation(d.id)}>
                <img src={'/references/' + d.id + '.webp'} alt="" />
                <b>{d.displayName}</b>
              </button>
            )}
          </div>}
          <div className="arrival-progress" role="status">
            <span>{failed ? 'Loading stopped' : ready ? 'Ready to explore' : streetReady ? 'Loading character' : 'Preparing streets'}</span>
            <b>{failed ? '' : overall + '%'}</b>
            <progress value={overall} max={100} aria-label="Loading progress" />
          </div>
          {failed && <p role="alert">Could not load {recentErrors.includes(CHARACTER_URL) ? 'your character' : 'the city'}. Please try again.</p>}
        </div>
        <footer>
          <button className="arrival-back" onClick={onLeaveWorld}>Main menu</button>
          {failed ? <button className="arrival-go" onClick={onRetry}>Retry</button> :
            <button className="arrival-go" onClick={onEnterWorld} disabled={!ready}>
              {ready ? 'Enter World' : 'Loading...'} <span aria-hidden="true">&#8594;</span>
            </button>}
        </footer>
      </section>
    </main>
  );
};
