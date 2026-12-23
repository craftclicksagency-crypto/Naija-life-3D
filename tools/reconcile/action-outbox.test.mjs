/**
 * INT-03 stage 1: payments over a bad connection (docs/INT03_STAGE1_REPORT.md). The game's own outbox
 * (apps/client/src/gameplay/actionOutbox.ts) sends to the real game server; the network and the device misbehave.
 * Every group runs on PGlite, and again on a real PostgreSQL behind two server processes when PG_TEST_URL is set.
 *
 *   node --test tools/reconcile/action-outbox.test.mjs
 */
import { test, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MESSAGES, RESEND_WITHIN_MS, createOutbox } from '../../apps/client/src/gameplay/actionOutbox.ts';
import { closeAll, atCounter, atDesk, liteDb, realDb, skipLite, skipReal } from './testkit.mjs';
import { STARTER, befriend, credit, debit, deviceSave, earn, gameServer, ok, player, reconciled } from './economykit.mjs';
import { deviceStorage, entries, network, openApp, truth } from './outboxkit.mjs';

after(closeAll);
const MEAL = ['shop.checkout', { shopId: 'mama_chidi', lines: { jollof_pack: 1 } }]; // ₦2,000
const PRICE = 2000;

for (const [where, skip, open] of [
  ['PGlite', skipLite, async () => { const db = await liteDb(); return { db, servers: [await gameServer(db)] }; }],
  ['PostgreSQL, two servers', skipReal, async () => { const r = await realDb(); return { db: r.db, servers: [await gameServer(r.db), await gameServer(r.open())] }; }],
]) describe(where, { skip }, () => {
  let shared;
  const world = () => (shared ??= open());
  /** The servers, for a new account: the limit of 25 sign-ups a minute from one address is not what is tested here. */
  const door = async () => { const { db, servers } = await world(); await db.query('DELETE FROM rate_limit_buckets'); return servers; };
  /** A signed-in player with the game open on a device. */
  async function playing(options = {}) {
    const { db, servers } = await world();
    const p = options.p ?? await player(await door());
    const storage = options.storage ?? deviceStorage();
    const reopen = (more = {}) => openApp(more.p ?? p, storage, network(servers.map((s) => s.origin), more.faults), { server: servers[0].origin, ...options.box, ...more.box });
    return { db, servers, p, storage, reopen, box: reopen(options) };
  }

  test('a payment that goes through: one charge, the server\'s receipt and balance, forgotten once seen', async () => {
    const { db, p, box, storage } = await playing();
    await box.reconcile();
    assert.equal(box.wallet().balance, STARTER);
    const sent = box.submit(...MEAL, { expectedRevision: box.wallet().revision });
    assert.deepEqual(box.payments().map((x) => [x.status, x.message]), [['pending', MESSAGES.pending]], 'shown as waiting at once');
    const done = await sent;
    assert.equal(done.status, 'done');
    assert.equal(box.wallet().balance, STARTER - PRICE);
    const receipt = await box.receipt(done.receiptId);
    assert.equal(receipt.amount, -PRICE);
    assert.equal((await box.receipt('rcpt_made_up')), null);
    assert.equal(done.recovered, undefined);
    box.acknowledge(done.key);
    assert.deepEqual([box.payments(), storage.length], [[], 0]);
    assert.equal(await p.balance(), STARTER - PRICE);
    await reconciled(db);
  });

  test('a refusal: the server\'s reason, no charge, and the next purchase is a new request', async () => {
    const { db, p, box } = await playing();
    await earn(db, p, 500 - STARTER);
    const no = await box.submit(...MEAL);
    assert.deepEqual([no.status, no.reason], ['rejected', 'insufficient_funds']);
    assert.ok(no.message.length > 10);
    await earn(db, p, 5000);
    const yes = await box.submit(...MEAL);
    assert.equal(yes.status, 'done');
    assert.notEqual(yes.key, no.key);
    assert.equal(await p.balance(), 3500);
    // the money changed since the screen was drawn
    const stale = await box.submit(...MEAL, { expectedRevision: 0 });
    assert.deepEqual([stale.status, stale.reason], ['rejected', 'stale_revision']);
    assert.equal(await truth(db, p, stale.key), null);
    assert.equal(box.wallet().balance, 3500, 'the refusal brought the new balance');
  });

  test('each way a connection fails: charged once, never called failed, and the retry finds the true answer', async () => {
    for (const fault of ['drop', 'lose', '502', 'lose502', 'half', 'hang', 'losehang']) {
      const { db, p, box } = await playing({ faults: [fault], box: { retryMs: [5] } });
      const states = [];
      box.subscribe(() => states.push(...box.payments().map((x) => x.status)));
      const done = await box.submit(...MEAL);
      assert.equal(done.status, 'done', fault);
      assert.ok(states.includes('uncertain') && !states.includes('rejected'), fault + ': ' + states);
      assert.equal(new Set(box.net.sent.map((s) => s.body.requestKey)).size, 1, 'one key');
      assert.equal(box.net.sent.length, 2);
      assert.equal(await p.balance(), STARTER - PRICE, fault);
      assert.equal((await box.reconcile()).balance, STARTER - PRICE);
      assert.equal(await entries(db, p), 2, 'the start and one meal');
    }
  });

  test('no connection for a while: the payment stays uncertain, nothing else is sent, and it settles on return', async () => {
    const { p, box } = await playing({ faults: ['lose', 'drop', 'drop'], box: { retryMs: [1, 1] } });
    const waiting = await box.submit(...MEAL);
    assert.deepEqual([waiting.status, waiting.message], ['uncertain', MESSAGES.uncertain]);
    box.net.offline = true;
    const second = await box.submit('tip.give', { recipientId: 'street_vendor' });
    assert.deepEqual([second.status, second.reason, second.message], ['rejected', 'busy', MESSAGES.busy]);
    await box.recover();
    assert.equal(box.payments()[0].status, 'uncertain');
    box.acknowledge(waiting.key);
    assert.equal(box.payments().length, 1, 'an unsettled payment cannot be dismissed');
    box.net.offline = false;
    const [back] = await box.recover();
    assert.deepEqual([back.key, back.status, back.recovered], [waiting.key, 'done', true]);
    assert.equal(box.wallet().balance, STARTER - PRICE);
    assert.equal(await p.balance(), STARTER - PRICE);
    assert.equal((await box.submit('tip.give', { recipientId: 'street_vendor' })).status, 'done', 'and payments are open again');
  });

  test('the app is closed during a payment, at each point: the next start tells the truth', async () => {
    // never sent; sent and lost on the way; done with the answer lost; done, answered and not yet seen
    for (const [fault, status, charged] of [['hang', 'rejected', false], ['drop', 'rejected', false], ['losehang', 'done', true], ['lose', 'done', true], ['ok', 'done', true]]) {
      const { db, p, box, reopen, storage } = await playing({ faults: [fault], box: { timeoutMs: 5000 } });
      const sent = box.submit(...MEAL);
      if (['hang', 'losehang'].includes(fault)) {
        for (let i = 0; i < 200 && !(fault === 'losehang' ? await p.balance() < STARTER : box.net.sent.length); i++) await new Promise((r) => setTimeout(r, 10));
      } else await sent;
      box.kill();
      assert.equal(storage.length, 1, 'remembered through the restart');
      assert.ok(![...storage.map.values()].join().includes(p.token), 'without the sign-in token');
      const next = reopen();
      const stop = next.start();
      await next.recover(); await next.recover();
      const [seen] = next.payments();
      assert.deepEqual([seen.status, next.payments().length], [status, 1], fault);
      if (fault !== 'ok') assert.equal(seen.recovered, true);
      if (!charged) assert.equal(seen.reason, 'cancelled');
      else assert.equal((await next.receipt(seen.receiptId)).amount, -PRICE);
      assert.equal(await p.balance(), STARTER - (charged ? PRICE : 0), fault);
      assert.equal((await truth(db, p, seen.key)).status === 'succeeded', charged);
      next.acknowledge(seen.key); stop();
      assert.equal(storage.length, 0);
    }
  });

  test('a payment given up on cannot charge later: the late original meets the cancellation', async () => {
    const { db, p, box, reopen } = await playing({ faults: ['late'] });
    assert.equal((await box.submit(...MEAL)).status, 'uncertain');
    box.kill();
    const next = reopen();
    const [end] = await next.recover();
    assert.deepEqual([end.status, end.reason], ['rejected', 'cancelled']);
    assert.match(next.net.sent[0].path, /cancel$/);
    const [late] = await box.net.deliverLate();
    assert.equal(late.status, 422);
    assert.equal((await late.json()).reason, 'cancelled');
    assert.equal(await p.balance(), STARTER);
    assert.equal(await entries(db, p), 1);
    // the original and the cancellation at the same moment: whichever is first, both hear the same end
    for (let i = 0; i < 10; i++) {
      const body = { requestKey: 'race_' + p.name + '_' + i, kind: MEAL[0], params: MEAL[1] };
      const { servers } = await world();
      const [a, c] = await Promise.all([servers[0]('/api/game/actions', { method: 'POST', token: p.token, body }), servers.at(-1)('/api/game/actions/cancel', { method: 'POST', token: p.token, body })]);
      assert.deepEqual([a.status, a.data.actionId], [c.status, c.data.actionId]);
    }
    await reconciled(db);
  });

  test('fifty interruptions, some with a restart: charged at most once each, and the end shown is the true one', async () => {
    const { db, p, reopen, box: first } = await playing();
    await earn(db, p, 200_000);
    let box = first, seed = 20261223, charges = 0;
    const random = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const faults = ['drop', 'lose', '502', 'lose502', 'half', 'hang', 'losehang', 'late'];
    const seen = new Map(), late = [];
    for (let i = 0; i < 50; i++) {
      const before = await p.balance();
      box.net.faults.push(...Array.from({ length: 1 + random(2) }, () => faults[random(faults.length)]));
      let end = await box.submit(...MEAL);
      late.push(box.net);
      if (random(2)) { box.kill(); box = reopen(); }
      for (let tries = 0; end.status === 'uncertain' && tries < 5; tries++) { box.net.faults.length = 0; end = (await box.recover())[0] ?? end; }
      for (const net of late) { net.dead = false; await net.deliverLate(); }
      const real = await truth(db, p, end.key);
      assert.ok(['done', 'rejected'].includes(end.status), end.status);
      assert.equal(end.status === 'done', real.status === 'succeeded', 'the end shown is the server\'s');
      assert.equal(await p.balance(), before - (end.status === 'done' ? PRICE : 0), 'charged once or not at all');
      charges += end.status === 'done' ? 1 : 0;
      seen.set(end.key, end.status);
      box.acknowledge(end.key);
    }
    assert.equal(seen.size, 50);
    assert.ok(charges > 5 && charges < 50, 'both ends were met: ' + charges);
    assert.equal((await p.get('/api/game/belongings')).data.bag.jollof_pack, charges, 'a meal for each charge');
    await reconciled(db);
  });

  test('a double tap, and two tabs: one payment at a time', async () => {
    const { p, box, reopen } = await playing();
    const [a, b] = await Promise.all([box.submit(...MEAL), box.submit(...MEAL)]);
    assert.deepEqual([a.status, b.status, b.reason], ['done', 'rejected', 'busy']);
    assert.equal(await p.balance(), STARTER - PRICE);
    // two tabs of one browser share its lock and its storage
    let queue = Promise.resolve();
    const lock = (_, work) => { const mine = queue.then(work); queue = mine.catch(() => {}); return mine; };
    const [one, two] = [reopen({ faults: ['lose'], box: { lock } }), reopen({ box: { lock } })];
    const [x, y] = await Promise.all([one.submit(...MEAL), two.submit(...MEAL)]);
    assert.deepEqual([x.status, y.status, y.reason], ['uncertain', 'rejected', 'busy']);
    assert.equal((await two.recover())[0].status, 'done', 'the other tab finds how it ended');
    assert.equal(await p.balance(), STARTER - 2 * PRICE);
  });

  test('a device that cannot remember the payment does not send it', async () => {
    const { p, box, storage } = await playing();
    for (const fault of ['full', 'blocked']) {
      storage[fault] = true;
      const no = await box.submit(...MEAL);
      assert.deepEqual([no.status, no.reason, no.message], ['rejected', 'storage', MESSAGES.storage]);
      storage[fault] = false;
    }
    assert.equal(box.net.sent.length, 0);
    assert.equal(await p.balance(), STARTER);
    assert.equal(storage.length, 0);
    // a damaged entry is left alone and does not stop the game
    storage.setItem('naija-life-3d.outbox.' + p.id + '.damaged', '{"v":1,');
    assert.equal((await box.submit(...MEAL)).status, 'done');
    assert.equal(storage.getItem('naija-life-3d.outbox.' + p.id + '.damaged'), '{"v":1,');
  });

  test('old, or the clock turned back: the payment is cancelled rather than sent again', async () => {
    for (const shift of [RESEND_WITHIN_MS + 1000, -3_600_000]) {
      let at = Date.now();
      const { p, box } = await playing({ faults: ['drop'], box: { now: () => at } });
      assert.equal((await box.submit(...MEAL)).status, 'uncertain');
      at += shift;
      const [end] = await box.recover();
      assert.deepEqual([end.status, end.reason], ['rejected', 'cancelled']);
      assert.equal(await p.balance(), STARTER);
    }
  });

  test('sign-in ended: uncertain until the next sign-in of the same account, and never read by another', async () => {
    const { db, servers, p, box, storage, reopen } = await playing({ faults: ['lose', 'ok'], box: { retryMs: [] } });
    const waiting = await box.submit(...MEAL);
    await db.query('DELETE FROM sessions WHERE account_id = $1', [p.id]);
    const [out] = await box.recover();
    assert.deepEqual([out.status, out.message], ['uncertain', MESSAGES.signedOut]);
    assert.equal((await box.submit(...MEAL)).reason, 'busy');
    box.close();
    // someone else on the same phone
    const other = await player(await door());
    const theirs = reopen({ p: other });
    theirs.start(); await theirs.recover();
    assert.deepEqual(theirs.payments(), []);
    assert.equal((await theirs.submit(...MEAL)).status, 'done', 'and they are not held up by it');
    assert.equal(await other.balance(), STARTER - PRICE);
    // the server keeps each account's request keys apart as well
    const probe = await servers[0]('/api/game/actions/' + waiting.key, { token: other.token });
    assert.deepEqual([probe.status, probe.data.status], [404, 'unknown']);
    const again = await servers[0]('/api/accounts/signin', { method: 'POST', body: { username: p.name, password: 'test-only password!' } });
    const back = reopen({ p: { ...p, token: again.data.token } });
    assert.equal((await back.recover())[0].status, 'done');
    assert.equal(back.wallet().balance, STARTER - PRICE);
    // a first request refused at the door was never run
    await db.query('DELETE FROM sessions WHERE account_id = $1', [p.id]);
    const no = await back.submit(...MEAL);
    assert.deepEqual([no.status, no.reason, no.message], ['rejected', 'signed_out', MESSAGES.signedOutFirst]);
    assert.ok(storage.length >= 1);
    // the same account on another server is another purse
    const elsewhere = openApp(p, storage, network('http://127.0.0.1:9'), { server: 'http://127.0.0.1:9' });
    elsewhere.start();
    assert.deepEqual(elsewhere.payments(), []);
  });

  test('new, existing and guest accounts: the start, the save move and the guest conversion happen once', async () => {
    const { db, servers } = await world();
    const fresh = await playing({ faults: ['lose'], box: { retryMs: [1] } });
    assert.equal((await fresh.box.submit('origin.choose', { originId: 'hustler' })).status, 'done');
    assert.equal(await fresh.p.balance(), 15_000);
    assert.equal((await fresh.box.submit('origin.choose', { originId: 'connected_citizen' })).reason, 'origin_already_chosen');
    // an existing account, on a second device while the first is uncertain
    const phone = await playing({ p: fresh.p, faults: ['lose'] });
    assert.equal((await phone.box.submit(...MEAL)).status, 'uncertain');
    const computer = await playing({ p: fresh.p });
    assert.equal((await computer.box.submit(...MEAL)).status, 'done');
    assert.equal((await phone.box.recover())[0].status, 'done');
    assert.equal(phone.box.wallet().balance, 15_000 - 2 * PRICE);
    // a guest's money, with the answer lost and the app closed
    const guest = await player(await door());
    await guest.save(deviceSave({ origin: 'hustler', entries: [debit('mama_chidi', 10_000), credit('abuja_express', 3500)] }));
    const { data } = await servers[0]('/api/game/guest-pass', { method: 'POST', body: {} });
    await db.query(`UPDATE guest_passes SET created_at = created_at - interval '1 hour' WHERE used_by IS NULL`);
    const moving = await playing({ p: guest, faults: ['lose'] });
    assert.equal((await moving.box.submit('guest.convert', { guestPass: data.guestPass })).status, 'uncertain');
    moving.box.kill();
    const back = moving.reopen();
    const [end] = await back.recover();
    assert.deepEqual([end.status, end.result.amount, await guest.balance()], ['done', 8500, 8500]);
    assert.equal((await back.submit('guest.convert', { guestPass: data.guestPass })).reason, 'already_converted');
    assert.equal(await guest.balance(), 8500);
    await reconciled(db);
  });

  test('a wage, a rent payment and money given back: each once, whatever the connection does', async () => {
    const { db, servers } = await world();
    const { p, box } = await playing({ box: { retryMs: [1] } });
    const send = async (fault, ...what) => { box.net.faults.push(fault); const r = await box.submit(...what); assert.equal(r.status, 'done', JSON.stringify(r)); return r.result; };
    const { attemptId } = await send('lose', 'job.accept', { jobId: 'job_parcel_01' });
    await atCounter(db, p.id); await send('half', 'job.collect', { attemptId });
    await atDesk(db, p.id); await send('lose', 'job.deliver', { attemptId });
    assert.equal(await p.balance(), STARTER + 3500);
    assert.equal((await box.submit('job.deliver', { attemptId })).status, 'rejected', 'a second wage is refused');
    assert.equal(await p.balance(), STARTER + 3500);
    // rent
    await p.clock(0);
    await send('lose502', 'home.rent', { homeId: 'no12' });
    assert.equal(await p.balance(), STARTER + 3500 - 12_000);
    // help with the rent goes back to the helper when the owner leaves
    const owner = await player(await door()); await owner.clock(0);
    await befriend(db, owner, p);
    const { shareId } = await ok(owner.act('home.share', { homeId: 'slum_room', username: p.name, permissions: { payRent: true } }));
    await ok(p.act('home.share_answer', { shareId, accept: true }));
    await send('losehang', 'home.help_rent', { shareId, amount: 700 });
    assert.equal(await p.balance(), STARTER + 3500 - 12_700);
    await ok(owner.act('home.leave', { homeId: 'slum_room' }));
    assert.equal((await box.reconcile()).balance, STARTER + 3500 - 12_000, 'given back');
    assert.equal(await p.balance(), STARTER + 3500 - 12_000, 'once');
    await reconciled(db);
  });

  test('Save and Continue: a payment and a save do not disturb each other', async () => {
    const { p, box, reopen, servers } = await playing({ faults: ['lose'] });
    const save = deviceSave({ origin: 'hustler' });
    assert.equal((await p.save(save)).status, 200);
    assert.equal((await box.submit(...MEAL)).status, 'uncertain');
    assert.equal((await p.save({ ...save, savedAt: save.savedAt + 1000, player: { x: 7, y: 0, z: 9, yaw: 1 } })).status, 200);
    box.kill();
    const next = reopen();
    const { data } = await servers[0]('/api/accounts/me', { token: p.token });
    assert.equal((await next.recover())[0].status, 'done');
    assert.deepEqual((data.save).player, { x: 7, y: 0, z: 9, yaw: 1 }, 'Continue finds the last place');
    assert.equal(next.wallet().balance, STARTER - PRICE);
    const after = (await servers[0]('/api/accounts/me', { token: p.token })).data;
    assert.deepEqual(after.save, data.save, 'the payment did not write into the save');
  });

  test('the cancel route: its own shape checks, one meaning per key, only the caller\'s account', async () => {
    const { servers, p } = await playing();
    const cancel = (body, token = p.token) => servers[0]('/api/game/actions/cancel', { method: 'POST', token, body });
    const body = { requestKey: 'cancel_' + p.name, kind: MEAL[0], params: MEAL[1] };
    assert.equal((await cancel(body, 'no-such-token')).status, 401);
    assert.equal((await cancel({ ...body, requestKey: 'x' })).status, 400);
    assert.equal((await cancel({ ...body, kind: 'no.such' })).status, 400);
    const first = await cancel(body);
    assert.deepEqual([first.status, first.data.reason, first.data.wallet.balance], [422, 'cancelled', STARTER]);
    assert.deepEqual([(await cancel(body)).data.actionId, (await cancel(body)).data.replayed], [first.data.actionId, true]);
    assert.equal((await cancel({ ...body, params: { ...MEAL[1], lines: { jollof_pack: 2 } } })).data.code, 'request_key_reused');
    const other = await player(await door());
    const theirs = await servers[0]('/api/game/actions', { method: 'POST', token: other.token, body });
    assert.equal(theirs.status, 200, 'the same key in another account is another request');
    // what has gone through cannot be cancelled
    const after = await cancel(body, other.token);
    assert.deepEqual([after.status, after.data.replayed, await other.balance()], [200, true, STARTER - PRICE]);
  });
});

