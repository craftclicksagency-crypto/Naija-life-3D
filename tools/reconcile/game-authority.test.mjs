/**
 * Roadmap M1: the server as the authority for the first day (docs/GAME_AUTHORITY_M1.md), on disposable databases.
 *
 *   node --test tools/reconcile/game-authority.test.mjs
 *
 * PGlite always (see testkit.mjs); the races between server processes also on a real PostgreSQL server (PG_TEST_URL).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { JOBS, MEALS, ORIGIN_BALANCE } from '../../apps/server/game/catalogue.mjs';
import { catchUp, MAX_CATCH_UP_HOURS, FLOOR, START } from '../../apps/server/game/needs.mjs';
import { createAccountHandler } from '../../apps/server/accounts.mjs';
import { importAccounts, readSqliteAccounts } from './import-sqlite-accounts.mjs';
import { ROOT, atCounter, atDesk, closeAll, liteDb, realDb, serve, skipLite, skipReal } from './testkit.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

after(closeAll);
const STARTER = 25000;
let serial = 0;

/** The game's server as index.mjs mounts it in PostgreSQL mode: accounts, then the game routes. */
function gameServer(db) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER });
  const game = createGameHandler({ db });
  const handler = (req, res, next) => accounts(req, res, () => game(req, res, next));
  handler.close = accounts.close;
  return serve(handler);
}

/** A player: signs up and returns helpers bound to their session. */
async function player(call, name = 'player_' + (++serial)) {
  const { data, status } = await call('/api/accounts/signup', { method: 'POST',
    body: { username: name, password: 'test-only password!', fullName: 'Test Citizen', age: 25, location: 'Abuja', state: 'FCT' } });
  assert.equal(status, 201);
  const { token, account } = data;
  const act = (requestKey, kind, params = {}, extra = {}) =>
    call('/api/game/actions', { method: 'POST', token, body: { requestKey, kind, params, ...extra } });
  const state = async () => (await call('/api/game/state', { token })).data;
  return { token, id: account.id, act, state };
}

const key = (label) => (label + '-' + Math.random().toString(36).slice(2) + '-key').slice(0, 80);

