/** A device and a bad network for the payment outbox tests (INT-03 stage 1): the game's own outbox, real answers from a real server. */
import assert from 'node:assert/strict';
import { createOutbox } from '../../apps/client/src/gameplay/actionOutbox.ts';

/** localStorage, which outlives the app. `full` and `blocked` behave as a phone's do. */
export function deviceStorage() {
  const map = new Map();
  return { map, full: false, blocked: false,
    get length() { if (this.blocked) throw new Error('SecurityError'); return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem(k, v) { if (this.blocked || this.full) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); } };
}

const never = (signal) => new Promise((_, fail) => signal?.addEventListener('abort', () => fail(new Error('timeout'))));
const page = (status) => new Response('<html>Bad gateway</html>', { status, headers: { 'content-type': 'text/html' } });

/**
 * The network between one app and the server(s). Each request to `actions` or `actions/cancel` takes the next fault:
 *   ok       answered                       drop      lost before it reached the server
 *   lose     done, its answer lost          502       refused by a proxy, never reached the server
 *   lose502  done, a proxy's page instead   half      done, half the answer
 *   hang     never reaches it, no error     losehang  done, no answer and no error
 *   late     lost for the app, but reaches the server when `deliverLate()` is called
 * `origins` are any number of processes behind the one address the app knows.
 */
export function network(origins, faults = []) {
  origins = [origins].flat();
  const waiting = [];
  let turn = 0;
  const net = { faults, sent: [], offline: false, dead: false,
    deliverLate: () => Promise.all(waiting.splice(0).map((go) => go())),
    async fetch(url, init) {
      if (net.dead) return new Promise(() => {});
      if (net.offline) throw new TypeError('Failed to fetch');
      const path = String(url).slice(origins[0].length);
      const go = () => fetch(origins[turn++ % origins.length] + path, { ...init, signal: undefined });
      if (!/\/api\/game\/actions(\/cancel)?$/.test(path)) return go();
      const fault = net.faults.shift() ?? 'ok';
      net.sent.push({ path, fault, body: JSON.parse(init.body) });
      const answer = async (response) => (net.dead ? new Promise(() => {}) : response); // the app was closed meanwhile
      switch (fault) {
        case 'ok': return answer(await go());
        case 'drop': throw new TypeError('Failed to fetch');
        case 'lose': await go(); await answer(); throw new TypeError('Failed to fetch');
        case '502': return page(502);
        case 'lose502': await go(); return answer(page(502));
        case 'half': { const r = await go(); const t = await r.text(); return answer(new Response(t.slice(0, t.length / 2), { status: r.status })); }
        case 'hang': return never(init.signal);
        case 'losehang': await go(); return never(init.signal);
        case 'late': waiting.push(go); throw new TypeError('Failed to fetch');
        default: throw new Error('unknown fault ' + fault);
      }
    } };
  return net;
}

/** The game open on a device. `kill()` is the app closed without warning: it sends, hears and writes nothing more. */
export function openApp(p, storage, net, { server, retryMs = [], timeoutMs = 400, ...more } = {}) {
  let killed = false;
  const guarded = { get length() { return storage.length; }, key: (i) => storage.key(i), getItem: (k) => storage.getItem(k),
    setItem: (k, v) => { if (!killed) storage.setItem(k, v); }, removeItem: (k) => { if (!killed) storage.removeItem(k); } };
  const box = createOutbox({ server, accountId: p.id, token: p.token, storage: guarded, fetch: net.fetch, retryMs, timeoutMs, lock: (_, work) => work(), ...more });
  return Object.assign(box, { net, kill() { killed = true; net.dead = true; box.close(); } });
}

/** What the server really did for a request key: its stored outcome, and the wallet entries of the account. */
export async function truth(db, p, requestKey) {
  const { rows } = await db.query('SELECT status, reason, response FROM game_actions WHERE account_id = $1 AND request_key = $2', [p.id, requestKey]);
  assert.ok(rows.length <= 1);
  return rows[0] ?? null;
}
export const entries = async (db, p) => (await db.query('SELECT count(*)::int AS n FROM wallet_transactions WHERE account_id = $1', [p.id])).rows[0].n;