// ---- the outbox alone, against answers a real server would not give ----

function alone(answers, more = {}) {
  const storage = more.storage ?? deviceStorage();
  const asked = [];
  let n = 0;
  const box = createOutbox({ server: 'http://game.test', accountId: 'a1', token: 't', storage, retryMs: [], lock: (_, work) => work(), newId: () => 'id_' + (++n) + '_' + Math.random().toString(36).slice(2),
    async fetch(url, init) { const path = url.slice('http://game.test/api/game/'.length); asked.push(path); const a = answers(path, init.body && JSON.parse(init.body)); if (!a) throw new TypeError('offline'); return new Response(typeof a[1] === 'string' ? a[1] : JSON.stringify(a[1]), { status: a[0] }); }, ...more.box });
  return { box, storage, asked };
}
const envelope = (body, over = {}) => ({ actionId: 'act_1', requestKey: body.requestKey, kind: body.kind, status: 'succeeded', result: {}, wallet: { balance: 5, revision: 5 }, ...over });

test('an answer that is not this request\'s own is never taken as success', async () => {
  for (const wrong of [(b) => [200, envelope(b, { requestKey: 'someone_else' })], (b) => [200, envelope(b, { kind: 'tip.give' })], () => [200, {}], () => [200, '<html>Sign in to the Wi-Fi</html>'],
    (b) => [200, envelope(b, { status: 'rejected' })], (b) => [422, envelope(b)], () => [500, { message: 'x' }], (b) => [200, envelope(b, { actionId: undefined })]]) {
    const { box } = alone((path, b) => wrong(b));
    const r = await box.submit('needs.eat', {});
    assert.equal(r.status, 'uncertain', String(wrong));
    assert.equal(box.wallet(), null);
  }
});

