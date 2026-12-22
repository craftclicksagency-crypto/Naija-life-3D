import { useCallback, useRef, useState } from 'react';
import type { ActionResult } from '@naija-life/shared';

/**
 * Paid actions and their states (UIX-10; the client side of interface I-06), 22 Dec 2026.
 *
 * Every paid action goes through `runGameAction` with a request key made once per player intent and kept for retries.
 * Its state is one of three, and a screen shows exactly that:
 *  - pending: sent, no answer yet. Never shown as success; the pay button stays locked;
 *  - rejected: refused, with the reason in words. Nothing was charged;
 *  - done: applied once, with what it gave (a receipt).
 * The outcome is kept by key, as the server keeps it (docs/GAME_AUTHORITY_M1.md): sending the same key again returns the
 * stored answer and never runs the action twice.
 *
 * Today the action runs on this device (the game's own economy). When the server runs the game, `transport` is swapped
 * for one that posts to `/api/game/actions` with the same key; the screens do not change.
 */
export type ActionStatus = 'pending' | 'rejected' | 'done';
export interface ActionState<T> { key: string; status: ActionStatus; value?: T; reason?: string; message?: string }

/** The server's refusal reasons (GAME_AUTHORITY_M1 §2), in the player's words, for answers that carry no message. */
export const REASON_TEXT: Record<string, string> = {
  insufficient_funds: 'Not enough money in your wallet.',
  already_paid: 'This was already paid.',
  wrong_step: "That can't be done yet.",
  job_already_active: 'You already have a job in progress.',
  origin_already_chosen: 'Your start was already chosen.',
  origin_after_activity: 'Your start can only be chosen in a new game.',
  origin_not_available: "That start isn't available.",
  unknown_attempt: "That job wasn't found.",
  not_active: 'That job is no longer active.',
  stale_revision: 'Your wallet changed. Check the price and try again.',
  network: 'No answer from the game. Check your connection and try again.',
};
export const reasonText = (reason: string | undefined, message?: string) => message || (reason && REASON_TEXT[reason]) || 'That did not go through.';

const outcomes = new Map<string, ActionResult<unknown>>();
const inFlight = new Map<string, Promise<ActionResult<unknown>>>();

/** Development and test builds only: hold every local answer this long, as a slow network would (tests of the pending state). */
let localDelayMs = 0;
export const actionTestTools = {
  setLocalDelay(ms: number) { if (import.meta.env?.DEV) localDelayMs = Math.max(0, ms); },
  storedOutcomes: () => outcomes.size,
};

export const newRequestKey = (kind: string) => `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/** Runs `exec` once for `key`; a repeat of the key gets the stored (or still-coming) answer. */
export function runGameAction<T>(key: string, exec: () => ActionResult<T>): Promise<ActionResult<T>> {
  const done = outcomes.get(key);
  if (done) return Promise.resolve(done as ActionResult<T>);
  const going = inFlight.get(key);
  if (going) return going as Promise<ActionResult<T>>;
  const p = (async () => {
    if (localDelayMs > 0) await new Promise((r) => setTimeout(r, localDelayMs));
    let r: ActionResult<T>;
    try { r = exec(); } catch (e) { r = { ok: false, error: 'invalid_state', message: e instanceof Error ? e.message : String(e) } as ActionResult<T>; }
    outcomes.set(key, r as ActionResult<unknown>);
    inFlight.delete(key);
    return r;
  })();
  inFlight.set(key, p as Promise<ActionResult<unknown>>);
  return p;
}

/**
 * One paid action on a screen: `run(exec)` sends it under the current intent's key (given to `exec`); `retry` keeps the key after a lost
 * answer; `next()` starts a new intent (a new order). While pending, `run` does nothing (no second charge from a double tap).
 */
export function usePaidAction<T>(kind: string) {
  const [state, setState] = useState<ActionState<T> | null>(null);
  const key = useRef(newRequestKey(kind));
  const busy = useRef(false);
  const run = useCallback(async (exec: (key: string) => ActionResult<T>) => {
    if (busy.current) return null;
    busy.current = true;
    const k = key.current;
    setState({ key: k, status: 'pending' });
    const r = await runGameAction(k, () => exec(k));
    busy.current = false;
    if (r.ok) setState({ key: k, status: 'done', value: r.value });
    else {
      setState({ key: k, status: 'rejected', reason: r.error, message: reasonText(r.error, r.message) });
      // a refusal is final for that request; the player's next try is a new request (the basket or the money may have changed)
      key.current = newRequestKey(kind);
    }
    return r;
  }, [kind]);
  const next = useCallback(() => { key.current = newRequestKey(kind); setState(null); }, [kind]);
  return { state, run, next, pending: state?.status === 'pending' };
}