async function ledger(db, id) {
  const { rows } = await db.query('SELECT id, amount::bigint AS amount FROM wallet_transactions WHERE account_id = $1 ORDER BY id', [id]);
  return rows.map((r) => [r.id, Number(r.amount)]);
}
async function walletMatchesLedger(db) {
  const { rows } = await db.query(`SELECT a.wallet::bigint = coalesce(sum(t.amount), 0) AS ok, a.wallet::bigint >= 0 AS positive
    FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.ok && r.positive);
}

test('each origin gives exactly its starting money, once (K1, the owner\'s "Spread")', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  for (const [originId, amount] of Object.entries(ORIGIN_BALANCE)) {
    const p = await player(call);
    const k = key('origin');
    const chosen = await p.act(k, 'origin.choose', { originId });
    assert.equal(chosen.status, 200, originId);
    assert.equal(chosen.data.status, 'succeeded');
    assert.equal(chosen.data.wallet.balance, amount, originId);
    const s = await p.state();
    assert.equal(s.wallet.balance, amount);
    assert.equal(s.origin, originId);
    // the same request again is a replay, not a second credit
    const again = await p.act(k, 'origin.choose', { originId });
    assert.equal(again.data.replayed, true);
    assert.equal(again.data.actionId, chosen.data.actionId);
    // a new request is refused: chosen once
    const twice = await p.act(key('origin'), 'origin.choose', { originId: 'connected_citizen' });
    assert.equal(twice.status, 422);
    assert.equal(twice.data.reason, 'origin_already_chosen');
    assert.equal((await p.state()).wallet.balance, amount);
    const entries = await ledger(db, p.id);
    assert.equal(entries.length, amount === STARTER ? 1 : 2, 'the starter credit, plus one adjustment unless it already matched');
  }
  assert.ok(await walletMatchesLedger(db));
});

test('an origin is for a new game only: not after spending, and not for an account moved from the old store', { skip: skipLite }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'naija-m1-'));
  const file = join(dir, 'accounts.sqlite');
  const sqlite = await serve(createAccountHandler({ dbPath: file }));
  await sqlite('/api/accounts/signup', { method: 'POST', body: { username: 'moved_one', password: 'test-only password!',
    fullName: 'Moved Player', age: 30, location: 'Abuja', state: 'FCT' } });
  const db = await liteDb();
  await importAccounts(db, await readSqliteAccounts(file), { starterAllowance: STARTER });
  const call = await gameServer(db);
  const signin = await call('/api/accounts/signin', { method: 'POST', body: { username: 'moved_one', password: 'test-only password!' } });
  const moved = await call('/api/game/actions', { method: 'POST', token: signin.data.token,
    body: { requestKey: key('o'), kind: 'origin.choose', params: { originId: 'connected_citizen' } } });
  assert.equal(moved.data.reason, 'origin_not_available');
  assert.equal(moved.data.wallet.balance, STARTER, 'owner, 22 Dec: moved accounts keep the standard allowance');

  const p = await player(call);
  assert.equal((await p.act(key('eat'), 'needs.eat', { itemId: 'puff_puff' })).status, 200);
  const late = await p.act(key('o'), 'origin.choose', { originId: 'connected_citizen' });
  assert.equal(late.data.reason, 'origin_after_activity');
  assert.equal((await p.state()).wallet.balance, STARTER - MEALS.puff_puff.price);
});

test('a meal is charged once, with one receipt, and fills hunger once, however often the request is retried', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const before = (await p.state()).needs.hunger;
  const k = key('meal');
  const first = await p.act(k, 'needs.eat', { itemId: 'jollof_pack' });
  assert.equal(first.status, 200);
  assert.equal(first.data.result.price, 2000);
  for (let i = 0; i < 3; i++) {
    const retry = await p.act(k, 'needs.eat', { itemId: 'jollof_pack' });
    assert.equal(retry.data.replayed, true);
    assert.equal(retry.data.result.receiptId, first.data.result.receiptId);
  }
  const s = await p.state();
  assert.equal(s.wallet.balance, STARTER - 2000);
  assert.equal(s.needs.hunger, Math.min(100, before + MEALS.jollof_pack.satiety));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM purchase_receipts WHERE account_id = $1', [p.id])).rows[0].n, 1);
  // the same key for a different request is refused, not run
  const reused = await p.act(k, 'needs.eat', { itemId: 'water' });
  assert.equal(reused.status, 409);
  assert.equal(reused.data.code, 'request_key_reused');
  assert.equal((await p.state()).wallet.balance, STARTER - 2000);
});

test('not enough money is refused cleanly, nothing is written, and the refusal replays', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await p.act(key('o'), 'origin.choose', { originId: 'hustler' }); // ₦15,000
  for (let i = 0; i < 7; i++) assert.equal((await p.act(key('m'), 'needs.eat', { itemId: 'jollof_pack' })).status, 200);
  const k = key('broke');
  const refused = await p.act(k, 'needs.eat', { itemId: 'jollof_pack' }); // ₦1,000 left
  assert.equal(refused.status, 422);
  assert.equal(refused.data.reason, 'insufficient_funds');
  assert.deepEqual(refused.data.details, { balance: 1000, needed: 2000 });
  assert.equal((await p.act(k, 'needs.eat', { itemId: 'jollof_pack' })).data.reason, 'insufficient_funds');
  const s = await p.state();
  assert.equal(s.wallet.balance, 1000);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM purchase_receipts WHERE account_id = $1', [p.id])).rows[0].n, 7);
  assert.ok(await walletMatchesLedger(db));
  // something affordable still works: no need is left without an affordable recovery (water ₦200, washing and sleep free)
  assert.equal((await p.act(key('m'), 'needs.eat', { itemId: 'noodles' })).status, 200);
});

test('a screen showing old money cannot spend: stale wallet revision is a recoverable conflict, not stored', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const shown = (await p.state()).wallet.revision;
  await p.act(key('m'), 'needs.eat', { itemId: 'water' });
  const k = key('stale');
  const stale = await p.act(k, 'needs.eat', { itemId: 'suya_wrap' }, { expectedWalletRevision: shown });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.code, 'stale_revision');
  assert.equal(stale.data.wallet.revision, shown + 1);
  assert.equal((await call('/api/game/actions/' + k, { token: p.token })).status, 404, 'a conflict is not an action');
  const ok = await p.act(k, 'needs.eat', { itemId: 'suya_wrap' }, { expectedWalletRevision: stale.data.wallet.revision });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.wallet.revision, shown + 2);
});

test('needs decay with a bounded catch-up and never past the floor while away; sleep and wash apply once', { skip: skipLite }, async () => {
  // the rule itself
  const h = 3_600_000;
  assert.deepEqual(catchUp(START, 0, 2 * h), { ...START, energy: 72, hunger: 58, hygiene: 74, comfort: 68, social: 58, stress: 22, motivation: 68 });
  const away = catchUp(START, 0, 72 * h);
  assert.deepEqual(away, catchUp(START, 0, MAX_CATCH_UP_HOURS * h), 'three days away counts as the cap');
  for (const [need, v] of Object.entries(away)) assert.ok(need === 'stress' ? v <= 75 : v >= Math.min(START[need], FLOOR), need);

  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await p.state();
  await db.query(`UPDATE player_needs SET as_of = clock_timestamp() - interval '3 days' WHERE account_id = $1`, [p.id]);
  const s = await p.state();
  assert.equal(s.needs.hunger, FLOOR, 'three days away: hunger stops at the floor, no offline penalty past it');
  assert.equal(s.needs.energy, START.energy - 4 * MAX_CATCH_UP_HOURS);

  const sleepKey = key('sleep');
  const slept = await p.act(sleepKey, 'needs.sleep', { hours: 8 });
  assert.equal(slept.status, 200);
  await p.act(sleepKey, 'needs.sleep', { hours: 8 });
  const washKey = key('wash');
  await p.act(washKey, 'needs.wash');
  await p.act(washKey, 'needs.wash');
  const { rows: [n] } = await db.query('SELECT revision FROM player_needs WHERE account_id = $1', [p.id]);
  assert.equal(Number(n.revision), 2, 'one sleep and one wash, each applied once');
  const after = await p.state();
  assert.equal(after.needs.hygiene, 100);
  assert.equal(after.needs.energy, Math.min(100, s.needs.energy + 96));
  assert.equal(after.wallet.balance, STARTER, 'sleeping and washing at home are free');
  assert.equal((await p.act(key('s'), 'needs.sleep', { hours: 0 })).status, 400);
});

test('the parcel shift pays its wage once, with one receipt, through accept, collect and deliver', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const accepted = await p.act(key('acc'), 'job.accept', { jobId: 'job_parcel_01' });
  assert.equal(accepted.status, 200);
  const attemptId = accepted.data.result.attemptId;
  assert.equal((await p.act(key('acc'), 'job.accept', { jobId: 'job_parcel_01' })).data.reason, 'job_already_active');
  assert.equal((await p.act(key('d'), 'job.deliver', { attemptId })).data.reason, 'wrong_step', 'deliver before collect is refused');
  assert.equal((await p.act(key('c'), 'job.collect', { attemptId })).data.reason, 'position_unknown', 'nowhere yet');
  await atDesk(db, p.id);
  assert.equal((await p.act(key('c'), 'job.collect', { attemptId })).data.reason, 'too_far', 'the parcel is at the counter');
  await atCounter(db, p.id);
  assert.equal((await p.act(key('c'), 'job.collect', { attemptId })).status, 200);
  assert.equal((await p.act(key('d'), 'job.deliver', { attemptId })).data.reason, 'too_far', 'it is delivered at the desk');
  await atDesk(db, p.id);
  assert.deepEqual((await p.state()).job, { attemptId, jobId: 'job_parcel_01', state: 'collected' });
  const k = key('deliver');
  const paid = await p.act(k, 'job.deliver', { attemptId });
  assert.equal(paid.status, 200);
  assert.equal(paid.data.result.wage, JOBS.job_parcel_01.wage);
  assert.equal(paid.data.wallet.balance, STARTER + 3500);
  assert.equal((await p.act(k, 'job.deliver', { attemptId })).data.result.receiptId, paid.data.result.receiptId);
  const twice = await p.act(key('deliver'), 'job.deliver', { attemptId });
  assert.equal(twice.data.reason, 'already_paid');
  assert.equal((await p.state()).wallet.balance, STARTER + 3500);
  assert.equal((await p.state()).job, null);
  // another player cannot touch this attempt
  const q = await player(call);
  assert.equal((await q.act(key('x'), 'job.cancel', { attemptId })).data.reason, 'unknown_attempt');
  // a new shift can be taken and cancelled without pay
  const next = (await p.act(key('acc'), 'job.accept', { jobId: 'job_parcel_01' })).data.result.attemptId;
  assert.equal((await p.act(key('cx'), 'job.cancel', { attemptId: next })).data.result.state, 'cancelled');
  assert.deepEqual((await ledger(db, p.id)).filter(([id]) => id.startsWith('tx_wage_')).length, 1);
  assert.ok(await walletMatchesLedger(db));
});

test('lost reply and restart mid-day: every outcome can be read back, and replaying the whole day changes nothing', { skip: skipLite }, async () => {
  const db = await liteDb();
  let call = await gameServer(db);
  const p = await player(call);
  const day = [
    [key('origin'), 'origin.choose', { originId: 'family_provider' }],
    [key('meal'), 'needs.eat', { itemId: 'meat_pie' }],
    [key('wash'), 'needs.wash', {}],
    [key('accept'), 'job.accept', { jobId: 'job_parcel_01' }],
  ];
  const outcomes = [];
  for (const [k, kind, params] of day) outcomes.push((await p.act(k, kind, params)).data);
  const attemptId = outcomes[3].result.attemptId;
  day.push([key('collect'), 'job.collect', { attemptId }], [key('deliver'), 'job.deliver', { attemptId }], [key('sleep'), 'needs.sleep', { hours: 7 }]);
  for (const [k, kind, params] of day.slice(4)) {
    if (kind === 'job.collect') await atCounter(db, p.id);
    if (kind === 'job.deliver') await atDesk(db, p.id);
    outcomes.push((await p.act(k, kind, params)).data);
  }
  const before = { ledger: await ledger(db, p.id), state: await p.state() };
  assert.equal(before.state.wallet.balance, 20000 - 700 + 3500);

  await call.close();
  call = await gameServer(db); // the server restarts
  for (const [i, [k]] of day.entries()) {
    const read = await call('/api/game/actions/' + k, { token: p.token });
    assert.equal(read.status, 200);
    assert.equal(read.data.actionId, outcomes[i].actionId, 'a lost reply can be read back');
  }
  // the client restarts too and resends every request of the day
  for (const [k, kind, params] of day) {
    const replay = await call('/api/game/actions', { method: 'POST', token: p.token, body: { requestKey: k, kind, params } });
    assert.equal(replay.data.replayed, true);
  }
  assert.deepEqual(await ledger(db, p.id), before.ledger, 'meal, wash, rent-free sleep and wage each applied exactly once');
  const after = await call('/api/game/state', { token: p.token });
  assert.equal(after.data.wallet.balance, before.state.wallet.balance);
  assert.equal(after.data.wallet.revision, before.state.wallet.revision);
  assert.equal((await call('/api/game/actions/' + key('never'), { token: p.token })).status, 404);
});

test('save version 2 may not carry the wallet; a version 1 wallet is never applied', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const base = { location: 'wuse-2', savedAt: Date.now(), player: { x: 1, y: 0, z: 2, yaw: 0 }, vehicles: {} };
  const bad = await call('/api/accounts/save', { method: 'PUT', token: p.token, body: { ...base, version: 2, economy: { wallet: 9_000_000 } } });
  assert.equal(bad.status, 400);
  assert.equal((await call('/api/accounts/save', { method: 'PUT', token: p.token, body: { ...base, version: 2, economy: { inventory: {} } } })).status, 200);
  assert.equal((await call('/api/accounts/me', { token: p.token })).data.save.version, 2);
  const v1 = { ...base, version: 1, savedAt: Date.now() + 1, economy: { wallet: 9_000_000, transactions: [] } };
  assert.equal((await call('/api/accounts/save', { method: 'PUT', token: p.token, body: v1 })).status, 200, 'older clients still save');
  assert.equal((await p.state()).wallet.balance, STARTER, 'the server never takes money from a save');
});

test('one wallet writer: no other server file writes a wallet or its ledger', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== 'node_modules') walk(join(dir, entry.name));
      else if (entry.name.endsWith('.mjs')) files.push(join(dir, entry.name));
    }
  };
  walk(join(ROOT, 'apps/server'));
  const writers = files.filter((f) => /UPDATE\s+accounts\s+SET[^`]*\bwallet\s*=|INSERT\s+INTO\s+wallet_transactions/i.test(readFileSync(f, 'utf8')))
    .map((f) => relative(ROOT, f).replaceAll('\\', '/'));
  assert.deepEqual(writers, ['apps/server/game/wallet.mjs']);
});

