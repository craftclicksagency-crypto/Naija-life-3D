/**
 * Roadmap M5 on the server (docs/SOCIAL_BUSINESS_SERVER_M5.md): social life, sharing a home, shared activities, the
 * tailor's business and achievements, on disposable databases.
 *
 *   node --test tools/reconcile/social-business.test.mjs
 *
 * PGlite always (see testkit.mjs); two server processes racing two players also on a real PostgreSQL server (PG_TEST_URL).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { postWallet } from '../../apps/server/game/wallet.mjs';
import { GARMENTS, TAILOR, CUSTOMER } from '../../apps/server/game/business.mjs';
import { NPCS } from '../../apps/server/game/social.mjs';
import { JOBS } from '../../apps/server/game/catalogue.mjs';
import { NEIGHBOUR_ROSTER } from '../../apps/client/src/gameplay/housing.ts';
import { COMPANIONS } from '../../apps/client/src/gameplay/romanceCore.ts';
import { ROOT, atCounter, atDesk, closeAll, nextGameDay, liteDb, realDb, serve, skipLite, skipReal } from './testkit.mjs';

after(closeAll);
const STARTER = 25000;
const WAGE = JOBS.job_parcel_01.wage;
let serial = 0;
/** Private details no other player may ever see. */
const PRIVATE = { fullName: 'Private Fullname', location: 'Secretville', state: 'Hiddenstate' };

function gameServer(db) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER });
  const game = createGameHandler({ db });
  const handler = (req, res, next) => accounts(req, res, () => game(req, res, next));
  handler.close = accounts.close;
  return serve(handler);
}
const key = (label) => (label + '-' + Math.random().toString(36).slice(2) + '-key').slice(0, 80);

async function player(call, { age = 25, name = 'pl_' + (++serial) + '_' + Math.random().toString(36).slice(2, 6) } = {}) {
  const { data, status } = await call('/api/accounts/signup', { method: 'POST',
    body: { username: name, password: 'test-only password!', age, ...PRIVATE } });
  assert.equal(status, 201, JSON.stringify(data));
  return bind(call, data.token, data.account.id, name);
}
function bind(call, token, id, name) {
  const act = (kind, params = {}, requestKey = key(kind.replace(/\./g, '_'))) => call('/api/game/actions', { method: 'POST', token, body: { requestKey, kind, params } });
  const get = async (path) => (await call(path, { token })).data;
  return { token, id, name, act, get, call,
    balance: async () => (await get('/api/game/state')).wallet.balance,
    clock: (minute) => call('/api/game/clock', { method: 'POST', token, body: { minute } }) };
}
const grant = (db, id, amount) => db.transaction((tx) => postWallet(tx, id, { id: 'tx_test_grant_' + (++serial), amount, description: 'Test money' }));
async function befriend(a, b) {
  const sent = await a.act('friend.invite', { username: b.name });
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  const ok = await b.act('friend.answer', { requestId: sent.data.result.requestId, accept: true });
  assert.equal(ok.status, 200);
}
async function walletMatchesLedger(db) {
  const { rows } = await db.query(`SELECT a.wallet::bigint = coalesce(sum(t.amount), 0) AS ok, a.wallet::bigint >= 0 AS positive
    FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.ok && r.positive);
}
/** Everything about a player that a choice could cost: money, ledger, achievements, open jobs. */
async function standing(db, p) {
  const { rows } = await db.query('SELECT id, amount::bigint AS amount FROM wallet_transactions WHERE account_id = $1 ORDER BY id', [p.id]);
  return { balance: await p.balance(), ledger: rows.map((r) => [r.id, Number(r.amount)]), progress: (await p.get('/api/game/progress')).achievements };
}

// ---- catalogue ----

test('the tailor sews the wardrobe\'s own native wear; the people are the game\'s own neighbours and companions', () => {
  const wardrobe = readFileSync(join(ROOT, 'apps/client/src/wardrobe/catalogue.ts'), 'utf8');
  for (const g of GARMENTS) {
    assert.ok(wardrobe.includes(`starter('${g.id}', '${g.name}'`), `${g.id} is the wardrobe's ${g.name}`);
    assert.ok(g.price - TAILOR.maxAssistants * TAILOR.assistantWagePerOrder > g.yards * TAILOR.fabricPerYard, `${g.name} pays for its fabric and wages`);
  }
  assert.deepEqual(Object.keys(NPCS).sort(), [...NEIGHBOUR_ROSTER.map((n) => n.id), ...COMPANIONS.map((c) => c.id)].sort());
});

