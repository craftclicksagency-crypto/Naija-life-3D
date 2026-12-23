/**
 * Payments that survive a lost connection and a closed app (INT-03, stage 1; docs/INT03_STAGE1_REPORT.md).
 *
 * Every server action is written to this device BEFORE it is sent, with one request key that never changes. The server
 * runs a key once and answers every repeat with the first answer, so asking again is always safe. A payment is
 *  - pending: sent, no answer yet;
 *  - uncertain: the answer was lost. It may or may not have happened: it is asked about again, never called failed;
 *  - done or rejected: only when the server said so. `done` carries the server's receipt.
 * While one is unsettled no other is sent for that account.
 *
 * Asking again: with the game still open and the payment recent, the same request is sent again. After a restart, or when
 * it is old, the server is asked to cancel it instead: that returns the answer if it did happen, and otherwise makes sure
 * it never will. Nobody is charged for something they are no longer looking at.
 *
 * No screen uses this yet, and nothing here touches the device's own wallet (demoEconomy.ts). It holds no sign-in token.
 */

export type PaymentStatus = 'pending' | 'uncertain' | 'done' | 'rejected';
export interface ServerWallet { balance: number; revision: number }
/** One action and how it stands. `message` is for the player. */
export interface Payment {
  key: string;
  kind: string;
  params: Record<string, unknown>;
  status: PaymentStatus;
  createdAt: number;
  message: string;
  /** The server's refusal code, or this device's own: `busy`, `storage`, `signed_out`, `unavailable`, `invalid`. */
  reason?: string;
  details?: Record<string, unknown>;
  /** What the action gave, from the server. */
  result?: Record<string, unknown>;
  /** The server's receipt, to be read with `receipt()`. Never made up here. */
  receiptId?: string;
  /** Settled after its screen was gone (a restart, a new sign-in): tell the player, then `acknowledge` it. */
  recovered?: boolean;
}
export interface OutboxStorage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; key(i: number): string | null; readonly length: number }
export interface OutboxOptions {
  /** The game server's origin. A payment is only ever asked about where it was sent. */
  server: string;
  accountId: string;
  token: string;
  storage: OutboxStorage;
  fetch?: typeof fetch;
  now?: () => number;
  newId?: () => string;
  timeoutMs?: number;
  /** Waits between tries while the player watches; after the last one the payment stays uncertain until `recover`. */
  retryMs?: number[];
  /** Runs `work` alone among the game's open tabs for `name`, where the browser can. */
  lock?: <T>(name: string, work: () => Promise<T>) => Promise<T>;
}

export const RESEND_WITHIN_MS = 15 * 60_000;
const PREFIX = 'naija-life-3d.outbox.';
export const MESSAGES = {
  pending: 'Waiting for the server. Not confirmed yet.',
  uncertain: 'We could not confirm this yet. It may have gone through. Please do not pay again: we are checking.',
  signedOut: 'Your sign-in has ended. Sign in again and we will check this for you.',
  signedOutFirst: 'Your sign-in has ended. Sign in and try again. Nothing was charged.',
  busy: 'We are still checking your last payment. Nothing was charged for this one.',
  storage: 'This device cannot save the payment safely, so it was not sent. Free some space or allow storage. Nothing was charged.',
  unavailable: 'The game server cannot do this right now. Nothing was charged.',
  tooMany: 'Too many requests. Wait a moment and try again. Nothing was charged.',
  invalid: 'This could not be sent. Nothing was charged.',
  done: 'Confirmed.',
};

interface Entry { v: 1; server: string; accountId: string; run: string; tries: number; expected?: number; payment: Payment; settled?: boolean }
interface Answer { status: number; data: Record<string, unknown> | null }
type Verdict = { settled: true; status: 'done' | 'rejected'; patch: Partial<Payment>; wallet?: ServerWallet; replayed?: boolean }
  | { settled: false; message: string; stop?: boolean };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const walletOf = (v: unknown): ServerWallet | undefined => (isObject(v) && Number.isSafeInteger(v.balance) && (v.balance as number) >= 0 && Number.isSafeInteger(v.revision)
  ? { balance: v.balance as number, revision: v.revision as number } : undefined);
