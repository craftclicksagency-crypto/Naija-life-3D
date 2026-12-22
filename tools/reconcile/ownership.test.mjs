/**
 * Roadmap M4: ownership on the server (docs/OWNERSHIP_SERVER_M4.md): cars, homes with the rent cycle, Estate
 * properties and the player's game clock, on disposable databases.
 *
 *   node --test tools/reconcile/ownership.test.mjs
 *
 * PGlite always (see testkit.mjs); two server processes racing one player also on a real PostgreSQL server (PG_TEST_URL).
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPostgresAccountHandler } from '../../apps/server/accountsPostgres.mjs';
import { createGameHandler } from '../../apps/server/game/actions.mjs';
import { createAccountHandler } from '../../apps/server/accounts.mjs';
import { postWallet } from '../../apps/server/game/wallet.mjs';
import * as server from '../../apps/server/game/ownershipCatalogue.mjs';
import { CAR_PRICES, GOVERNMENT_VEHICLES, newPlate } from '../../apps/client/src/gameplay/vehicleEconomy.ts';
import { HOMES, RENT_WEEK, GRACE_DAYS, stepRent, newTenancy } from '../../apps/client/src/gameplay/housing.ts';
import siteData from '../../apps/client/src/world/wuse2/geo/modelSiteData.ts';
import cityFleet from '../../apps/client/src/world/vehicles/cityFleet.json' with { type: 'json' };
import uploadedFleet from '../../apps/client/src/world/vehicles/uploadedFleet.json' with { type: 'json' };
import licences from '../../assets/licences/vehicles.json' with { type: 'json' };
import { importAccounts, readSqliteAccounts } from './import-sqlite-accounts.mjs';
import { closeAll, liteDb, realDb, serve, skipLite, skipReal } from './testkit.mjs';

after(closeAll);
const STARTER = 25000;
const DAY = 1440;
let serial = 0;

function gameServer(db, options = {}) {
  const accounts = createPostgresAccountHandler({ db, starterAllowance: STARTER });
  const game = createGameHandler({ db, ...options });
  const handler = (req, res, next) => accounts(req, res, () => game(req, res, next));
  handler.close = accounts.close;
  return serve(handler);
}

const key = (label) => (label + '-' + Math.random().toString(36).slice(2) + '-key').slice(0, 80);

async function player(call, name = 'owner_' + (++serial)) {
  const { data, status } = await call('/api/accounts/signup', { method: 'POST',
    body: { username: name, password: 'test-only password!', fullName: 'Test Citizen', age: 25, location: 'Abuja', state: 'FCT' } });
  assert.equal(status, 201);
  return bind(call, data.token, data.account.id);
}
function bind(call, token, id) {
  const act = (requestKey, kind, params = {}) => call('/api/game/actions', { method: 'POST', token, body: { requestKey, kind, params } });
  return {
    token, id, act,
    clock: (minute) => call('/api/game/clock', { method: 'POST', token, body: { minute } }),
    owned: async () => (await call('/api/game/ownership', { token })).data,
    balance: async () => (await call('/api/game/state', { token })).data.wallet.balance,
    stand: (districtId, x, z) => call('/api/game/position', { method: 'POST', token, body: { districtId, x, z, jump: true } }),
  };
}

/** Test money, through the one wallet writer (as a wage would arrive). */
const grant = (db, id, amount) => db.transaction((tx) => postWallet(tx, id, { id: 'tx_test_grant_' + (++serial), amount, description: 'Test money' }));
/** Real time passing for the player's clock (as if they had played): moves the last report back. */
const played = (db, id, realMinutes) => db.query(`UPDATE player_clock SET reported_at = reported_at - make_interval(mins => $2) WHERE account_id = $1`, [id, realMinutes]);
/** Sleeps `hours` (1-10) once. */
const sleep = (p, hours) => p.act(key('sleep'), 'needs.sleep', { hours });
/** Moves the game on to `day` 00:00 by sleeping, 10 hours at a time, as a player could. */
async function sleepTo(p, day) {
  for (;;) {
    const { clock } = await p.owned();
    const left = Math.ceil(((day - 1) * DAY - clock.minute) / 60);
    if (left <= 0) return;
    const r = await sleep(p, Math.min(10, left));
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
}
async function ledger(db, id) {
  const { rows } = await db.query('SELECT id, amount::bigint AS amount FROM wallet_transactions WHERE account_id = $1 ORDER BY created_at, id', [id]);
  return rows.map((r) => [r.id, Number(r.amount)]);
}
async function walletMatchesLedger(db) {
  const { rows } = await db.query(`SELECT a.wallet::bigint = coalesce(sum(t.amount), 0) AS ok, a.wallet::bigint >= 0 AS positive
    FROM accounts a LEFT JOIN wallet_transactions t ON t.account_id = a.id GROUP BY a.id, a.wallet`);
  return rows.every((r) => r.ok && r.positive);
}

// ---- the catalogue matches the game ----

test('the server charges the game\'s own prices: cars, homes, rent rules, plates and Estate listings match the client', () => {
  assert.deepEqual({ ...server.CAR_PRICES }, CAR_PRICES, 'car prices');
  assert.deepEqual([...server.GOVERNMENT_VEHICLES].sort(), [...GOVERNMENT_VEHICLES].sort());
  for (const id of GOVERNMENT_VEHICLES) assert.equal(server.carForSale(id), null, `${id}: police is under government`);
  assert.ok(server.carForSale('bus_city'), 'the city bus stays for sale');
  for (let seq = 1; seq < 50; seq++) assert.equal(server.newPlate(seq), newPlate(seq));
  assert.equal(server.RENT_WEEK, RENT_WEEK);
  assert.equal(server.GRACE_DAYS, GRACE_DAYS);
  assert.deepEqual(Object.keys(server.HOMES).sort(), Object.keys(HOMES).sort());
  for (const [id, h] of Object.entries(HOMES)) {
    assert.deepEqual(server.HOMES[id], { id, name: h.name, weeklyRent: h.weeklyRent, price: h.price }, id);
  }
  const listings = siteData.sites.filter((s) => s.kind === 'property');
  assert.equal(listings.length, 16);
  assert.deepEqual(Object.keys(server.PROPERTIES).sort(), listings.map((s) => s.id).sort());
  for (const s of listings) {
    const p = server.PROPERTIES[s.id];
    assert.equal(p.price, s.property.price, s.id);
    assert.equal(p.label, s.property.label, s.id);
    assert.equal(!!p.devOnly, s.model?.folder === 'dev-only/buildings', `${s.id}: dev-only exactly when its model is local-only`);
  }
});

test('licence status per car, from the project\'s own records; withdrawn models are never sold', () => {
  for (const id of Object.keys(cityFleet)) assert.equal(server.licenceOf(id), 'owner_made', id);
  for (const id of Object.keys(uploadedFleet)) assert.equal(server.licenceOf(id), 'unrecorded', id);
  for (const v of licences.vehicles) assert.equal(server.licenceOf(v.id), v.status === 'verified' ? 'verified' : 'unresolved', v.id);
  assert.equal(server.licenceOf('century_1997'), 'unresolved');
  assert.equal(server.licenceOf('supra_1987'), 'unresolved');
  for (const id of Object.keys(CAR_PRICES)) assert.ok(server.licenceOf(id), `${id} has a recorded source`);
  for (const gone of ['buick', 'corolla_e100', 'hiace', 'silver_lightning']) assert.equal(server.carForSale(gone), null);
  // development sells every priced car with a recorded source; a release build only cleared ones
  const dev = Object.keys(CAR_PRICES).filter((id) => server.carForSale(id));
  const release = Object.keys(CAR_PRICES).filter((id) => server.carForSale(id, { release: true }));
  assert.equal(dev.length, Object.keys(CAR_PRICES).length);
  assert.ok(!release.includes('century_1997') && !release.includes('supra_1987') && !release.includes('cullinan'));
  assert.ok(release.includes('w201_1982') && release.includes('bus_city'));
  assert.ok(release.every((id) => ['verified', 'owner_made'].includes(server.licenceOf(id))));
});

test('the server\'s rent steps give the same outcome as the game\'s stepRent', () => {
  // the client's rule, run for a tenancy that can pay twice then cannot
  let t = newTenancy('no12', 'rent', 1);
  let money = 2;
  const outcomes = [];
  for (let day = 1; day <= 30 && t; day++) {
    const r = stepRent(t, day, () => (money > 0 ? (money--, true) : false));
    for (const e of r.events) outcomes.push([day, e.kind]);
    t = r.tenancy;
  }
  assert.deepEqual(outcomes, [[8, 'paid'], [15, 'paid'], [22, 'overdue'], [23, 'overdue'], [24, 'overdue'], [25, 'moved_out']]);
  // the server test below follows the same days
});

// ---- the clock ----

test('the game clock: set once, never back, no faster than play (30 game minutes a real minute), moved on by sleep', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  assert.equal((await p.clock(-5)).status, 400);
  assert.equal((await p.clock(1.5)).status, 400);
  assert.equal((await sleep(p, 8)).data.clock, undefined, 'without a clock, sleep moves no time');
  const first = await p.clock(DAY + 8 * 60);
  assert.equal(first.status, 200);
  assert.deepEqual([first.data.minute, first.data.day, first.data.clamped], [DAY + 480, 2, false]);
  // straight away: only the small allowance; a jump of a week is clamped
  const jump = await p.clock(DAY * 9);
  assert.equal(jump.data.clamped, true);
  assert.ok(jump.data.minute <= DAY + 480 + 11, 'no time passed, so the clock barely moves');
  // never back
  const back = await p.clock(0);
  assert.equal(back.data.minute, jump.data.minute);
  // four real minutes of play: two game hours
  await played(db, p.id, 4);
  const later = await p.clock(jump.data.minute + 120);
  assert.equal(later.data.clamped, false);
  assert.equal(later.data.minute, jump.data.minute + 120);
  // a week away from the game counts as at most ten minutes of play
  await played(db, p.id, 7 * 24 * 60);
  const away = await p.clock(later.data.minute + 7 * DAY);
  assert.equal(away.data.clamped, true);
  assert.ok(away.data.minute - later.data.minute <= 30 * 10 * 1.05 + 11);
  // sleep moves it on by the hours slept
  const slept = await sleep(p, 9);
  assert.equal(slept.data.result.clock.minute, away.data.minute + 9 * 60);
});