// ---- friends, blocks, privacy ----

test('friends: request, accept, decline at no cost; requests both ways become friends; "nobody" takes no requests', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b, c, d] = [await player(call), await player(call), await player(call), await player(call)];
  // decline costs nothing
  const before = await standing(db, a);
  const r = await a.act('friend.invite', { username: b.name });
  assert.equal((await b.get('/api/game/social')).requests.incoming[0].from, a.name);
  assert.equal((await b.act('friend.answer', { requestId: r.data.result.requestId, accept: false })).data.result.status, 'declined');
  assert.deepEqual(await standing(db, a), before, 'declining changes nothing for the one asking');
  assert.deepEqual((await b.get('/api/game/social')).friends, []);
  // asked twice is refused while open; asked both ways becomes friends
  await a.act('friend.invite', { username: c.name });
  assert.equal((await a.act('friend.invite', { username: c.name })).data.reason, 'already_invited');
  const back = await c.act('friend.invite', { username: a.name });
  assert.equal(back.data.result.status, 'accepted');
  assert.deepEqual((await a.get('/api/game/social')).friends.map((f) => f.username), [c.name]);
  assert.equal((await a.act('friend.invite', { username: c.name })).data.reason, 'already_friends');
  // "nobody"
  await d.act('profile.set', { friendRequests: 'nobody' });
  assert.equal((await a.act('friend.invite', { username: d.name })).data.reason, 'not_accepting');
  // cancel, remove
  const e = await player(call);
  const open = await a.act('friend.invite', { username: e.name });
  assert.equal((await a.act('friend.cancel', { requestId: open.data.result.requestId })).data.result.status, 'cancelled');
  assert.equal((await e.act('friend.answer', { requestId: open.data.result.requestId, accept: true })).data.reason, 'request_closed');
  assert.equal((await c.act('friend.remove', { username: a.name })).status, 200);
  assert.deepEqual((await a.get('/api/game/social')).friends, []);
});

test('a block ends the friendship and every invitation both ways; mute and report are kept', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b] = [await player(call), await player(call)];
  await befriend(a, b);
  await b.clock(0);
  const shareReq = await b.act('home.share', { homeId: 'slum_room', username: a.name });
  assert.equal(shareReq.status, 200);
  assert.equal((await b.act('player.block', { username: a.name })).status, 200);
  assert.deepEqual((await a.get('/api/game/social')).friends, []);
  assert.deepEqual((await a.get('/api/game/social')).shares, [], 'the home share ended');
  for (const [from, to] of [[a, b], [b, a]]) {
    assert.equal((await from.act('friend.invite', { username: to.name })).data.reason, 'blocked');
    assert.equal((await from.act('activity.invite', { username: to.name })).data.reason, 'blocked');
  }
  assert.equal((await a.call('/api/game/players/' + b.name, { token: a.token })).status, 404, 'a blocked player is not found');
  assert.equal((await b.act('player.unblock', { username: a.name })).status, 200);
  assert.equal((await a.act('friend.invite', { username: b.name })).status, 200);
  // mute and report
  assert.equal((await a.act('player.mute', { username: b.name })).data.result.muted, true);
  assert.deepEqual((await a.get('/api/game/social')).muted, [b.name]);
  assert.equal((await a.act('player.report', { username: b.name, category: 'rude' })).status, 400);
  const rep = await a.act('player.report', { username: b.name, category: 'harassment', note: 'Shouting at the bus stop', context: { where: 'wuse-2' } });
  assert.equal(rep.status, 200);
  const { rows } = await db.query('SELECT reporter_id, reported_id, category, status FROM player_reports');
  assert.deepEqual(rows, [{ reporter_id: a.id, reported_id: b.id, category: 'harassment', status: 'open' }]);
});