test('refused at the door on the first try is final; on a later try it is looked up', async () => {
  for (const [status, reason] of [[400, 'invalid'], [413, 'invalid'], [403, 'unavailable'], [404, 'unavailable'], [429, 'unavailable'], [401, 'signed_out']]) {
    const { box } = alone(() => [status, { message: 'No.' }]);
    const r = await box.submit('needs.eat', {});
    assert.deepEqual([r.status, r.reason], ['rejected', reason]);
  }
  // it did run; then the action was withdrawn, so the server no longer reads the request
  let tries = 0, done;
  const { box, asked } = alone((path, b) => {
    if (path === 'actions') { done ??= envelope(b); return tries++ ? [400, { message: 'That action does not exist.' }] : null; }
    return path === 'state' ? [200, { wallet: { balance: 5, revision: 5 } }] : [200, done];
  }, { box: { retryMs: [1] } });
  assert.equal((await box.submit('needs.eat', {})).status, 'done');
  assert.ok(asked.some((p) => p.startsWith('actions/needs_eat_')));
  // too many requests on a retry says nothing about the first try
  tries = 0;
  const busy = alone(() => (tries++ ? [429, {}] : null), { box: { retryMs: [1] } });
  assert.equal((await busy.box.submit('needs.eat', {})).status, 'uncertain');
  // after a restart nothing is certain, even for an entry that says it was never sent
  const { box: gone, storage } = alone(() => null);
  await gone.submit('needs.eat', {});
  const k = storage.key(0), e = JSON.parse(storage.getItem(k)); storage.setItem(k, JSON.stringify({ ...e, tries: 0 }));
  const later = alone(() => [403, {}], { storage });
  assert.equal((await later.box.recover())[0].status, 'uncertain');
});