// ---- homes and rent ----

test('a new player rents the zinc room, first week free; rent falls due weekly; unpaid: warning, 3 days grace, moved out', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  assert.equal((await p.owned()).clock, null);
  assert.equal((await p.act(key('rent'), 'home.rent', { homeId: 'no12' })).data.reason, 'clock_unknown');
  await p.clock(0); // day 1, 00:00
  let o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.tenure, h.paidThrough, h.livingIn]), [['slum_room', 'rent', 7, true]]);
  assert.equal(await p.balance(), STARTER, 'the first week is free');
  // rent No. 12 too (several homes are allowed): its first week is paid now; it stays the zinc room you live in
  const rent = await p.act(key('rent'), 'home.rent', { homeId: 'no12' });
  assert.equal(rent.status, 200, JSON.stringify(rent.data));
  assert.equal(await p.balance(), STARTER - 12000);
  assert.equal((await p.act(key('rent'), 'home.rent', { homeId: 'no12' })).data.reason, 'already_rented');
  // money for exactly one more week of each, then nothing
  await db.transaction((tx) => postWallet(tx, p.id, { id: 'tx_test_spend', amount: -(STARTER - 12000 - 15000), description: 'Spent elsewhere' }));
  assert.equal(await p.balance(), 15000);
  await sleepTo(p, 8);
  o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.paidThrough, h.overdueSince]), [['no12', 14, null], ['slum_room', 14, null]]);
  assert.equal(await p.balance(), 0);
  await sleepTo(p, 15);
  o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.overdueSince, h.graceDaysLeft]), [['no12', 15, 3], ['slum_room', 15, 3]]);
  assert.equal((await p.act(key('pay'), 'home.pay', { homeId: 'no12' })).data.reason, 'insufficient_funds');
  // paying late keeps the home: the week from day 15 is paid once there is money
  await grant(db, p.id, 3000);
  await sleepTo(p, 16);
  o = await p.owned();
  const zinc = o.homes.find((h) => h.homeId === 'slum_room');
  assert.deepEqual([zinc.paidThrough, zinc.overdueSince], [21, null]);
  assert.equal(o.homes.find((h) => h.homeId === 'no12').graceDaysLeft, 2);
  await sleepTo(p, 18);
  o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.livingIn]), [['slum_room', true]], 'moved out of No. 12 after three days');
  assert.ok(o.events.some((e) => e.homeId === 'no12' && e.kind === 'evicted' && e.day === 18));
  // every week charged once, by its due day, per tenancy
  const rentIds = (await ledger(db, p.id)).filter(([id]) => id.startsWith('tx_rent_')).map(([id, amount]) => [id.replace(/act_[0-9a-f-]+/, 'act'), amount]);
  assert.deepEqual(rentIds, [['tx_rent_act_d1', -12000], ['tx_rent_act_d8', -12000], ['tx_rent_start_slum_room_d8', -3000],
    ['tx_rent_start_slum_room_d15', -3000]]);
  // re-renting the same home later is a new tenancy: its weeks are new payments, not free
  await grant(db, p.id, 12000);
  const again = await p.act(key('rent'), 'home.rent', { homeId: 'no12' });
  assert.equal(again.status, 200);
  assert.equal(await p.balance(), 0);
  assert.ok(await walletMatchesLedger(db));
});