test('no private information about another player is ever returned; family-safe players are not found', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b, c] = [await player(call), await player(call), await player(call)];
  await befriend(a, b);
  await a.act('home.share', { homeId: 'slum_room', username: b.name }); // refused (no clock): fine either way
  const pages = [await a.get('/api/game/social'), await b.get('/api/game/social'), await a.get('/api/game/players/' + c.name),
    await a.get('/api/game/players/' + b.name), await a.get('/api/game/activities')];
  const text = JSON.stringify(pages);
  for (const secret of [...Object.values(PRIVATE), '"age"', b.id, c.id]) assert.ok(!text.includes(secret), `never shows ${secret}`);
  assert.deepEqual(pages[2], { username: c.name, friend: false });
  await c.act('profile.set', { familySafe: true });
  assert.equal((await a.call('/api/game/players/' + c.name, { token: a.token })).status, 404);
  await b.act('profile.set', { discoverable: false });
  assert.deepEqual(await a.get('/api/game/players/' + b.name), { username: b.name, friend: true }, 'friends still see each other');
});

test('adults and players under 18 never befriend, share or play together; romance is for adults outside family-safe mode', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [adult, teen, teen2] = [await player(call), await player(call, { age: 15 }), await player(call, { age: 16 })];
  assert.equal((await adult.act('friend.invite', { username: teen.name })).data.reason, 'age_group');
  assert.equal((await teen.act('friend.invite', { username: adult.name })).data.reason, 'age_group');
  await befriend(teen, teen2);
  assert.equal((await teen.get('/api/game/social')).me.ageGroup, 'under_18');
  assert.equal((await teen.act('npc.answer', { npcId: 'tomi', answer: 'dating' })).data.reason, 'adults_only');
  assert.equal((await teen.act('npc.answer', { npcId: 'nb_chinedu', answer: 'friend' })).status, 200, 'neighbours are for everyone');
  await adult.act('profile.set', { familySafe: true });
  assert.equal((await adult.act('npc.answer', { npcId: 'tomi', answer: 'dating' })).data.reason, 'family_safe');
  await adult.act('profile.set', { familySafe: false });
  assert.equal((await adult.act('npc.answer', { npcId: 'tomi', answer: 'dating' })).data.result.status, 'dating');
});

test('declining a neighbour or a companion costs nothing; the answer is recorded', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const before = await standing(db, p);
  for (const npcId of ['nb_chinedu', 'nb_aisha']) assert.equal((await p.act('npc.answer', { npcId, answer: 'declined' })).data.result.status, 'declined');
  for (const npcId of ['chioma', 'zainab']) assert.equal((await p.act('npc.answer', { npcId, answer: 'declined' })).data.result.status, 'declined');
  assert.deepEqual(await standing(db, p), before, 'no money, ledger entry or achievement changes');
  // the job is still offered and pays the same
  const job = await p.act('job.accept', { jobId: 'job_parcel_01' });
  assert.equal(job.data.result.wage, WAGE);
  assert.equal((await p.act('npc.answer', { npcId: 'nb_ghost', answer: 'friend' })).data.reason, 'no_such_person');
  assert.equal((await p.act('npc.answer', { npcId: 'tomi', answer: 'friend' })).status, 400);
  const npcs = (await p.get('/api/game/social')).npcs;
  assert.deepEqual(npcs.map((n) => [n.npcId, n.status, n.familiarity]), [['chioma', 'declined', 0], ['nb_aisha', 'declined', 0], ['nb_chinedu', 'declined', 0], ['zainab', 'declined', 0]]);
});

// ---- sharing a home ----

