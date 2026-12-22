/**
 * INT-01: two players acting on each other at the same moment, through two server processes
 * (docs/BACKEND_STABILISATION_INT01.md). Shared rent above all: no server errors, no payment lost or taken twice, never
 * more than the rent, and every wallet equal to its ledger.
 *
 *   PG_TEST_URL=... node --test tools/reconcile/rent-concurrency.test.mjs
 *
 * The races need a real PostgreSQL server (testkit.mjs); the rules alone also run on PGlite.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { postWallet } from '../../apps/server/game/wallet.mjs';
import { HOMES, RENT_WEEK } from '../../apps/server/game/ownershipCatalogue.mjs';
import { lockPlayers } from '../../apps/server/game/locks.mjs';
import { stepHomes } from '../../apps/server/game/ownership.mjs';
import { atCounter, atDesk, closeAll, nextGameDay, liteDb, realDb, serve, skipLite, skipReal } from './testkit.mjs';

after(closeAll);
const STARTER = 25000;
const RENT = HOMES.slum_room.weeklyRent;
const ROUNDS = 100;
let serial = 0;

function gameServer(db) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER });
  const game = createGameHandler({ db });
  return serve(Object.assign((req, res, next) => accounts(req, res, () => game(req, res, next)), { close: accounts.close }));
}
const key = () => 'race-' + (++serial) + '-' + Math.random().toString(36).slice(2, 10);

/** A player who can speak to any of the servers: act(server, kind, params, requestKey?). */
async function player(servers) {
  const name = 'rc_' + (++serial) + '_' + Math.random().toString(36).slice(2, 6);
  const { data, status } = await servers[0]('/api/accounts/signup', { method: 'POST',
    body: { username: name, password: 'test-only password!', age: 25, fullName: 'Test Player', location: 'Abuja', state: 'FCT' } });
  assert.equal(status, 201, JSON.stringify(data));
  const p = { name, id: data.account.id,
    act: (server, kind, params = {}, requestKey = key()) => servers[server]('/api/game/actions', { method: 'POST', token: data.token, body: { requestKey, kind, params } }),
    get: (path) => servers[0](path, { token: data.token }),
    clock: (server = 0) => servers[server]('/api/game/clock', { method: 'POST', token: data.token, body: { minute: 0 } }) };
  assert.equal((await p.clock()).status, 200); // the slum room, first week free
  return p;
}
async function befriend(a, b) {
  const { data } = await a.act(0, 'friend.invite', { username: b.name });
  assert.equal((await b.act(0, 'friend.answer', { requestId: data.result.requestId, accept: true })).status, 200);
}
/** `owner` lets `guest` help with the slum room's rent. */
async function letHelp(owner, guest) {
  const { data } = await owner.act(0, 'home.share', { homeId: 'slum_room', username: guest.name, permissions: { payRent: true } });
  assert.equal((await guest.act(0, 'home.share_answer', { shareId: data.result.shareId, accept: true })).status, 200);
  return data.result.shareId;
}
const grant = (db, p, amount) => db.transaction((tx) => postWallet(tx, p.id, { id: 'tx_test_' + (++serial), amount, description: 'Test money' }));
/** The week's rent falls due and is paid: friends' money first, the rest from the owner. Help starts again from nothing. */
async function newWeek(db, ...owners) {
  for (const p of owners) {
    await db.transaction(async (tx) => {
      await lockPlayers(tx, [p.id]);
      const { rows: [h] } = await tx.query(`SELECT paid_through FROM player_homes WHERE account_id = $1 AND tenure = 'rent'`, [p.id]);
      const events = await stepHomes(tx, p.id, h.paid_through + 1);
      assert.deepEqual(events.map((e) => [e.kind, e.through]), [['paid', h.paid_through + RENT_WEEK]]);
    });
  }
}
const balances = async (db, ...players) => {
  const { rows } = await db.query('SELECT id, wallet::bigint AS wallet FROM accounts');
  return players.map((p) => Number(rows.find((r) => r.id === p.id).wallet));
};
/** Every wallet equals its ledger and none is negative; every rent-help payment has its receipt and its contribution. */
async function reconciled(db) {
  const { rows: wallets } = await db.query(`SELECT a.id FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id
    GROUP BY a.id, a.wallet HAVING a.wallet::bigint <> coalesce(sum(t.amount), 0) OR a.wallet::bigint < 0`);
  assert.deepEqual(wallets, [], 'every wallet equals its ledger');
  const { rows: [sums] } = await db.query(`SELECT (SELECT coalesce(-sum(amount), 0)::bigint FROM wallet_transactions WHERE metadata ? 'shareId') AS charged,
    (SELECT coalesce(sum(amount), 0)::bigint FROM home_rent_contributions) AS contributed,
    (SELECT coalesce(sum(amount), 0)::bigint FROM home_rent_contributions WHERE state = 'used') AS used,
    (SELECT coalesce(sum(from_friends), 0)::bigint FROM home_rent_payments) AS paid,
    (SELECT coalesce(sum(amount), 0)::bigint FROM home_rent_contributions WHERE state = 'refunded') AS refunded,
    (SELECT coalesce(sum(amount), 0)::bigint FROM wallet_pending_credits) AS credits`);
  assert.equal(String(sums.charged), String(sums.contributed), 'what guests paid is what the rents received');
  assert.equal(String(sums.used), String(sums.paid), 'and what was used is what the rents were paid with');
  assert.equal(String(sums.refunded), String(sums.credits), 'and the rest was given back');
  const { rows: receipts } = await db.query(`SELECT t.id FROM wallet_transactions t LEFT JOIN purchase_receipts r
      ON r.account_id = t.account_id AND r.transaction_id = t.id WHERE t.metadata ? 'shareId'
    GROUP BY t.id, t.account_id, t.amount HAVING count(r.receipt_id) <> 1 OR bool_or((r.receipt->>'amount')::bigint <> -t.amount)`);
  assert.deepEqual(receipts, [], 'every payment has one receipt for its amount');
  const { rows: over } = await db.query(`SELECT owner_id, due_day FROM home_rent_contributions WHERE state <> 'refunded'
    GROUP BY owner_id, tenancy, due_day HAVING sum(amount) > $1`, [RENT]);
  assert.deepEqual(over, [], 'nobody gives more than the rent');
  const { rows: short } = await db.query('SELECT owner_id FROM home_rent_payments WHERE total <> $1', [RENT]);
  assert.deepEqual(short, [], 'every week was paid in full');
}
/** Deadlocks PostgreSQL had to break in this database (its statistics arrive a moment later). */
async function deadlocks(db) {
  await new Promise((done) => setTimeout(done, 1500));
  return Number((await db.query('SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()')).rows[0].deadlocks);
}
async function twoServers() {
  const real = await realDb();
  return { db: real.db, servers: [await gameServer(real.db), await gameServer(real.open())] };
}
const only = (answers, status) => answers.filter((r) => r.status === status);
const noErrors = (answers, label) => assert.deepEqual(answers.filter((r) => ![200, 422].includes(r.status)).map((r) => [r.status, r.data]), [], label);