test('buying a home: once, the rent ends, the deed stays (move-out of an owned home is refused); living in a home you hold', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await p.clock(DAY * 2);
  assert.equal((await p.act(key('buy'), 'home.buy', { homeId: 'slum_room' })).data.reason, 'insufficient_funds');
  await grant(db, p.id, 1_000_000);
  const k = key('buy');
  const bought = await p.act(k, 'home.buy', { homeId: 'slum_room' });
  assert.equal(bought.status, 200);
  assert.equal((await p.act(k, 'home.buy', { homeId: 'slum_room' })).data.replayed, true);
  assert.equal((await p.act(key('buy'), 'home.buy', { homeId: 'slum_room' })).data.reason, 'already_owned');
  assert.equal(await p.balance(), STARTER + 1_000_000 - 250_000);
  let o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.tenure, h.paidThrough]), [['slum_room', 'own', null]]);
  const deeds = (await db.query(`SELECT item_id FROM player_ownership WHERE account_id = $1 ORDER BY item_id`, [p.id])).rows.map((r) => r.item_id);
  assert.deepEqual(deeds, ['home:slum_room']);
  // no rent on an owned home, however long
  await sleepTo(p, 12);
  assert.equal(await p.balance(), STARTER + 1_000_000 - 250_000);
  assert.equal((await p.act(key('leave'), 'home.leave', { homeId: 'slum_room' })).data.reason, 'home_owned');
  // buy No. 12 too, live there; the zinc room stays yours
  assert.equal((await p.act(key('buy'), 'home.buy', { homeId: 'no12' })).status, 200);
  assert.equal((await p.act(key('live'), 'home.live', { homeId: 'no12' })).status, 200);
  o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.tenure, h.livingIn]).sort(), [['no12', 'own', true], ['slum_room', 'own', false]]);
  assert.equal((await p.act(key('live'), 'home.live', { homeId: 'mansion' })).data.reason, 'unknown_home');
  assert.ok(await walletMatchesLedger(db));
});