test('a shared home: friends only, every permission explicit, the owner changes them, either side ends it', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [owner, guest, stranger] = [await player(call), await player(call), await player(call)];
  await owner.clock(0);
  assert.equal((await owner.act('home.share', { homeId: 'slum_room', username: stranger.name })).data.reason, 'not_friends');
  await befriend(owner, guest);
  assert.equal((await owner.act('home.share', { homeId: 'no12', username: guest.name })).data.reason, 'not_your_home');
  const s = await owner.act('home.share', { homeId: 'slum_room', username: guest.name, permissions: { enter: true } });
  assert.deepEqual(s.data.result.permissions, { enter: true, decorate: false, payRent: false }, 'only what was granted');
  const shareId = s.data.result.shareId;
  assert.equal((await stranger.act('home.share_answer', { shareId, accept: true })).data.reason, 'no_such_share');
  assert.equal((await guest.act('home.share_answer', { shareId, accept: true })).data.result.status, 'active');
  assert.equal((await guest.act('home.help_rent', { shareId, amount: 3000 })).data.reason, 'no_permission');
  assert.equal((await guest.act('home.share_update', { shareId, permissions: { enter: true, payRent: true } })).data.reason, 'not_owner');
  assert.equal((await owner.act('home.share_update', { shareId, permissions: { enter: true, payRent: true } })).status, 200);
  // help with the rent: money moves once, from the guest to the rent, never to the owner
  const k = key('help');
  const help = await guest.act('home.help_rent', { shareId, amount: 3000 }, k);
  assert.equal(help.status, 200, JSON.stringify(help.data));
  assert.equal((await guest.act('home.help_rent', { shareId, amount: 3000 }, k)).data.replayed, true);
  assert.equal(await guest.balance(), STARTER - 3000);
  assert.equal(await owner.balance(), STARTER, 'the owner cannot spend it');
  assert.deepEqual((await owner.get('/api/game/ownership')).homes[0].rentHelp, { held: 3000, left: 0, from: [{ username: guest.name, amount: 3000 }] });
  // the guest leaves; the share is gone for both
  assert.equal((await guest.act('home.share_end', { shareId })).data.result.by, 'guest');
  assert.deepEqual((await owner.get('/api/game/social')).shares, []);
  assert.equal((await guest.act('home.help_rent', { shareId, amount: 100 })).data.reason, 'no_such_share');
  assert.ok(await walletMatchesLedger(db));
});

// ---- shared activities ----

test('a shared parcel run: two players, one wage each, exactly once, however often retried', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b, c] = [await player(call), await player(call), await player(call)];
  assert.equal((await a.act('activity.invite', { username: b.name })).data.reason, 'not_friends');
  await befriend(a, b);
  const inv = await a.act('activity.invite', { username: b.name });
  assert.equal(inv.status, 200);
  const activityId = inv.data.result.activityId;
  assert.equal((await c.act('activity.answer', { activityId, accept: true })).data.reason, 'no_such_activity');
  assert.equal((await a.act('activity.collect', { activityId })).data.reason, 'not_active', 'nothing starts before the friend accepts');
  assert.equal((await b.act('activity.answer', { activityId, accept: true })).data.result.status, 'active');
  for (const p of [a, b]) {
    assert.equal((await p.act('activity.deliver', { activityId })).data.reason, 'wrong_step');
    await atCounter(db, p.id);
    assert.equal((await p.act('activity.collect', { activityId })).status, 200);
    await atDesk(db, p.id);
    const k = key('deliver');
    const first = await p.act('activity.deliver', { activityId }, k);
    assert.equal(first.data.result.wage, WAGE);
    assert.equal((await p.act('activity.deliver', { activityId }, k)).data.replayed, true);
    assert.equal((await p.act('activity.deliver', { activityId })).data.reason, 'already_paid');
  }
  for (const p of [a, b]) assert.equal(await p.balance(), STARTER + WAGE);
  const view = (await a.get('/api/game/activities')).activities[0];
  assert.equal(view.status, 'finished');
  assert.deepEqual(view.members.map((m) => [m.username, m.role, m.state]), [[a.name, 'host', 'delivered'], [b.name, 'guest', 'delivered']]);
  assert.ok(await walletMatchesLedger(db));
});