test('rent help: a receipt each, never more than the week\'s rent, a small last part allowed, a new week starts again', { skip: skipLite }, async () => {
  const db = await liteDb();
  const servers = [await gameServer(db)];
  const [a, b] = [await player(servers), await player(servers)];
  await befriend(a, b);
  const shareId = await letHelp(a, b);
  const help = (amount) => b.act(0, 'home.help_rent', { shareId, amount });
  const first = await help(RENT - 50);
  assert.equal(first.data.result.remaining, 50);
  assert.match(first.data.result.receiptId, /^rcpt_/);
  const over = await help(51);
  assert.equal(over.status, 422);
  assert.equal(over.data.reason, 'rent_overpaid');
  assert.equal(over.data.details.remaining, 50);
  assert.equal((await help(49)).status, 400, 'less than ₦100 only when it finishes the rent');
  assert.equal((await help(50)).data.result.remaining, 0);
  assert.equal((await help(100)).data.reason, 'rent_overpaid');
  assert.deepEqual(await balances(db, a, b), [STARTER, STARTER - RENT], 'the owner\'s wallet is not touched');
  await newWeek(db, a);
  assert.deepEqual(await balances(db, a), [STARTER], 'friends covered it all');
  assert.equal((await help(100)).data.result.remaining, RENT - 100);
  for (const bad of [0, -100, 99, 100.5, '100', null, 1e12]) assert.equal((await help(bad)).status, 400, String(bad));
  await reconciled(db);
});