const text = (v: unknown, other: string) => (typeof v === 'string' && v ? v : other);

/** Uses the browser's own locks where they exist (secure pages); the server's request keys protect the player either way. */
const browserLock = <T>(name: string, work: () => Promise<T>): Promise<T> => {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? locks.request(name, work) as Promise<T> : work();
};

export function createOutbox(options: OutboxOptions) {
  const { server, accountId, token, storage } = options;
  const send = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const timeoutMs = options.timeoutMs ?? 15_000;
  const retryMs = options.retryMs ?? [1000, 3000, 8000];
  const lock = options.lock ?? browserLock;
  const run = newId();
  const mine = PREFIX + encodeURIComponent(accountId) + '.';
  const lockName = mine + 'lock';

  let wallet: ServerWallet | null = null;
  let shown: Payment[] = [];
  let working: { key: string; answer: Promise<Payment> } | null = null;
  let recovering: Promise<Payment[]> | null = null;
  let closed = false;
  const listeners = new Set<() => void>();
  let wake: (() => void) | null = null;

  // ---- what this device remembers ----
  function read(): Entry[] {
    const out: Entry[] = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (!k?.startsWith(mine) || k === lockName) continue;
        try {
          const e = JSON.parse(storage.getItem(k) ?? 'null') as Entry | null;
          if (e?.v === 1 && e.accountId === accountId && e.server === server && typeof e.payment?.key === 'string' && mine + e.payment.key === k) out.push(e);
        } catch { /* not ours to repair, and never deleted: it may name a payment */ }
      }
    } catch { /* storage is blocked: nothing can have been sent from here */ }
    return out.sort((a, b) => a.payment.createdAt - b.payment.createdAt);
  }
  /** Written and read back: a full or blocked storage must not look like a saved payment. */
  function write(e: Entry): boolean {
    const k = mine + e.payment.key, v = JSON.stringify(e);
    try { storage.setItem(k, v); return storage.getItem(k) === v; } catch { return false; }
  }
  const erase = (key: string) => { try { storage.removeItem(mine + key); } catch { /* it is asked about again and answered the same */ } };
  function publish(live?: Payment) {
    const saved = read().map((e) => e.payment);
    shown = live && !saved.some((p) => p.key === live.key) ? [...saved, live] : saved.map((p) => (p.key === live?.key ? live : p));
    listeners.forEach((l) => l());
  }

  // ---- the server ----
  async function ask(path: string, body?: unknown): Promise<Answer | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await send(server + '/api/game/' + path, { method: body === undefined ? 'GET' : 'POST', signal: controller.signal, cache: 'no-store',
        headers: { accept: 'application/json', authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      // a page from a proxy, or half an answer, still has a status
      const data: unknown = await response.json().catch(() => null);
      return { status: response.status, data: isObject(data) ? data : null };
    } catch { return null; } finally { clearTimeout(timer); }
  }
  /** Only the newest balance the server gave counts. */
  function accept(w: ServerWallet | undefined) {
    if (w && (!wallet || w.revision > wallet.revision)) { wallet = w; listeners.forEach((l) => l()); }
  }

  /** What an answer means. Anything that is not clearly this request's own answer leaves it uncertain. */
  function judge(e: Entry, a: Answer | null): Verdict {
    const p = e.payment, first = e.run === run && e.tries <= 1; // after a restart nobody knows what was sent
    const refuse = (reason: string, message: string, w?: ServerWallet): Verdict => ({ settled: true, status: 'rejected', patch: { reason, message }, wallet: w });
    if (!a) return { settled: false, message: MESSAGES.uncertain };
    const { status, data } = a;
    const own = data?.requestKey === p.key && data.kind === p.kind && typeof data.actionId === 'string' ? data : null;
    if (status === 200 && own?.status === 'succeeded') {
      const result = isObject(own.result) ? own.result : {};
      return { settled: true, status: 'done', wallet: walletOf(own.wallet), replayed: own.replayed === true,
        patch: { result, message: MESSAGES.done, ...(typeof result.receiptId === 'string' ? { receiptId: result.receiptId } : {}) } };
    }
    if (status === 422 && own?.status === 'rejected') {
      return { settled: true, status: 'rejected', wallet: walletOf(own.wallet), replayed: own.replayed === true,
        patch: { reason: text(own.reason, 'refused'), message: text(own.message, 'That did not go through.'), ...(isObject(own.details) ? { details: own.details } : {}) } };
    }
    // the server looks for a stored answer before it says this, so nothing of this request was kept
    if (status === 409 && data?.code === 'stale_revision') return refuse('stale_revision', 'Your balance changed. Check it and try again. Nothing was charged.', walletOf(data.wallet));
    if (status === 401) return first ? refuse('signed_out', MESSAGES.signedOutFirst) : { settled: false, message: MESSAGES.signedOut, stop: true };
    // refused at the door: certain only for a request that was never sent before
    if (first && status === 429) return refuse('unavailable', MESSAGES.tooMany);
    if (first && (status === 403 || status === 404)) return refuse('unavailable', MESSAGES.unavailable);
    if (first && (status === 400 || status === 413)) return refuse('invalid', text(data?.message, MESSAGES.invalid));
    return { settled: false, message: MESSAGES.uncertain };
  }

  /** One request about `e`: sent again, or cancelled when nobody is waiting for it any more. */
  async function attempt(e: Entry, cancel: boolean): Promise<Verdict> {
    e.tries++;
    write(e); // so that a restart knows it may have been sent
    const { key: requestKey, kind, params } = e.payment;
    const a = await ask(cancel ? 'actions/cancel' : 'actions', { requestKey, kind, params, ...(!cancel && e.expected !== undefined ? { expectedWalletRevision: e.expected } : {}) });
    let v = judge(e, a);
    // a request the server will no longer read (its action was withdrawn, say) can still be looked up
    if (!v.settled && a && a.status >= 400 && a.status < 500 && a.status !== 401 && a.status !== 429) {
      const found = await ask('actions/' + requestKey);
      if (found?.status === 200) v = judge(e, { ...found, status: found.data?.status === 'succeeded' ? 200 : 422 });
      else if (a.status === 400 && found?.status === 404 && found.data?.status === 'unknown') v = { settled: true, status: 'rejected', patch: { reason: 'invalid', message: MESSAGES.invalid } };
    }
    return v;
  }

  function settle(e: Entry, v: Verdict, recovered: boolean): Payment {
    if (!v.settled) {
      e.payment = { ...e.payment, status: 'uncertain', message: v.message };
      write(e);
      publish(e.payment);
      return e.payment;
    }
    e.payment = { ...e.payment, ...v.patch, status: v.status, ...(recovered ? { recovered: true } : {}) };
    e.settled = true;
    if (!v.replayed) accept(v.wallet); // an answer read again carries an old balance; reconcile follows
    // kept until the player has seen it. If it cannot be written the old entry stays, and is answered the same next time
    write(e);
    publish(e.payment);
    return e.payment;
  }
  const sleep = (ms: number) => new Promise<void>((done) => { const t = setTimeout(done, ms); wake = () => { clearTimeout(t); done(); }; });

  // ---- what screens call ----
  function submit(kind: string, params: Record<string, unknown> = {}, { expectedRevision }: { expectedRevision?: number } = {}): Promise<Payment> {
    const at = now();
    const fresh = (over: Partial<Payment>): Payment => ({ key: kind.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) + '_' + newId(), kind, params: JSON.parse(JSON.stringify(params)), status: 'pending', createdAt: at, message: MESSAGES.pending, ...over });
    const no = (reason: string, message: string) => Promise.resolve(fresh({ status: 'rejected', reason, message }));
    if (closed) return no('signed_out', MESSAGES.signedOutFirst);
    if (working || recovering || read().some((e) => !e.settled)) { void recover(); return no('busy', MESSAGES.busy); }
    const payment = fresh({});
    publish(payment); // shown at once, even while another tab has the lock
    const answer = lock(lockName, async () => {
      // another tab may have started one while this waited
      if (read().some((e) => !e.settled)) { publish(); return { ...payment, status: 'rejected' as const, reason: 'busy', message: MESSAGES.busy }; }
      const e: Entry = { v: 1, server, accountId, run, tries: 0, payment, ...(expectedRevision === undefined ? {} : { expected: expectedRevision }) };
      if (!write(e)) { erase(payment.key); publish(); return { ...payment, status: 'rejected' as const, reason: 'storage', message: MESSAGES.storage }; }
      publish(payment);
      for (let i = 0; ; i++) {
        const v = await attempt(e, false);
        const p = settle(e, v, false);
        if (v.settled) { if (v.replayed) void reconcile(); return p; }
        if (closed || v.stop || i >= retryMs.length) return p;
        await sleep(retryMs[i]);
        if (closed) return p;
      }
    }).finally(() => { working = null; wake = null; });
    working = { key: payment.key, answer };
    return answer;
  }

  /** Settles whatever was left unsettled: at start, when the connection returns, when the app is opened again. */
  function recover(): Promise<Payment[]> {
    wake?.(); // a payment waiting for its next try takes it now
    if (closed || working) return Promise.resolve([]);
    if (!recovering && !read().some((e) => !e.settled)) return Promise.resolve([]);
    return (recovering ??= lock(lockName, async () => {
      const out: Payment[] = [];
      for (const e of read().filter((x) => !x.settled)) {
        if (closed) break;
        const age = now() - e.payment.createdAt;
        // a clock that was turned back makes the age unknown: treat it as old
        const cancel = e.run !== run || age < 0 || age > RESEND_WITHIN_MS;
        const v = await attempt(e, cancel);
        out.push(settle(e, v, true));
        if (!v.settled) break; // no answer now: later
      }
      if (out.some((p) => p.status === 'done' || p.status === 'rejected')) await reconcile();
      return out;
    }).finally(() => { recovering = null; }));
  }

  /** Takes the balance from the server. Never calculated here. */
  async function reconcile(): Promise<ServerWallet | null> {
    const a = await ask('state');
    if (a?.status === 200) accept(walletOf(a.data?.wallet));
    return wallet;
  }

  /** The server's own record of a payment, or null when it could not be read now. */
  async function receipt(receiptId: string): Promise<Record<string, unknown> | null> {
    const a = await ask('receipts/' + encodeURIComponent(receiptId));
    return a?.status === 200 && a.data?.receiptId === receiptId ? a.data : null;
  }

  return {
    submit, recover, reconcile, receipt,
    /** Every payment not yet settled, or settled and not yet seen. */
    payments: () => shown,
    wallet: () => wallet,
    /** The player has seen how it ended. An unsettled payment is never forgotten this way. */
    acknowledge(key: string) { if (read().some((e) => e.payment.key === key && e.settled)) { erase(key); publish(); } },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    /** Starts recovery now and whenever the connection or the app comes back. Returns the way to stop. */
    start(target?: { window: Window; document: Document; everyMs?: number }) {
      publish();
      void recover().then(() => reconcile());
      if (!target) return () => {};
      const again = () => { if (target.document.visibilityState !== 'hidden') void recover(); };
      const changed = (ev: StorageEvent) => { if (ev.key === null || ev.key.startsWith(mine)) publish(); }; // another tab
      target.window.addEventListener('storage', changed);
      target.window.addEventListener('online', again);
      target.document.addEventListener('visibilitychange', again);
      const timer = setInterval(() => { if (read().some((e) => !e.settled)) again(); }, target.everyMs ?? 20_000);
      return () => { clearInterval(timer); target.window.removeEventListener('storage', changed); target.window.removeEventListener('online', again); target.document.removeEventListener('visibilitychange', again); };
    },
    /** Sign-out: nothing more is sent. What is unsettled stays on the device for this account's next sign-in. */
    close() { closed = true; wake?.(); listeners.clear(); },
  };
}
export type Outbox = ReturnType<typeof createOutbox>;