test('leaving a rented home: it goes, and you live in the next home you hold', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  await p.clock(0);
  await p.act(key('rent'), 'home.rent', { homeId: 'no12' });
  assert.equal((await p.act(key('live'), 'home.live', { homeId: 'no12' })).status, 200);
  assert.equal((await p.act(key('leave'), 'home.leave', { homeId: 'no12' })).status, 200);
  const o = await p.owned();
  assert.deepEqual(o.homes.map((h) => [h.homeId, h.livingIn]), [['slum_room', true]]);
  assert.equal((await p.act(key('leave'), 'home.leave', { homeId: 'no12' })).data.reason, 'not_tenant');
});

test('an account moved from the old store keeps the homes its save held; a save from before homes keeps No. 12, owned', { skip: skipLite }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'naija-m4-'));
  const file = join(dir, 'accounts.sqlite');
  const sqlite = await serve(createAccountHandler({ dbPath: file }));
  const saves = {
    old_owner: { home: { ownerId: 'self' } },
    tenant: { home: { ownerId: null }, housing: { tenancies: [{ homeId: 'no12', tenure: 'rent', since: 3, paidThrough: 9, overdueSince: null },
      { homeId: 'slum_room', tenure: 'own', since: 1 }, { homeId: 'castle', tenure: 'own' }], livingIn: 'no12' } },
  };
  for (const [username, economy] of Object.entries(saves)) {
    const { data } = await sqlite('/api/accounts/signup', { method: 'POST', body: { username, password: 'test-only password!',
      fullName: 'Moved Player', age: 30, location: 'Abuja', state: 'FCT' } });
    const put = await sqlite('/api/accounts/save', { method: 'PUT', token: data.token,
      body: { version: 1, savedAt: Date.now(), location: 'wuse-2', player: { x: 1, y: 0, z: 2, yaw: 0 }, vehicles: {}, economy } });
    assert.equal(put.status, 200);
  }
  const db = await liteDb();
  await importAccounts(db, await readSqliteAccounts(file), { starterAllowance: STARTER });
  const call = await gameServer(db);
  const signIn = async (username) => {
    const { data } = await call('/api/accounts/signin', { method: 'POST', body: { username, password: 'test-only password!' } });
    return bind(call, data.token, data.account.id);
  };
  const old = await signIn('old_owner');
  await old.clock(DAY * 4);
  assert.deepEqual((await old.owned()).homes.map((h) => [h.homeId, h.tenure, h.livingIn]), [['no12', 'own', true]]);
  const tenant = await signIn('tenant');
  await tenant.clock(DAY * 4);
  const homes = (await tenant.owned()).homes.map((h) => [h.homeId, h.tenure, h.paidThrough, h.livingIn]).sort();
  assert.deepEqual(homes, [['no12', 'rent', 9, true], ['slum_room', 'own', null, false]], 'a made-up home in a save is dropped');
  assert.equal(await tenant.balance(), STARTER, 'nothing charged for weeks the save had paid');
});

