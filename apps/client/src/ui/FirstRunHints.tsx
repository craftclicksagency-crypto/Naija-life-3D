import React, { useEffect } from 'react';
import { uiSound } from '../engine/audio/uiSound';

/**
 * First-run hints (Phase 02, 22 Dec 2026): shown once, when a new game opens with the player waking in their room.
 * One tap closes them for good on this device and account.
 */
const key = (accountId: string) => `naija.firstRunHints.v1.${accountId}`;
export const firstRunHintsSeen = (accountId: string) => { try { return localStorage.getItem(key(accountId)) === '1'; } catch { return false; } };

export const FirstRunHints: React.FC<{ accountId: string; touch: boolean; onClose: () => void }> = ({ accountId, touch, onClose }) => {
  useEffect(() => { uiSound.play('notice'); }, []);
  const close = () => { try { localStorage.setItem(key(accountId), '1'); } catch { /* private mode: shown again next time */ } onClose(); };
  return (
    <div className="glass-panel ui-interactive first-run-hints" role="dialog" aria-label="Getting started" data-testid="first-run-hints">
      <div className="neighbour-head">🌅 Welcome to New Dawn</div>
      <p>You wake up in your rented room: Room 7, ₦3,000 a game week, first week free.</p>
      <ul>
        <li><b>Move:</b> {touch ? 'the stick at the bottom left; drag the screen to look round' : 'W A S D, and the mouse to look round'}</li>
        <li><b>Do things:</b> buttons appear by things you can use{touch ? '' : ' (E and F keys)'}: get up, the trunk, the bulb</li>
        <li><b>Phone 📱:</b> Homes, Jobs, Wallet and the map. Mama Chidi has a first job for you</li>
      </ul>
      <button type="button" className="btn-primary" data-testid="first-run-hints-close" onClick={close}>Got it</button>
    </div>
  );
};
