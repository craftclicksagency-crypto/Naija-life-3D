import React, { useEffect, useRef, useState } from 'react';
import type { DeliveryJobState } from '@naija-life/shared';
import { DELIVERY_JOB, economy, useEconomy } from '../gameplay/demoEconomy';
import { playerInCommunity } from '../world/community/streetPoint';
import { uiSound } from '../engine/audio/uiSound';
import { nextStep } from './phone/nextStep';

/**
 * Talking to people (CAR-16, UIX-07; first pass, 22 Dec 2026): a speaker, what they say, and the player's replies.
 * The first conversation is Mama Chidi at her counter, who offers the first job (Hustler chapter 1, CAR-02). What she says
 * comes from the saved job state, and her offer goes through the same economy action as the Jobs app, so the job and its
 * single wage stay in one place. Until the server runs the game (I-06), that action is the client's.
 */
export type DialogueId = 'mama-chidi';

interface Reply { id: string; text: string; run?: () => { ok: boolean; text: string } | void; then?: string }
interface Talk { speaker: string; place: string; lines: string[]; replies: Reply[] }

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;

function mamaChidi(job: DeliveryJobState | undefined): Talk {
  const where = playerInCommunity() ? 'the parcel desk for the end of this street' : 'the courier desk for the plaza arcade';
  const base = { speaker: 'Mama Chidi', place: "Mama Chidi's Provisions" };
  switch (job) {
    case 'collected':
      return { ...base, lines: [`Ehen, you still dey here? Carry that parcel go ${where}. Dem dey wait.`], replies: [{ id: 'go', text: 'I dey go now' }] };
    case 'accepted':
      return { ...base, lines: ['The parcel dey here for my counter. Collect am, then go.'], replies: [{ id: 'go', text: 'Okay, Ma' }] };
    case 'delivered':
      return { ...base, lines: ['You do well! The money don enter your wallet.', 'Na so hustle dey start. Small small, you go grow.'], replies: [{ id: 'thanks', text: 'Thank you, Ma' }] };
    default:
      return {
        ...base,
        lines: ['Ah, na you be the new person for Room 7? Welcome o.', `I get one parcel wey need reach ${where}. ${naira(DELIVERY_JOB.wage)}, I go pay you once e reach.`],
        replies: [
          { id: 'accept', text: 'I go carry am', then: 'Good. Collect am from my counter here.', run: () => { const r = economy.acceptJob(); return { ok: r.ok, text: r.ok ? 'Job accepted: collect the parcel at the counter.' : r.message }; } },
          { id: 'decline', text: 'Not today', then: 'No wahala. Come back when you ready.' },
        ],
      };
  }
}

const talkFor = (id: DialogueId, job: DeliveryJobState | undefined): Talk => {
  switch (id) {
    case 'mama-chidi':
    default:
      return mamaChidi(job);
  }
};

export const DialoguePanel: React.FC<{ dialogueId: DialogueId; onClose: () => void }> = ({ dialogueId, onClose }) => {
  const econ = useEconomy();
  // the conversation is read once, when it opens: accepting the job must not swap her lines under the player's thumb
  const [talk] = useState(() => talkFor(dialogueId, econ.job?.state));
  const [answer, setAnswer] = useState<{ said: string; result?: { ok: boolean; text: string } } | null>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { uiSound.play('notice'); firstRef.current?.focus(); }, []);

  const choose = (r: Reply) => {
    const result = r.run?.() ?? undefined;
    if (result) uiSound.play(result.ok ? 'ok' : 'err');
    if (!r.then && !result) { onClose(); return; }
    setAnswer({ said: result && !result.ok ? '' : r.then ?? '', result });
  };

  return (
    <div className="dialogue-backdrop ui-interactive" role="dialog" aria-modal="true" aria-label={`Talking to ${talk.speaker}`} data-testid="dialogue-panel">
      <div className="glass-panel dialogue-panel">
        <div className="dialogue-head">
          <span className="dialogue-portrait" aria-hidden="true">{talk.speaker.charAt(0)}</span>
          <div>
            <div className="dialogue-speaker">{talk.speaker}</div>
            <div className="dialogue-place">{talk.place}</div>
          </div>
        </div>
        {!answer ? (
          <>
            {talk.lines.map((l, i) => <p key={i} className="dialogue-line">{l}</p>)}
            <div className="dialogue-replies">
              {talk.replies.map((r, i) => (
                <button key={r.id} ref={i === 0 ? firstRef : undefined} type="button" className={i === 0 ? 'btn-primary' : 'btn-secondary'} data-testid={`dialogue-reply-${r.id}`} onClick={() => choose(r)}>{r.text}</button>
              ))}
            </div>
          </>
        ) : (
          <>
            {answer.said && <p className="dialogue-line">{answer.said}</p>}
            {answer.result && <p className={`dialogue-result ${answer.result.ok ? 'ok' : 'err'}`} role="status">{answer.result.text}</p>}
            <div className="dialogue-replies">
              <button ref={firstRef} type="button" className="btn-primary" data-testid="dialogue-close" onClick={onClose}>OK</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/**
 * The chapter card (CAR-20, first pass): shown when the first wage is paid during play, the end of Hustler chapter 1's
 * first step. It follows the saved job state, so it shows once: the job cannot be paid twice.
 */
export const ChapterCard: React.FC<{ enabled: boolean }> = ({ enabled }) => {
  const econ = useEconomy();
  const state = econ.job?.state;
  const was = useRef(state);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state === 'delivered' && was.current && was.current !== 'delivered') { setOpen(true); uiSound.play('notice'); }
    was.current = state;
  }, [state]);
  if (!open || !enabled) return null;
  const next = nextStep('delivered', DELIVERY_JOB.wage, playerInCommunity() ? 'new-dawn' : 'abuja-estate');
  return (
    <div className="glass-panel ui-interactive chapter-card" role="dialog" aria-label="Chapter 1" data-testid="chapter-card">
      <div className="chapter-kicker">Chapter 1 · New in town</div>
      <div className="chapter-title">First naira earned</div>
      <p>Mama Chidi paid {naira(DELIVERY_JOB.wage)} for the parcel. The receipt is in your Wallet.</p>
      <p className="chapter-next">{next.body}</p>
      <button type="button" className="btn-primary" data-testid="chapter-card-close" onClick={() => setOpen(false)}>Continue</button>
    </div>
  );
};