// ---- cars ----

test('buying a car: one charge, one receipt, its own plate; a retry after a lost reply is the same car', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const k = key('car');
  const bought = await p.act(k, 'vehicle.buy', { typeId: 'bike_city' });
  assert.equal(bought.status, 200, JSON.stringify(bought.data));
  const { vehicleId, plate, price, receiptId } = bought.data.result;
  assert.equal(price, CAR_PRICES.bike_city);
  assert.equal(plate, newPlate(1));
  // the reply was lost: the client asks what happened, then sends the same request again
  assert.equal((await call('/api/game/actions/' + k, { token: p.token })).data.result.vehicleId, vehicleId);
  const retry = await p.act(k, 'vehicle.buy', { typeId: 'bike_city' });
  assert.deepEqual([retry.data.replayed, retry.data.result.vehicleId, retry.data.result.receiptId], [true, vehicleId, receiptId]);
  assert.equal(await p.balance(), STARTER - CAR_PRICES.bike_city);
  const receipts = (await db.query('SELECT count(*)::int AS n FROM purchase_receipts WHERE account_id = $1', [p.id])).rows[0].n;
  assert.equal(receipts, 1);
  // a second purchase is a second car with the next plate; the price is the server's
  await grant(db, p.id, 100_000);
  const second = await p.act(key('car'), 'vehicle.buy', { typeId: 'bike_city', price: 1 });
  assert.equal(second.data.result.price, CAR_PRICES.bike_city);
  assert.equal(second.data.result.plate, newPlate(2));
  const o = await p.owned();
  assert.deepEqual(o.vehicles.map((v) => [v.typeId, v.plate, v.available, v.licence]),
    [['bike_city', newPlate(1), true, 'owner_made'], ['bike_city', newPlate(2), true, 'owner_made']]);
  assert.ok(!o.forSale.vehicles.some((v) => GOVERNMENT_VEHICLES.has(v.typeId)));
  // refused: police, made-up cars, not enough money; nothing kept of a refusal
  for (const typeId of GOVERNMENT_VEHICLES) assert.equal((await p.act(key('car'), 'vehicle.buy', { typeId })).data.reason, 'government_vehicle');
  assert.equal((await p.act(key('car'), 'vehicle.buy', { typeId: 'hiace' })).data.reason, 'not_for_sale');
  assert.equal((await p.act(key('car'), 'vehicle.buy', { typeId: 'cullinan' })).data.reason, 'insufficient_funds');
  assert.equal((await p.owned()).vehicles.length, 2);
  assert.ok(await walletMatchesLedger(db));
});

