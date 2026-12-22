/**
 * INT-02: money under pressure (docs/INT02_UNIFIED_ECONOMY_PLAN.md): two server processes on one real PostgreSQL
 * database, everything at once. Every test ends with each wallet equal to its ledger and no deadlock.
 *
 *   PG_TEST_URL=... node --test tools/reconcile/economy-races.test.mjs
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { PLACES } from '../../apps/server/game/places.mjs';
import { postOpenings } from './post-opening-balances.mjs';
import { closeAll, realDb, skipReal, standAt } from './testkit.mjs';
import { STARTER, befriend, credit, debit, deviceSave, earn, gameServer, key, ok, player, reconciled } from './economykit.mjs';

after(closeAll);
async function twoServers() {
  const real = await realDb();
  return { db: real.db, servers: [await gameServer(real.db), await gameServer(real.open())] };
}
const count = (answers, status) => answers.filter((r) => r.status === status).length;
const reasons = (answers) => answers.filter((r) => r.status === 422).map((r) => r.data.reason);
const noErrors = (answers) => assert.deepEqual(answers.filter((r) => ![200, 422].includes(r.status)).map((r) => [r.status, r.data]), []);
async function settled(db) {
  await reconciled(db);
  await new Promise((done) => setTimeout(done, 1500));
  assert.equal(Number((await db.query('SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()')).rows[0].deadlocks), 0, 'no deadlock');
}

test('purchases at once from two servers: the wallet stops at zero, goods match charges, one key is one purchase', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const p = await player(servers);
  for (let round = 0; round < 20; round++) {
    await earn(db, p, 5000 - await p.balance());
    const before = (await p.get('/api/game/belongings')).data.bag.jollof_pack ?? 0;
    const k = key();
    const buy = (server, more = {}) => p.act('shop.checkout', { shopId: 'mama_chidi', lines: { jollof_pack: 1 } }, { server, ...more });
    const answers = await Promise.all([buy(0), buy(1), buy(0), buy(1), buy(0, { key: k }), buy(1, { key: k }), buy(1, { key: k })]);
    noErrors(answers);
    assert.equal(new Set(answers.slice(4).map((r) => r.data.actionId)).size, 1);
    const bought = new Set(answers.filter((r) => r.status === 200).map((r) => r.data.actionId)).size;
    assert.equal(bought, 2, '₦5,000 buys two at ₦2,000');
    assert.ok(reasons(answers).every((r) => r === 'insufficient_funds'));
    assert.equal(await p.balance(), 1000);
    assert.equal((await p.get('/api/game/belongings')).data.bag.jollof_pack, before + 2);
  }
  // a thing sold once is sold once
  await earn(db, p, 100_000);
  const once = await Promise.all([0, 1, 0, 1].map((server) => p.act('outfit.buy', { outfitId: 'm_top_1' }, { server })));
  assert.deepEqual([count(once, 200), reasons(once)], [1, ['already_owned', 'already_owned', 'already_owned']]);
  // two screens showing the same money: one spends, the other is told
  const { revision } = (await p.get('/api/game/state')).data.wallet;
  const stale = await Promise.all([0, 1].map((server) => p.act('tip.give', { recipientId: 'street_vendor' }, { server, expected: revision })));
  assert.deepEqual(stale.map((r) => r.status).sort(), [200, 409]);
  assert.equal(stale.find((r) => r.status === 409).data.code, 'stale_revision');
  await settled(db);
});

test('transfers both ways at once: nothing lost or made, one confirmation is one payment, the day\'s limit holds', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [a, b] = [await player(servers), await player(servers)];
  await befriend(db, a, b);
  for (const p of [a, b]) await earn(db, p, 100_000);
  const total = 2 * (STARTER + 100_000);
  for (let round = 0; round < 15; round++) {
    const [x, y] = await Promise.all([a.act('transfer.prepare', { username: b.name, amount: 1000 }), b.act('transfer.prepare', { username: a.name, amount: 700 }, { server: 1 })]);
    const k = key();
    const send = (p, t, server, more = {}) => p.act('transfer.confirm', { transferId: t.data.result.transferId, username: t.data.result.to, amount: t.data.result.amount }, { server, ...more });
    const answers = await Promise.all([send(a, x, 0), send(a, x, 1), send(b, y, 1, { key: k }), send(b, y, 0, { key: k }), send(b, y, 1)]);
    noErrors(answers);
    assert.equal(count(answers.slice(0, 2), 200), 1);
    assert.equal(new Set(answers.slice(2).filter((r) => r.status === 200).map((r) => r.data.actionId)).size, 1);
    assert.ok(reasons(answers).every((r) => r === 'already_paid'));
    const now = [await a.balance(), await b.balance()];
    assert.deepEqual(now, [STARTER + 100_000 - 300 * (round + 1), STARTER + 100_000 + 300 * (round + 1)]);
    assert.equal(now[0] + now[1], total);
  }
  // ₦15,000 sent already: only one of two ₦20,000 fits in ₦50,000. A second prepare replaces the first
  const { data: { result: t } } = await a.act('transfer.prepare', { username: b.name, amount: 20_000 });
  await ok(a.act('transfer.confirm', { transferId: t.transferId, username: b.name, amount: 20_000 }));
  const more = await Promise.all([0, 1].map((server) => a.act('transfer.prepare', { username: b.name, amount: 15_000 }, { server })));
  const last = await Promise.all(more.map((r, server) => a.act('transfer.confirm', { transferId: r.data.result.transferId, username: b.name, amount: 15_000 }, { server })));
  assert.deepEqual([count(last, 200), reasons(last)], [1, ['transfer_closed']]);
  assert.deepEqual((await a.act('transfer.prepare', { username: b.name, amount: 1 })).data.reason, 'transfer_limit');
  // a block at the same moment as a confirmation: whichever is first, never half
  await db.query(`UPDATE player_transfers SET sent_at = sent_at - interval '25 hours' WHERE status = 'sent'`);
  const u = (await a.act('transfer.prepare', { username: b.name, amount: 500 })).data.result;
  const before = await a.balance();
  const race = await Promise.all([a.act('transfer.confirm', { transferId: u.transferId, username: b.name, amount: 500 }), b.act('player.block', { username: a.name }, { server: 1 })]);
  noErrors(race);
  assert.equal(await a.balance(), before - (race[0].status === 200 ? 500 : 0));
  assert.equal(await a.balance() + await b.balance(), total);
  await settled(db);
});

test('an interrupted request leaves nothing, or its whole answer to be read back; the same key then settles it once', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [a, b] = [await player(servers), await player(servers)];
  await befriend(db, a, b);
  await earn(db, a, 50_000);
  const t = (await a.act('transfer.prepare', { username: b.name, amount: 9000 })).data.result;
  const cases = [
    ['shop.checkout', { shopId: 'mama_chidi', lines: { zobo: 1 } }, 'player_items', 400], ['shop.checkout', { shopId: 'mama_chidi', lines: { zobo: 1 } }, 'purchase_receipts', 400],
    ['service.buy', { serviceId: 'crew_recruit', name: 'Musa', role: 'Driver' }, 'player_entitlements', 2000], ['restaurant.order', { fulfilment: 'dine_in', lines: { r_water: 1 } }, 'restaurant_orders', 300],
    ['music.record', { title: 'A', artist: 'B', genre: 'alte' }, 'player_tracks', 2500], ['outfit.buy', { outfitId: 'f_top_1' }, 'player_standing', 8500],
    ['transfer.confirm', { transferId: t.transferId, username: b.name, amount: 9000 }, 'player_transfers', 9000], ['tip.give', { recipientId: 'street_vendor' }, 'game_actions', 1000],
  ];
  await db.query(`CREATE FUNCTION break_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`);
  for (const [kind, params, table, cost] of cases) {
    const before = [await a.balance(), await b.balance(), JSON.stringify((await a.get('/api/game/belongings')).data)];
    await db.query(`CREATE TRIGGER break_write BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION break_write()`);
    const k = key(), quiet = console.error;
    console.error = () => {};
    const failed = await a.act(kind, params, { key: k }).finally(() => { console.error = quiet; });
    await db.query(`DROP TRIGGER break_write ON ${table}`);
    assert.equal(failed.status, 500, kind);
    assert.deepEqual([await a.balance(), await b.balance(), JSON.stringify((await a.get('/api/game/belongings')).data)], before, `${kind}: nothing kept when ${table} fails`);
    assert.equal((await a.get('/api/game/actions/' + k)).status, 404);
    // the client asks again, twice, on both servers
    const retry = await Promise.all([0, 1].map((server) => a.act(kind, params, { key: k, server })));
    assert.deepEqual(retry.map((r) => r.status), [200, 200], kind);
    assert.equal(retry[0].data.actionId, retry[1].data.actionId);
    assert.equal(await a.balance(), before[0] - cost, kind);
    assert.equal((await a.get('/api/game/actions/' + k, 1)).data.actionId, retry[0].data.actionId, 'a lost answer can be read back');
  }
  await settled(db);
});

test('pay raced from two servers: one mission, one day\'s royalties, each once', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const p = await player(servers);
  const starts = await Promise.all([0, 1, 0, 1].map((server) => p.act('mission.start', { missionId: 'corporate_merger' }, { server })));
  assert.deepEqual([count(starts, 200), reasons(starts)], [1, ['mission_active', 'mission_active', 'mission_active']]);
  const m = starts.find((r) => r.status === 200).data.result;
  for (const [i, s] of m.steps.entries()) {
    await standAt(db, p.id, PLACES[s.placeId]);
    await db.query(`UPDATE mission_runs SET step_at = step_at - interval '1 hour'`);
    const tries = await Promise.all([0, 1, 0, 1].map((server) => p.act('mission.step', { runId: m.runId, step: i }, { server })));
    noErrors(tries);
    assert.equal(count(tries, 200), 1, 'step ' + i);
  }
  assert.equal(await p.balance(), STARTER + 12_000);
  const { trackId } = await ok(p.act('music.record', { title: 'A', artist: 'B', genre: 'alte' }));
  const promoted = await Promise.all([0, 1, 0].map((server) => p.act('music.promote', { trackId }, { server })));
  assert.deepEqual([count(promoted, 200), reasons(promoted)], [1, ['already_promoted', 'already_promoted']]);
  const claims = await Promise.all([0, 1, 0, 1].map((server) => p.act('music.claim', {}, { server })));
  assert.equal(count(claims, 200), 1);
  assert.equal(await p.balance(), STARTER + 12_000 - 3500 + 4100);
  await settled(db);
});

test('a guest converts once, however many devices ask; a pass serves one account; openings run twice at once post once', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const pass = async () => { const { data } = await servers[0]('/api/game/guest-pass', { method: 'POST', body: {} }); await db.query(`UPDATE guest_passes SET created_at = created_at - interval '1 day'`); return data.guestPass; };
  const guestSave = deviceSave({ origin: 'connected_citizen', entries: [debit('mama_chidi', 2000), credit('abuja_express', 3500)] });
  for (let round = 0; round < 5; round++) {
    const p = await player(servers);
    await p.save(guestSave);
    const passes = [await pass(), await pass()];
    const answers = await Promise.all([0, 1, 0, 1].map((server) => p.act('guest.convert', { guestPass: passes[server] }, { server })));
    noErrors(answers);
    assert.deepEqual([count(answers, 200), reasons(answers)], [1, ['already_converted', 'already_converted', 'already_converted']]);
    assert.equal(await p.balance(), 15_000);
  }
  const [x, y] = [await player(servers), await player(servers)];
  for (const p of [x, y]) await p.save(guestSave);
  const guestPass = await pass();
  const both = await Promise.all([x.act('guest.convert', { guestPass }), y.act('guest.convert', { guestPass }, { server: 1 })]);
  assert.deepEqual([count(both, 200), reasons(both)], [1, ['pass_used']]);
  const old = await player(servers);
  await old.save(deviceSave({ entries: [credit('abuja_express', 3500)] }));
  const runs = await Promise.all([postOpenings(db), postOpenings(db)]);
  // `old`, and the one of x and y whose conversion was refused: each posted by one of the two runs only
  assert.deepEqual([runs.reduce((n, r) => n + r.posted, 0), runs.reduce((n, r) => n + r.nairaPosted, 0)], [2, 28_500 + guestSave.economy.balance]);
  assert.equal(await old.balance(), 28_500);
  await settled(db);
});