test(`${ROUNDS} rounds of two players paying each other's rent at once through two servers: exact to the naira`, { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [a, b] = [await player(servers), await player(servers)];
  await befriend(a, b);
  const [forA, forB] = [await letHelp(a, b), await letHelp(b, a)];
  for (const p of [a, b]) await grant(db, p, 1_000_000);
  const expected = [STARTER + 1_000_000, STARTER + 1_000_000];
  let payments = 0;
  for (let round = 1; round <= ROUNDS; round++) {
    const twice = key();
    const help = (p, shareId) => (server, amount, requestKey) => p.act(server, 'home.help_rent', { shareId, amount }, requestKey);
    const [bPays, aPays] = [help(b, forA), help(a, forB)];
    const answers = await Promise.all([
      bPays(0, 100), aPays(1, 100), bPays(1, 100), aPays(0, 100),
      bPays(0, 200, twice), bPays(1, 200, twice), bPays(0, 200, twice), // one payment, sent three times
      bPays(1, 1600), bPays(0, 1600), // only one of these fits in what is left of the rent
      aPays(1, 1600), aPays(0, 1600),
      a.clock(1), b.clock(0), a.get('/api/game/state'), b.get('/api/game/social'),
    ]);
    noErrors(answers, 'round ' + round);
    const refused = only(answers, 422);
    assert.deepEqual(refused.map((r) => r.data.reason), ['rent_overpaid', 'rent_overpaid'], 'round ' + round);
    const same = answers.slice(4, 7);
    assert.equal(new Set(same.map((r) => r.data.actionId)).size, 1, 'one action for the repeated request');
    assert.equal(same.filter((r) => r.data.replayed).length, 2);
    // b pays 100 + 100 + 200 + 1600 of a's rent; a pays 100 + 100 + 1600 of b's
    expected[0] -= 1800; expected[1] -= 2000;
    payments += 7;
    assert.deepEqual(await balances(db, a, b), expected, 'round ' + round);
    await newWeek(db, a, b);
    expected[0] -= RENT - 2000; expected[1] -= RENT - 1800;
    assert.deepEqual(await balances(db, a, b), expected, 'each paid only what was left, round ' + round);
  }
  const { rows: [{ n }] } = await db.query(`SELECT count(*)::int AS n FROM home_rent_contributions`);
  assert.equal(n, payments, 'every payment is there, once');
  await reconciled(db);
  assert.equal(await deadlocks(db), 0, 'no deadlock, not even one a retry would hide');
});

test('races against an empty wallet and a permission taken away; another player\'s keys and shares stay theirs', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [owner, guest, other] = [await player(servers), await player(servers), await player(servers)];
  await befriend(owner, guest);
  const shareId = await letHelp(owner, guest);
  await grant(db, guest, 250 - STARTER);
  await grant(db, owner, 1_000_000);
  for (let round = 1; round <= 25; round++) {
    // ₦250 in the wallet, five payments of ₦100: two go through, three are refused with nothing written
    const before = await balances(db, owner);
    const answers = await Promise.all([0, 1, 0, 1, 0].map((s) => guest.act(s, 'home.help_rent', { shareId, amount: 100 })));
    noErrors(answers, 'round ' + round);
    assert.equal(only(answers, 200).length, 2);
    assert.ok(only(answers, 422).every((r) => r.data.reason === 'insufficient_funds'));
    assert.deepEqual(await balances(db, owner, guest), [before[0], 50]);
    await newWeek(db, owner);
    await grant(db, guest, 200);
  }
  await grant(db, guest, 20000);
  let late = 0;
  for (let round = 1; round <= 25; round++) {
    const since = Date.now();
    const answers = await Promise.all([guest.act(0, 'home.help_rent', { shareId, amount: 100 }), guest.act(1, 'home.help_rent', { shareId, amount: 100 }),
      owner.act(round % 2, 'home.share_update', { shareId, permissions: {} }), guest.act(0, 'home.help_rent', { shareId, amount: 100 })]);
    noErrors(answers, 'round ' + round + ' ' + since);
    const { rows: [{ after }] } = await db.query(`SELECT count(*)::int AS after FROM wallet_transactions t, home_shares s
      WHERE s.share_id = $1 AND t.metadata->>'shareId' = $1 AND t.created_at > s.updated_at`, [shareId]);
    assert.equal(after, 0, 'no payment after the permission was taken away');
    assert.ok(only(answers, 422).every((r) => r.data.reason === 'no_permission'));
    late += only(answers, 422).length;
    assert.equal((await owner.act(0, 'home.share_update', { shareId, permissions: { payRent: true } })).status, 200);
    await newWeek(db, owner);
  }
  assert.ok(late > 0, 'some payments did lose the race');
  // the same request key from two players is two separate requests; a share of others is no use to a third player
  const shared = key();
  const [g, o] = await Promise.all([guest.act(0, 'home.help_rent', { shareId, amount: 100 }, shared), other.act(1, 'home.help_rent', { shareId, amount: 100 }, shared)]);
  assert.equal(g.status, 200);
  assert.equal(o.data.reason, 'no_such_share');
  assert.deepEqual(await balances(db, other), [STARTER]);
  assert.equal((await other.get('/api/game/actions/' + shared)).data.actionId, o.data.actionId);
  assert.equal((await owner.get('/api/game/actions/' + shared)).status, 404);
  await reconciled(db);
  assert.equal(await deadlocks(db), 0);
});