test('either player can leave (and is not paid) while the other finishes; a late answer finds the invitation expired', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b] = [await player(call), await player(call)];
  await befriend(a, b);
  const id1 = (await a.act('activity.invite', { username: b.name })).data.result.activityId;
  await db.query(`UPDATE shared_activities SET expires_at = clock_timestamp() - interval '1 second' WHERE activity_id = $1`, [id1]);
  assert.equal((await b.act('activity.answer', { activityId: id1, accept: true })).data.reason, 'expired');
  const id2 = (await a.act('activity.invite', { username: b.name })).data.result.activityId;
  await b.act('activity.answer', { activityId: id2, accept: true });
  for (const p of [a, b]) {
    await atCounter(db, p.id);
    assert.equal((await p.act('activity.collect', { activityId: id2 })).status, 200);
    await atDesk(db, p.id);
  }
  assert.equal((await a.act('activity.leave', { activityId: id2 })).data.result.state, 'left');
  assert.equal((await a.act('activity.deliver', { activityId: id2 })).data.reason, 'wrong_step');
  assert.equal((await b.act('activity.deliver', { activityId: id2 })).data.result.wage, WAGE);
  assert.equal(await a.balance(), STARTER);
  assert.equal(await b.balance(), STARTER + WAGE);
  assert.equal((await a.get('/api/game/activities')).activities[0].status, 'finished');
  // blocking during an invitation withdraws it
  const id3 = (await a.act('activity.invite', { username: b.name })).data.result.activityId;
  await b.act('player.block', { username: a.name });
  assert.equal((await b.act('activity.answer', { activityId: id3, accept: true })).data.reason, 'activity_closed');
});

test('two server processes, both players retrying every step: one wage each', { skip: skipReal }, async () => {
  const real = await realDb();
  const [one, two] = [await gameServer(real.db), await gameServer(real.open())];
  const a = await player(one);
  const b0 = await player(one);
  const b = bind(two, b0.token, b0.id, b0.name);
  const a2 = bind(two, a.token, a.id, a.name);
  await befriend(a, b);
  const activityId = (await a.act('activity.invite', { username: b.name })).data.result.activityId;
  await b.act('activity.answer', { activityId, accept: true });
  for (const p of [a, b]) await atCounter(real.db, p.id);
  await Promise.all([a, b].map((p) => p.act('activity.collect', { activityId })));
  for (const p of [a, b]) await atDesk(real.db, p.id);
  const results = await Promise.all([a, a2, b, b0, a, b].map((p) => p.act('activity.deliver', { activityId })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 422, 422, 422, 422]);
  assert.ok(results.filter((r) => r.status === 422).every((r) => r.data.reason === 'already_paid'));
  for (const p of [a, b]) assert.equal(await p.balance(), STARTER + WAGE);
  // help with each other's rent at the same moment, through both servers: no deadlock is left unresolved
  for (const p of [a, b]) await p.clock(0);
  const sa = (await a.act('home.share', { homeId: 'slum_room', username: b.name, permissions: { payRent: true } })).data.result.shareId;
  const sb = (await b.act('home.share', { homeId: 'slum_room', username: a.name, permissions: { payRent: true } })).data.result.shareId;
  await b.act('home.share_answer', { shareId: sa, accept: true });
  await a.act('home.share_answer', { shareId: sb, accept: true });
  const helps = await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2 ? b.act('home.help_rent', { shareId: sa, amount: 100 }) : a2.act('home.help_rent', { shareId: sb, amount: 100 }))));
  assert.ok(helps.every((r) => r.status === 200), JSON.stringify(helps.map((r) => r.status)));
  for (const p of [a, b]) assert.equal(await p.balance(), STARTER + WAGE - 300);
  assert.ok(await walletMatchesLedger(real.db));
});

// ---- the tailor ----