test('the balance is the newest the server gave: an older one, or an old answer, does not undo it', async () => {
  let wallet = { balance: 900, revision: 9 };
  const { box } = alone((path, b) => (path === 'state' ? [200, { wallet }] : [200, envelope(b, { wallet: { balance: 700, revision: 7 }, replayed: true })]));
  await box.reconcile();
  await box.submit('needs.eat', {});
  assert.deepEqual(box.wallet(), wallet);
  const newest = wallet;
  for (const bad of [{ balance: 100, revision: 8 }, { balance: -1, revision: 20 }, { balance: '5', revision: 21 }, null]) { wallet = bad; await box.reconcile(); assert.deepEqual(box.wallet(), newest); }
});

test('it asks again when the connection returns or the game is opened again, and stops when told', async (t) => {
  let online = false;
  const { box, asked } = alone((path, b) => (!online ? null : path === 'state' ? [200, { wallet: { balance: 5, revision: 5 } }] : [200, envelope(b)]));
  const [win, doc] = [new EventTarget(), new EventTarget()];
  doc.visibilityState = 'visible';
  const stop = box.start({ window: win, document: doc, everyMs: 60_000 });
  t.after(stop);
  assert.equal((await box.submit('needs.eat', {})).status, 'uncertain');
  const settles = async () => { for (let i = 0; i < 100 && box.payments()[0].status !== 'done'; i++) await new Promise((r) => setTimeout(r, 5)); return box.payments()[0].status; };
  online = true;
  win.dispatchEvent(new Event('online'));
  assert.equal(await settles(), 'done');
  box.acknowledge(box.payments()[0].key);
  online = false;
  await box.submit('needs.eat', {});
  online = true;
  doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange'));
  const quiet = asked.length;
  doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(quiet, asked.length - 1, 'not while hidden');
  assert.equal(await settles(), 'done');
  stop();
  box.close();
  const after = asked.length;
  win.dispatchEvent(new Event('online'));
  assert.equal((await box.submit('needs.eat', {})).reason, 'signed_out');
  assert.equal(asked.length, after);
});

test('every message for the player is plain and says whether money moved, or that it is not known', () => {
  for (const [name, m] of Object.entries(MESSAGES)) {
    assert.doesNotMatch(m, /undefined|http|JSON|\b[45]\d\d\b|_/i, name);
    if (['signedOutFirst', 'busy', 'storage', 'unavailable', 'tooMany', 'invalid'].includes(name)) assert.match(m, /Nothing was charged/, name);
    if (name === 'uncertain') assert.match(m, /do not pay again/);
  }
});