test("the server's prices, wage and origins are the game's own", async () => {
  const economy = readFileSync(join(ROOT, 'apps/client/src/gameplay/demoEconomy.ts'), 'utf8');
  for (const meal of Object.values(MEALS)) {
    const line = economy.split('\n').find((l) => l.includes(`id: '${meal.id}'`));
    assert.ok(line, meal.id + ' is in the game');
    assert.equal(Number(/price: ([\d_]+)/.exec(line)[1].replaceAll('_', '')), meal.price, meal.id);
    assert.ok(line.includes(`name: '${meal.name}'`), meal.id + ' name');
  }
  const job = /export const DELIVERY_JOB[\s\S]*?id: '([^']+)'[\s\S]*?wage: ([\d_]+)/.exec(economy);
  assert.equal(JOBS[job[1]].wage, Number(job[2]));
  const origins = join(ROOT, 'packages/shared/src/origins.ts');
  if (!existsSync(origins)) return; // the origins table is another session's uncommitted file on 22 Dec
  const { ORIGINS } = await import(pathToFileURL(origins).href);
  assert.deepEqual(Object.fromEntries(Object.values(ORIGINS).map((o) => [o.id, o.balance])), ORIGIN_BALANCE);
});

/* ---- races between server processes, on a real PostgreSQL server ---- */