test('a tailor\'s order reserves fabric and a workbench place, and settles once with one receipt', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await grant(db, p.id, 100_000);
  assert.equal((await p.act('order.take')).data.reason, 'no_business');
  assert.equal((await p.act('business.open')).status, 200);
  assert.equal((await p.act('business.open')).data.reason, 'already_open');
  await p.clock(8 * 60);
  assert.equal((await p.act('order.take')).data.reason, 'no_stock');
  assert.equal((await p.act('business.fabric', { yards: 6 })).data.result.cost, 6 * TAILOR.fabricPerYard);
  const take = await p.act('order.take');
  assert.equal(take.status, 200);
  const o = take.data.result;
  assert.deepEqual([o.garment, o.customer, o.yards], [GARMENTS[0].name, CUSTOMER.name, GARMENTS[0].yards]);
  let biz = (await p.get('/api/game/business')).tailor;
  assert.deepEqual([biz.fabricYards, biz.reservedYards, biz.freeYards, biz.offer], [6, 4, 2, null], 'one place, now taken');
  assert.equal((await p.act('order.take')).data.reason, 'no_capacity');
  assert.equal((await p.act('order.deliver', { orderId: o.orderId })).data.reason, 'not_ready');
  await p.act('needs.sleep', { hours: 6 });
  const money = await p.balance();
  const k = key('deliver');
  const done = await p.act('order.deliver', { orderId: o.orderId }, k);
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.deepEqual([done.data.result.price, done.data.result.assistantWage, done.data.result.net], [GARMENTS[0].price, 0, GARMENTS[0].price]);
  assert.equal((await p.act('order.deliver', { orderId: o.orderId }, k)).data.replayed, true);
  assert.equal((await p.act('order.deliver', { orderId: o.orderId })).data.reason, 'already_settled');
  assert.equal(await p.balance(), money + GARMENTS[0].price);
  const { rows: [{ n }] } = await db.query(`SELECT count(*)::int AS n FROM purchase_receipts WHERE account_id = $1 AND receipt->>'kind' = 'order'`, [p.id]);
  assert.equal(n, 1);
  biz = (await p.get('/api/game/business')).tailor;
  assert.deepEqual([biz.fabricYards, biz.reservedYards, biz.ordersDelivered, biz.offer.garment], [2, 0, 1, GARMENTS[1].name]);
  assert.ok(await walletMatchesLedger(db));
});

test('hiring adds a workbench place and shows in the order\'s cost breakdown; cancelling releases the fabric', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await grant(db, p.id, 200_000);
  await p.act('business.open');
  await p.clock(0);
  await p.act('business.fabric', { yards: 20 });
  assert.equal((await p.act('business.hire')).data.result.places, 2);
  const [o1, o2] = [(await p.act('order.take')).data.result, (await p.act('order.take')).data.result];
  assert.deepEqual([o1.garment, o2.garment], [GARMENTS[0].name, GARMENTS[1].name], 'the regular orders in turn');
  assert.equal((await p.act('business.dismiss')).data.reason, 'orders_in_hand');
  const cancelled = await p.act('order.cancel', { orderId: o2.orderId });
  assert.equal(cancelled.data.result.fabricReleased, GARMENTS[1].yards);
  assert.equal((await p.act('order.cancel', { orderId: o2.orderId })).data.reason, 'order_closed');
  await p.act('needs.sleep', { hours: 10 });
  const done = (await p.act('order.deliver', { orderId: o1.orderId })).data.result;
  assert.deepEqual([done.assistants, done.assistantWage, done.net], [1, TAILOR.assistantWagePerOrder, GARMENTS[0].price - TAILOR.assistantWagePerOrder]);
  assert.equal(done.fabricValue, GARMENTS[0].yards * TAILOR.fabricPerYard);
  const biz = (await p.get('/api/game/business')).tailor;
  assert.deepEqual([biz.fabricYards, biz.reservedYards], [20 - GARMENTS[0].yards, 0]);
  assert.equal((await p.act('business.hire')).status, 200);
  assert.equal((await p.act('business.hire')).data.reason, 'no_room');
});

// ---- achievements ----

