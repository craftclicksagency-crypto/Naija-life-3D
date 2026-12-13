import { useEffect, useState } from 'react';
import { districtById } from '@naija-life/shared';
import { currentRouteStep, testRoute, useTestRoute } from '../world/streetlife/testRoute';
import { greetNeighbour, nearestNeighbour } from '../gameplay/streetNpcs';
import { localPlayerMotion } from '../engine/playerMotion';

interface Props {
  location: string;
  paused: boolean;
  pause: (v: boolean) => void;
  travel: (to: string) => void;
  leave: () => void;
  reset: () => void;
}

// Only local activities are mounted in this mode. No chat, phone or account forms.
export function FamilyHud({ location, paused, pause, travel, leave, reset }: Props) {
  const route = useTestRoute();
  const step = currentRouteStep(route);
  const [near, setNear] = useState<string | null>(null);
  const [met, setMet] = useState<Set<string>>(() => new Set());
  const estate = location === 'abuja-estate';
  useEffect(() => {
    const timer = setInterval(() => {
      const { x, z } = localPlayerMotion.position;
      setNear(nearestNeighbour(location, x, z));
    }, 250);
    return () => clearInterval(timer);
  }, [location]);
  function greet() {
    const { x, z } = localPlayerMotion.position;
    if (near && greetNeighbour(location, near, x, z)) setMet(old => new Set([...old, near]));
  }
  return <div className="family-hud">
    <div>
      <strong>{districtById(location)?.displayName}</strong>
      <span>{step ? step.title + (route.distance == null ? '' : ' · ' + Math.round(route.distance) + ' m') :
        route.active ? 'Walk complete!' : met.size >= 3 ? 'Neighbourhood star!' : 'Greet three neighbours · ' + met.size + '/3'}</span>
    </div>
    {near && <button onClick={greet}>{met.has(near) ? 'Wave to ' : 'Greet '}{near}</button>}
    <button onClick={() => pause(true)}>Menu</button>
    {paused && <section role="dialog" aria-label="Pause menu">
      <button onClick={() => pause(false)}>Resume</button>
      {estate && <button onClick={() => { if (route.active) testRoute.stop(); else testRoute.start(); pause(false); }}>
        {route.active ? 'End walk' : 'Start guided walk'}
      </button>}
      <button onClick={() => travel(estate ? 'wuse-2' : 'abuja-estate')}>Visit {estate ? 'Wuse II' : 'Abuja Estate'}</button>
      <button onClick={() => { reset(); pause(false); }}>Return to start</button>
      <button onClick={leave}>Save and leave</button>
    </section>}
  </div>;
}
