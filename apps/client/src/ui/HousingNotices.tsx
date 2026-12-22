import React, { useEffect, useRef, useState } from 'react';
import { sky } from '../engine/sky/sky';
import { uiSound } from '../engine/audio/uiSound';
import { economy, neighboursOf, useEconomy } from '../gameplay/demoEconomy';
import { HOMES, gameMinute, neighbourDef, type RentEvent } from '../gameplay/housing';
import { NEIGHBOUR_ROOMS } from '../world/community/slumRoomPlan';

/**
 * Homes on the game clock: rent falls due by the game week and new neighbours move in (gameplay/housing.ts). Runs
 * while the world is open (the clock stands still otherwise). Rent news shows for a few seconds; a new neighbour's
 * "Be friends?" stays until it is answered, and the answer is saved with the game.
 */
type Notice = { id: number; ok: boolean; text: string };

const rentText = (e: RentEvent): Notice['text'] => {
  const name = HOMES[e.homeId].name;
  if (e.kind === 'paid') return `🏠 Rent paid: ₦${e.amount.toLocaleString()} for ${name}, paid up to day ${e.through}.`;
  if (e.kind === 'overdue') return `⚠️ Rent due for ${name}: ₦${e.amount.toLocaleString()}. Pay within ${e.daysLeft} game day${e.daysLeft === 1 ? '' : 's'} or you will be moved out.`;
  return `🚪 You were moved out of ${name} for unpaid rent. What you kept there is in your Bag.`;
};

export const roomName = (room: number) => `Room ${NEIGHBOUR_ROOMS[room]?.number ?? room + 1}`;

/** `enabled`: false while a menu covers the game (the neighbour's card waits). */
export const HousingNotices: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const econ = useEconomy();
  const [notices, setNotices] = useState<Notice[]>([]);
  const seq = useRef(0);

  // the clock runs only while the world is drawn, so this mounts with the game's HUD. It also runs when the saved
  // game changes (a save loaded after the HUD), so a loaded game is brought up to date at once; a rent warning is
  // shown once a game day, the rest only happen once.
  useEffect(() => {
    const push = (ok: boolean, text: string) => {
      const id = ++seq.current;
      setNotices((n) => [...n.slice(-2), { id, ok, text }]);
      uiSound.play(ok ? 'notice' : 'err');
      setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), 7000);
    };
    let warnedDay = -1, busy = false;
    const tick = () => {
      if (busy) return;
      busy = true;
      try {
        const now = sky.now();
        const r = economy.housingTick(now.day);
        if (r.ok) for (const e of r.value) {
          if (e.kind === 'overdue') { if (warnedDay === now.day) continue; warnedDay = now.day; }
          push(e.kind === 'paid', rentText(e));
        }
        economy.neighboursTick(gameMinute(now.day, now.hour));
      } finally { busy = false; }
    };
    tick();
    const offSky = sky.subscribe(tick), offEcon = economy.subscribe(tick);
    return () => { offSky(); offEcon(); };
  }, []);

  const pending = neighboursOf(econ).list.find((n) => n.answer === 'pending');
  const def = pending && neighbourDef(pending.id);
  const shownCard = enabled && pending && def ? pending.id : null;
  useEffect(() => { if (shownCard) uiSound.play('notice'); }, [shownCard]);

  return (
    <>
      {notices.length > 0 && (
        <div className="housing-notices" role="status">
          {notices.map((n) => <div key={n.id} className={`gameplay-toast housing-toast ${n.ok ? 'ok' : 'err'}`}>{n.text}</div>)}
        </div>
      )}
      {enabled && pending && def && (
        <div className="glass-panel ui-interactive neighbour-card" role="dialog" aria-label="New neighbour" data-testid="neighbour-card">
          <div className="neighbour-head">🏘️ New neighbour</div>
          <div className="neighbour-body">
            <strong>{def.name}</strong> has moved into {roomName(pending.room)}, next to you in New Dawn.
            <span className={`neighbour-tenure ${def.tenure}`}>{def.tenure === 'own' ? '💰 Bought the room' : '🔑 Rents the room'}</span>
          </div>
          <div className="neighbour-ask">Be friends?</div>
          <div className="neighbour-actions">
            <button type="button" className="btn-primary" data-testid="neighbour-yes" onClick={() => economy.answerNeighbour(pending.id, 'friend')}>🤝 Yes</button>
            <button type="button" className="btn-secondary" data-testid="neighbour-no" onClick={() => economy.answerNeighbour(pending.id, 'declined')}>Not now</button>
          </div>
        </div>
      )}
    </>
  );
};