test('a release server sells only cleared cars and listings, and never brings out a car whose rights are not cleared', { skip: skipLite }, async () => {
  const db = await liteDb();
  const dev = await gameServer(db);
  const p = await player(dev);
  await grant(db, p.id, 2_000_000);
  assert.equal((await p.act(key('car'), 'vehicle.buy', { typeId: 'century_1997' })).status, 200, 'development: allowed');
  assert.equal((await p.act(key('car'), 'vehicle.buy', { typeId: 'w201_1982' })).status, 200);
  assert.equal((await p.act(key('prop'), 'property.buy', { listingId: 'w2-prop-naijalyfe-hotel' })).status, 200);
  const release = await gameServer(db, { release: true });
  const r = bind(release, p.token, p.id);
  assert.equal((await r.act(key('car'), 'vehicle.buy', { typeId: 'supra_1987' })).data.reason, 'not_for_sale');
  assert.equal((await r.act(key('car'), 'vehicle.buy', { typeId: 'cullinan' })).data.reason, 'not_for_sale');
  assert.equal((await r.act(key('prop'), 'property.buy', { listingId: 'w2-prop-naijalyfe-penthouse' })).data.reason, 'not_for_sale');
  const o = await r.owned();
  assert.deepEqual(o.vehicles.map((v) => [v.typeId, v.available]), [['century_1997', false], ['w201_1982', true]]);
  assert.ok(!o.forSale.vehicles.some((v) => ['century_1997', 'supra_1987'].includes(v.typeId)));
  assert.ok(!o.forSale.properties.some((l) => l.listingId.startsWith('w2-prop-naijalyfe-')));
  // the blocked car cannot be parked (brought out) on the release server
  await r.stand('wuse-2', 0, 0);
  const century = o.vehicles[0].vehicleId;
  assert.equal((await r.act(key('park'), 'vehicle.park', { vehicleId: century, districtId: 'wuse-2', x: 2, z: 0 })).data.reason, 'vehicle_unavailable');
});