test('a payment that fails half way leaves nothing behind, and the same request then goes through once', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [owner, guest] = [await player(servers), await player(servers)];
  await befriend(owner, guest);
  const shareId = await letHelp(owner, guest);
  // the database refuses the receipt: the last write of all, after the wallet and the rent have changed
  await db.query(`CREATE FUNCTION break_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`);
  await db.query(`CREATE TRIGGER break_receipt BEFORE INSERT ON purchase_receipts FOR EACH ROW WHEN (NEW.account_id = '${guest.id}') EXECUTE FUNCTION break_receipt()`);
  const requestKey = key();
  const quiet = console.error;
  console.error = () => {};
  const failed = await guest.act(0, 'home.help_rent', { shareId, amount: 500 }, requestKey).finally(() => { console.error = quiet; });
  assert.equal(failed.status, 500);
  assert.deepEqual(Object.keys(failed.data), ['message'], 'the answer says nothing about the database');
  assert.deepEqual(await balances(db, owner, guest), [STARTER, STARTER]);
  assert.equal((await guest.get('/api/game/actions/' + requestKey)).status, 404, 'known not to have happened');
  await db.query('DROP TRIGGER break_receipt ON purchase_receipts');
  const answers = await Promise.all([0, 1, 1, 0].map((s) => guest.act(s, 'home.help_rent', { shareId, amount: 500 }, requestKey)));
  assert.ok(answers.every((r) => r.status === 200));
  assert.deepEqual(await balances(db, owner, guest), [STARTER, STARTER - 500]);
  await reconciled(db);
});

test('every other two-player action, both ways at once, 25 rounds: no server error and no deadlock', { skip: skipReal }, async () => {
  const { db, servers } = await twoServers();
  const [a, b] = [await player(servers), await player(servers)];
  const both = async (label, work) => { const r = await Promise.all([work(a, b, 0), work(b, a, 1), work(a, b, 1), work(b, a, 0)]); noErrors(r, label); return r; };
  for (let round = 1; round <= 25; round++) {
    await both('invite ' + round, (p, q, s) => p.act(s, 'friend.invite', { username: q.name }));
    const social = (await a.get('/api/game/social')).data;
    assert.deepEqual(social.friends.map((f) => f.username), [b.name], 'asked both ways: friends');
    await both('mute and report ' + round, (p, q, s) => (s ? p.act(s, 'player.mute', { username: q.name }) : p.act(s, 'player.report', { username: q.name, category: 'other' })));
    const shares = await both('share ' + round, (p, q, s) => p.act(s, 'home.share', { homeId: 'slum_room', username: q.name }));
    assert.equal(only(shares, 200).length, 2);
    const runs = await both('activity ' + round, (p, q, s) => p.act(s, 'activity.invite', { username: q.name }));
    assert.equal(only(runs, 200).length, 1, 'one run between them');
    const { activityId } = only(runs, 200)[0].data.result;
    await both('answer ' + round, (p, q, s) => p.act(s, 'activity.answer', { activityId, accept: true }));
    for (const p of [a, b]) { await nextGameDay(db, p.id); await atCounter(db, p.id); }
    await both('collect ' + round, (p, q, s) => p.act(s, 'activity.collect', { activityId }));
    for (const p of [a, b]) await atDesk(db, p.id);
    const paid = await both('deliver ' + round, (p, q, s) => p.act(s, 'activity.deliver', { activityId }));
    assert.equal(only(paid, 200).length, 2, 'one wage each');
    await both(`part ${round}`, (p, q, s) => (s ? p.act(s, 'player.block', { username: q.name }) : p.act(s, 'friend.remove', { username: q.name })));
    const { rows: [left] } = await db.query('SELECT (SELECT count(*)::int FROM player_friends) AS friends, (SELECT count(*)::int FROM home_shares) AS shares');
    assert.deepEqual(left, { friends: 0, shares: 0 });
    await both(`unblock ${round}`, (p, q, s) => p.act(s, 'player.unblock', { username: q.name }));
  }
  await reconciled(db);
  assert.equal(await deadlocks(db), 0);
});
