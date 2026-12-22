/** Set-up shared by economy.test.mjs and economy-races.test.mjs: servers, players and saves. Disposable databases only. */
import assert from 'node:assert/strict';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { postWallet } from '../../apps/server/game/wallet.mjs';
import { serve } from './testkit.mjs';

export const STARTER = 25_000;
let serial = 0;
export const key = () => 'eco-' + (++serial) + '-' + Math.random().toString(36).slice(2, 10);

export function gameServer(db, { starterAllowance = STARTER } = {}) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance });
  const game = createGameHandler({ db });
  return serve(Object.assign((req, res, next) => accounts(req, res, () => game(req, res, next)), { close: accounts.close }));
}
/** act(kind, params, { key, server, expected }); `servers` are any number of processes on one database. */
export async function player(servers, { age = 25 } = {}) {
  servers = [servers].flat();
  const name = 'eco_' + (++serial) + '_' + Math.random().toString(36).slice(2, 6);
  const { data, status } = await servers[0]('/api/accounts/signup', { method: 'POST',
    body: { username: name, password: 'test-only password!', age, fullName: 'Test Player', location: 'Abuja', state: 'FCT' } });
  assert.equal(status, 201, JSON.stringify(data));
  const p = { name, id: data.account.id, token: data.token,
    act: (kind, params = {}, { key: k = key(), server = 0, expected } = {}) => servers[server]('/api/game/actions', { method: 'POST', token: data.token,
      body: { requestKey: k, kind, params, ...(expected === undefined ? {} : { expectedWalletRevision: expected }) } }),
    get: (path, server = 0) => servers[server](path, { token: data.token }),
    clock: (minute) => servers[0]('/api/game/clock', { method: 'POST', token: data.token, body: { minute } }),
    position: (body) => servers[0]('/api/game/position', { method: 'POST', token: data.token, body }),
    save: (save) => servers[0]('/api/accounts/save', { method: 'PUT', token: data.token, body: save }),
    balance: async () => (await p.get('/api/game/state')).data.wallet.balance };
  return p;
}
/** Runs an action that must succeed and returns its result. */
export async function ok(answer) {
  const { status, data } = await answer;
  assert.equal(status, 200, JSON.stringify(data));
  return data.result;
}
/** Runs an action that must be refused, and returns why. */
export async function why(answer) {
  const { status, data } = await answer;
  assert.equal(status, 422, JSON.stringify(data));
  return data.reason;
}
export async function befriend(db, a, b, { hours = 48 } = {}) {
  const { requestId } = await ok(a.act('friend.invite', { username: b.name }));
  await ok(b.act('friend.answer', { requestId, accept: true }));
  await db.query('UPDATE player_friends SET since = since - make_interval(hours => $2) WHERE account_id = ANY($1)', [[a.id, b.id], hours]);
}
/** Money that counts as earned. */
export const earn = (db, p, amount) => db.transaction((tx) => postWallet(tx, p.id, { id: 'tx_test_' + (++serial), amount, description: 'Test money' }));

/** Every wallet is its ledger's sum, never negative, and moved money is in one place only. */
export async function reconciled(db) {
  const { rows } = await db.query(`SELECT a.id FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id
    GROUP BY a.id, a.wallet HAVING a.wallet::bigint <> coalesce(sum(t.amount), 0) OR a.wallet::bigint < 0`);
  assert.deepEqual(rows, [], 'every wallet equals its ledger');
  const { rows: [t] } = await db.query(`SELECT (SELECT coalesce(sum(amount), 0)::bigint FROM wallet_transactions WHERE metadata ? 'transferId') AS net,
    (SELECT count(*)::int FROM wallet_transactions WHERE metadata ? 'transferId') AS entries, (SELECT count(*)::int FROM player_transfers WHERE status = 'sent') AS sent`);
  assert.deepEqual([Number(t.net), t.entries], [0, t.sent * 2], 'every transfer left one wallet and reached the other');
  const { rows: twice } = await db.query(`SELECT 1 FROM accounts WHERE economy_mode <> 'device'`);
  assert.deepEqual(twice, [], 'nothing switches a player to the server wallet');
}

let entry = 0;
const line = (over) => ({ id: 'tx_x_' + (++entry), senderId: 'self', senderName: '', recipientId: 'shop', recipientName: '', amount: 1, timestamp: 1, description: '', status: 'completed', ...over });
export const credit = (senderId, amount, id) => line({ senderId, recipientId: 'self', amount, ...(id ? { id } : {}) });
export const debit = (recipientId, amount, id) => line({ recipientId, amount, ...(id ? { id } : {}) });
/** A save as the device writes it, whose balance is what its history adds up to unless `balance` says otherwise. */
export function deviceSave({ origin, entries = [], balance, economy = {}, ...rest } = {}) {
  const start = { hustler: 15_000, graduate: 25_000, family_provider: 20_000, returning_citizen: 60_000, connected_citizen: 100_000 }[origin] ?? 25_000;
  const transactions = [...entries, credit('fct_grant', start, 'tx_init_01')];
  const sum = transactions.reduce((n, t) => n + (t.recipientId === 'self' ? t.amount : -t.amount), 0);
  return { version: 1, savedAt: Date.now(), location: 'wuse-2', player: { x: 1, y: 0, z: 2, yaw: 0 }, vehicles: {},
    economy: { balance: balance ?? sum, clout: 100, streetHeat: 0, transactions, inventory: {}, outfitReceipts: [], home: { ownerId: '', storage: {}, acquiredBy: 'rent' },
      housing: { tenancies: [{ homeId: 'slum_room', tenure: 'rent', since: 2, paidThrough: 8, overdueSince: null }], livingIn: 'slum_room', roomStorage: {} }, ...(origin ? { origin } : {}), ...economy },
    sky: { day: 5, minute: 600 }, ...rest };
}