test('parking a car: only your own, only where you stand', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const q = await player(call);
  const { vehicleId } = (await p.act(key('car'), 'vehicle.buy', { typeId: 'bike_city' })).data.result;
  const park = (who, x) => who.act(key('park'), 'vehicle.park', { vehicleId, districtId: 'wuse-2', x, z: 0, yaw: 7 });
  assert.equal((await park(p, 0)).data.reason, 'position_unknown');
  await p.stand('wuse-2', 0, 0);
  await q.stand('wuse-2', 0, 0);
  assert.equal((await park(p, 40)).data.reason, 'too_far');
  const ok = await park(p, 6);
  assert.equal(ok.status, 200);
  assert.ok(Math.abs(ok.data.result.parked.yaw) <= Math.PI);
  assert.equal((await park(q, 6)).data.reason, 'not_owner');
  assert.deepEqual((await p.owned()).vehicles[0].parked, ok.data.result.parked);
  assert.equal((await p.act(key('park'), 'vehicle.park', { vehicleId, districtId: 'lagos', x: 0, z: 0 })).status, 400);
});

// ---- properties ----

test('an Estate property is bought once per player, and every player may own their own copy (K16)', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b] = [await player(call), await player(call)];
  for (const p of [a, b]) await grant(db, p.id, 1_000_000);
  for (const p of [a, b]) {
    const r = await p.act(key('prop'), 'property.buy', { listingId: 'w2-prop-villa' });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.result.price, 800000);
  }
  assert.equal((await a.act(key('prop'), 'property.buy', { listingId: 'w2-prop-villa' })).data.reason, 'already_owned');
  assert.equal((await a.act(key('prop'), 'property.buy', { listingId: 'w2-prop-nowhere' })).data.reason, 'not_for_sale');
  for (const p of [a, b]) assert.deepEqual((await p.owned()).properties.map((x) => x.listingId), ['w2-prop-villa']);
  assert.ok(await walletMatchesLedger(db));
});

test('two players take the same home and the same car at the same moment: each gets their own, each pays once', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [a, b] = [await player(call), await player(call)];
  for (const p of [a, b]) { await grant(db, p.id, 1_000_000); await p.clock(0); }
  const results = await Promise.all([a, b].flatMap((p) => [
    p.act(key('car'), 'vehicle.buy', { typeId: 'w201_1982' }),
    p.act(key('home'), 'home.buy', { homeId: 'no12' }),
  ]));
  assert.ok(results.every((r) => r.status === 200), JSON.stringify(results.map((r) => r.data.reason)));
  for (const p of [a, b]) {
    const o = await p.owned();
    assert.deepEqual(o.vehicles.map((v) => v.typeId), ['w201_1982']);
    assert.ok(o.homes.some((h) => h.homeId === 'no12' && h.tenure === 'own'));
    assert.equal(await p.balance(), STARTER + 1_000_000 - CAR_PRICES.w201_1982 - 750_000);
  }
});

test('one player, two server processes, the same purchase retried on both: one car, one charge', { skip: skipReal }, async () => {
  const real = await realDb();
  const db = real.db;
  // two server processes: each with its own connection pool to the same database
  const [one, two] = [await gameServer(db), await gameServer(real.open())];
  const p = await player(one);
  const q = bind(two, p.token, p.id);
  // money for one sports bike, then for one city bike and a little over
  await grant(db, p.id, CAR_PRICES.bike_sport + CAR_PRICES.bike_city + 1000 - STARTER);
  const k = key('race');
  const results = await Promise.all([p, q, p, q].map((s) => s.act(k, 'vehicle.buy', { typeId: 'bike_sport' })));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(new Set(results.map((r) => r.data.result.vehicleId)).size, 1);
  assert.equal(results.filter((r) => !r.data.replayed).length, 1);
  // different keys at once: the money allows one sports bike only
  const many = await Promise.all([p, q, p, q].map((s) => s.act(key('race'), 'vehicle.buy', { typeId: 'bike_city' })));
  assert.deepEqual(many.map((r) => r.status).sort(), [200, 422, 422, 422]);
  assert.equal(await p.balance(), 1000);
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM player_vehicles WHERE account_id = $1', [p.id]);
  assert.equal(n, 2);
  assert.ok(await walletMatchesLedger(db));
});
