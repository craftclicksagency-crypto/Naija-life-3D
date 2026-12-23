import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Outbox, Payment } from './actionOutbox';
import type { ActionState } from './gameActions';

/**
 * A screen's paid action on the server (INT-03): the same shape as `usePaidAction`, so a screen shows one set of states.
 * The value is the server's result; money and receipts are never worked out here. The payment stays with the outbox when
 * the screen closes. `run` does nothing while one is unsettled: a double tap or a lost answer cannot start a second.
 */
export function useServerAction(outbox: Outbox, kind: string) {
  const payments = useSyncExternalStore(outbox.subscribe, outbox.payments, outbox.payments);
  const [mine, setMine] = useState<Payment | null>(null);
  const busy = useRef(false);
  const live = mine ? payments.find((p) => p.key === mine.key) ?? mine : null;
  const settled = live?.status === 'done' || live?.status === 'rejected';

  const run = useCallback(async (params: Record<string, unknown> = {}, options?: { expectedRevision?: number }) => {
    if (busy.current) return null;
    busy.current = true;
    const sent = outbox.submit(kind, params, options);
    setMine(outbox.payments().find((p) => p.status === 'pending' && p.kind === kind) ?? null);
    try { const p = await sent; setMine(p); return p; } finally { busy.current = false; }
  }, [outbox, kind]);
  const next = useCallback(() => setMine(null), []);
  // seen here, so it is not announced again later
  const key = live?.key;
  useEffect(() => {
    if (!settled || !live || !key) return;
    setMine(live);
    outbox.acknowledge(key);
  }, [settled, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const state: ActionState<Record<string, unknown>> | null = live
    ? { key: live.key, status: live.status, value: live.result, reason: live.reason, message: live.message } : null;
  return { state, run, next, pending: live?.status === 'pending' || live?.status === 'uncertain', receiptId: live?.receiptId };
}
