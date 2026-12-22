import React, { useRef, useSyncExternalStore } from 'react';
import { useProgress } from '@react-three/drei';
import { streetLayout, subscribeStreetLayout } from '../world/streetlife/physics';
import { CHARACTER_ASSETS } from '../character/config/characterAssets';
import { districtById } from '@naija-life/shared';
import { COMMUNITY_NAME, COMMUNITY_TILES } from '../world/community/communityPlan';
import { tileStore } from '../world/wuse2/tiles/tileStore';
import './arrival.css';

interface WorldEntryScreenProps {
  citizenName: string;
  onEnterWorld: () => void;
  onLeaveWorld: () => void;
  /** Clears the failed asset and loads it again. */
  onRetry: () => void;
  retryCount: number;
  /** Where the player starts, and its readiness. */
  location?: string;
  /** The player starts in New Dawn Community (every new game). */
  community?: boolean;
  locationReady?: boolean;
}

const CHARACTER_URL = CHARACTER_ASSETS.politician_agbada.glbUrl ?? '';

/**
 * Enter World: real loading state (character model download/decode progress from the
 * three.js loading manager, street geometry + collision readiness), error and retry.
 * There is no server in this build; the connection line says so.
 */
export const WorldEntryScreen: React.FC<WorldEntryScreenProps> = ({ citizenName, onEnterWorld, onLeaveWorld, onRetry, retryCount, location = 'abuja-estate', community = false, locationReady = true }) => {
  const { active, progress, errors } = useProgress();
  const estateReady = useSyncExternalStore(subscribeStreetLayout, () => streetLayout !== null, () => false);
  const isEstate = location === 'abuja-estate';
  // the community stands on two map sections: nobody enters before their ground is there
  const groundReady = useSyncExternalStore(tileStore.subscribe, () => COMMUNITY_TILES.every((id) => tileStore.has(id)), () => false);
  const streetReady = locationReady && (!isEstate || estateReady) && (!community || groundReady);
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
      <section className="arrival-hero" style={{backgroundImage: 'url(/references/' + (community ? 'new-dawn' : location) + '.webp)'}}>
        <div className="arrival-brand"><i /> ABUJA, NIGERIA</div>
        <h1>{community ? COMMUNITY_NAME : district?.displayName}</h1>
        <p>{community ? 'A small neighbourhood outside the city, where everybody knows everybody.' : isEstate ? 'Quiet streets, local shops and a guided walk.' : 'City streets, market stalls and busy taxi ranks.'}</p>
      </section>
      <section className="arrival-sheet">
        <div className="arrival-body">
          <small className="arrival-eyebrow">WELCOME, {citizenName}</small>
          <h2>Your story starts here</h2>
          <p>You have a small room, ₦25,000 and a phone. Mama Chidi is looking for a parcel runner. Start there.</p>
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