test('a path finished without romance, a degree or property is recognised once: Trusted courier', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  assert.equal((await p.act('achievement.choose', { achievementId: 'trusted_courier' })).data.result.chosen, true);
  for (let i = 0; i < 10; i++) {
    const { attemptId } = (await p.act('job.accept', { jobId: 'job_parcel_01' })).data.result;
    await atCounter(db, p.id);
    assert.equal((await p.act('job.collect', { attemptId })).status, 200);
    await atDesk(db, p.id);
    assert.equal((await p.act('job.deliver', { attemptId })).status, 200);
    if (i === 4) { // five a game day (D4)
      assert.equal((await p.act('job.accept', { jobId: 'job_parcel_01' })).data.reason, 'daily_limit');
      await nextGameDay(db, p.id);
    }
    if (i === 8) assert.equal((await p.get('/api/game/progress')).achievements.find((a) => a.achievementId === 'trusted_courier').earned, false);
  }
  const mine = (await p.get('/api/game/progress')).achievements.find((a) => a.achievementId === 'trusted_courier');
  assert.deepEqual([mine.done, mine.goal, mine.earned, mine.chosen], [10, 10, true, true]);
  const again = (await p.get('/api/game/progress')).achievements.find((a) => a.achievementId === 'trusted_courier');
  assert.equal(again.earnedAt, mine.earnedAt, 'recognised once');
  // none of it needed romance, a degree or property
  assert.equal((await db.query('SELECT count(*)::int AS n FROM npc_relationships WHERE account_id = $1', [p.id])).rows[0].n, 0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM player_ownership WHERE account_id = $1', [p.id])).rows[0].n, 0);
  assert.equal((await p.act('achievement.choose', { achievementId: 'pilot' })).status, 400);
});

test('an account of unknown age connects with nobody, adult or under 18, until its age is set', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [unknown, adult, teen, unknown2] = [await player(call), await player(call), await player(call, { age: 15 }), await player(call)];
  // as an account imported or created without an age
  await db.query('UPDATE accounts SET age = NULL WHERE id = ANY($1)', [[unknown.id, unknown2.id]]);
  assert.equal((await unknown.get('/api/game/social')).me.ageGroup, 'unknown');
  for (const other of [adult, teen, unknown2]) {
    assert.equal((await unknown.act('friend.invite', { username: other.name })).data.reason, 'age_unknown', `unknown -> ${other.name}`);
    assert.equal((await other.act('friend.invite', { username: unknown.name })).data.reason, 'age_unknown', `${other.name} -> unknown`);
    assert.equal((await other.act('activity.invite', { username: unknown.name })).data.reason, 'age_unknown');
  }
  await adult.clock(0);
  assert.equal((await adult.act('home.share', { homeId: 'slum_room', username: unknown.name })).data.reason, 'age_unknown');
  assert.equal((await unknown.act('npc.answer', { npcId: 'tomi', answer: 'dating' })).data.reason, 'adults_only');
  assert.equal((await unknown.act('npc.answer', { npcId: 'nb_chinedu', answer: 'friend' })).status, 200, 'non-player neighbours stay open');
  // a request sent before the age became unknown cannot be accepted either
  const [a2, b2] = [await player(call), await player(call)];
  const open = await a2.act('friend.invite', { username: b2.name });
  await db.query('UPDATE accounts SET age = NULL WHERE id = $1', [a2.id]);
  assert.equal((await b2.act('friend.answer', { requestId: open.data.result.requestId, accept: true })).data.reason, 'age_unknown');
  // once the age is established, the usual rules apply: adult with adult, never with a player under 18
  await db.query('UPDATE accounts SET age = 30 WHERE id = $1', [unknown.id]);
  assert.equal((await unknown.act('friend.invite', { username: teen.name })).data.reason, 'age_group');
  assert.equal((await unknown.act('friend.invite', { username: adult.name })).status, 200);
  assert.deepEqual((await db.query('SELECT count(*)::int AS n FROM player_friends WHERE account_id = ANY($1)', [[unknown2.id, a2.id]])).rows[0].n, 0);
});