test('real PostgreSQL: two competing claims for one wage, from two server processes, pay once', { skip: skipReal }, async () => {
  const real = await realDb();
  const one = await gameServer(real.db);
  const two = await gameServer(real.open());
  const p = await player(one);
  const attemptId = (await p.act(key('a'), 'job.accept', { jobId: 'job_parcel_01' })).data.result.attemptId;
  await atCounter(real.db, p.id);
  await p.act(key('c'), 'job.collect', { attemptId });
  await atDesk(real.db, p.id);
  const deliver = (call, k) => call('/api/game/actions', { method: 'POST', token: p.token, body: { requestKey: k, kind: 'job.deliver', params: { attemptId } } });
  const results = await Promise.all([deliver(one, key('d1')), deliver(two, key('d2')), deliver(one, key('d3')), deliver(two, key('d4'))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 422, 422, 422]);
  assert.ok(results.filter((r) => r.status === 422).every((r) => r.data.reason === 'already_paid'));
  // the same request sent to both processes at once: one action, one answer
  const k = key('meal');
  const same = await Promise.all([one, two].map((call) => call('/api/game/actions', { method: 'POST', token: p.token,
    body: { requestKey: k, kind: 'needs.eat', params: { itemId: 'zobo' } } })));
  assert.equal(same[0].data.actionId, same[1].data.actionId);
  assert.deepEqual(same.map((r) => Boolean(r.data.replayed)).sort(), [false, true]);
  assert.equal((await p.state()).wallet.balance, STARTER + 3500 - 400);
  assert.ok(await walletMatchesLedger(real.db));
});

test('real PostgreSQL: parallel purchases never take a wallet below zero', { skip: skipReal }, async () => {
  const real = await realDb();
  const one = await gameServer(real.db);
  const two = await gameServer(real.open());
  const p = await player(one);
  await p.act(key('o'), 'origin.choose', { originId: 'hustler' }); // ₦15,000
  const buy = (call) => call('/api/game/actions', { method: 'POST', token: p.token, body: { requestKey: key('b'), kind: 'needs.eat', params: { itemId: 'jollof_pack' } } });
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => buy(i % 2 ? one : two)));
  assert.equal(results.filter((r) => r.status === 200).length, 7, '₦15,000 buys seven ₦2,000 meals');
  assert.ok(results.filter((r) => r.status !== 200).every((r) => r.data.reason === 'insufficient_funds'));
  assert.equal((await p.state()).wallet.balance, 1000);
  assert.ok(await walletMatchesLedger(real.db));
});
