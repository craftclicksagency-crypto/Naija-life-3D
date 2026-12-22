/**
 * INT-02: the server's economy, rule by rule (docs/INT02_UNIFIED_ECONOMY_PLAN.md), on disposable PGlite databases.
 * Races between servers are in economy-races.test.mjs.
 *
 *   node --test tools/reconcile/economy.test.mjs
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ACTION_KINDS } from '../../apps/server/game/actions.mjs';
import { CLIENT_FILES, DEVICE_FUNCTIONS, FEATURES } from '../../apps/server/game/coverage.mjs';
import * as prices from '../../apps/server/game/priceList.mjs';
import { PARCEL_DESKS, PLACES } from '../../apps/server/game/places.mjs';
import { RULES, allRules, setRule } from '../../apps/server/game/rules.mjs';
import { SERVICE_IDS } from '../../apps/server/game/services.mjs';
import { createNaijaBeatsStore } from '../../apps/client/src/gameplay/naijaBeatsCore.ts';
import { auditSave } from '../../apps/server/game/provenance.mjs';
import { lockPlayers } from '../../apps/server/game/locks.mjs';
import { PROPERTIES } from '../../apps/server/game/ownershipCatalogue.mjs';
import { stepHomes } from '../../apps/server/game/ownership.mjs';
import { SATIETY } from '../../packages/shared/src/needs.ts';
import { CUSTOM_MISSION_REWARD, seededFactionMissions } from '../../apps/client/src/gameplay/missionsCore.ts';
import { postOpenings, release, waiting } from './post-opening-balances.mjs';
import { restore } from './restore-device-economy.mjs';
import { ROOT, atCounter, atDesk, closeAll, liteDb, nextGameDay, skipLite, standAt } from './testkit.mjs';
import { STARTER, befriend, credit, debit, deviceSave, earn, gameServer, key, ok, player, reconciled, why } from './economykit.mjs';

after(closeAll);
const client = (path) => readFileSync(join(ROOT, 'apps/client/src', path), 'utf8').replaceAll('\r\n', '\n');
const naira = (s) => Number(s.replaceAll('_', ''));
/** One database and server for the tests that do not need their own. */
let shared;
const world = () => (shared ??= (async () => { const db = await liteDb(); return { db, call: await gameServer(db) }; })());

// ---- prices and coverage ----

test('every price, stock list and capacity is the game\'s own', () => {
  const sources = client('gameplay/demoEconomy.ts') + client('world/buildings/restaurant.ts');
  const found = [...sources.matchAll(/\{ id: '(\w+)', name: '([^']+)', category: '(\w+)', price: ([\d_]+)/g)].map((m) => [m[1], m[2], m[3], naira(m[4])]);
  assert.deepEqual(Object.fromEntries(found.map(([id, ...r]) => [id, r])), Object.fromEntries(Object.values(prices.ITEMS).map((i) => [i.id, [i.name, i.category, i.price]])));
  for (const i of Object.values(prices.ITEMS)) if (SATIETY[i.id] !== undefined) assert.equal(i.satiety, SATIETY[i.id], i.id + ' fills the same');
  const services = client('gameplay/services.ts');
  for (const [shop, list] of Object.entries(prices.SHOPS)) {
    const m = new RegExp(`'${shop}': \\[([^\\]]*)\\]`).exec(services);
    if (m) assert.deepEqual([...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]), [...list], shop);
  }
  for (const [text, value] of [
    [/licensed-pistol'[\s\S]*?price: ([\d_]+)/, prices.WEAPONS['licensed-pistol'].price], [/tactical-carbine'[\s\S]*?price: ([\d_]+)/, prices.WEAPONS['tactical-carbine'].price],
    [/blackmarket-glock'[\s\S]*?price: ([\d_]+)/, prices.WEAPONS['blackmarket-glock'].price], [/street-ak'[\s\S]*?price: ([\d_]+)/, prices.WEAPONS['street-ak'].price],
  ]) {
    const block = client('gameplay/armoryCore.ts');
    assert.equal(naira(text.exec(block.slice(block.indexOf('export const WEAPONS')))[1]), value);
  }
  const wedding = /WEDDING_COST = ([\d_]+)/.exec(client('gameplay/romanceCore.ts'));
  assert.equal(naira(wedding[1]), prices.WEDDING.price);
  const catalogue = client('wardrobe/catalogue.ts');
  for (const g of Object.values(prices.GARMENTS)) assert.ok(catalogue.includes(`'${g.name}'`) && new RegExp(`\\b${g.price}\\b|\\b${String(g.price).replace(/(\d)(\d{3})$/, '$1_$2')}\\b`).test(catalogue), g.name);
});

test('no way for money to move in the game is left out: each is on the server or switched off with a reason', () => {
  const economy = client('gameplay/demoEconomy.ts');
  const body = economy.slice(economy.indexOf('export const economy = {'));
  // each method of the device economy, and whether it writes a balance
  const methods = body.split(/\n {2}(?=(?:async )?\w+\([^\n]*\{\n)/).slice(1).map((m) => [/^(?:async )?(\w+)/.exec(m)[1], m]);
  const movers = methods.filter(([, m]) => /\bbalance:/.test(m) && /commit\(/.test(m)).map(([n]) => n).filter((n) => n !== 'hydrate').sort();
  assert.ok(movers.length >= 13, 'the scan still finds the money functions: ' + movers);
  assert.deepEqual(movers, Object.keys(DEVICE_FUNCTIONS).sort());
  for (const [name, f] of Object.entries(DEVICE_FUNCTIONS)) {
    assert.ok(f.server?.length || f.off, name);
    for (const kind of f.server ?? []) assert.ok(ACTION_KINDS.includes(kind) || kind.startsWith('taxi.'), `${name}: ${kind}`);
  }
  // files that call them
  const callers = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const f = join(dir, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(e.name)) callers.push(f); } };
  walk(join(ROOT, 'apps/client/src'));
  const names = Object.keys(DEVICE_FUNCTIONS).filter((n) => !['startOrigin', 'checkout', 'testTopUp', 'sendMoney', 'placeRestaurantOrder', 'buyOutfit'].includes(n));
  const using = callers.map((f) => [relative(join(ROOT, 'apps/client/src'), f).replaceAll('\\', '/'), readFileSync(f, 'utf8')])
    .filter(([f, s]) => !f.startsWith('dev/') && f !== 'gameplay/demoEconomy.ts' && new RegExp(`\\beconomy\\.(${names.join('|')})\\(`).test(s)).map(([f]) => f);
  assert.deepEqual(using.filter((f) => !CLIENT_FILES[f]), [], 'a file moves money and is not in coverage.mjs');
  for (const list of Object.values(CLIENT_FILES)) for (const f of list) assert.ok(FEATURES[f], f + ' is in FEATURES');
  for (const [name, f] of Object.entries(FEATURES)) {
    if (f.state === 'off') assert.ok(f.reason.length > 10, name);
    else for (const kind of f.actions) assert.ok(ACTION_KINDS.includes(kind), `${name}: ${kind}`);
  }
});

test('nothing on the server can switch a player to the server wallet', () => {
  const files = [];
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const f = join(dir, e.name); if (e.isDirectory() && e.name !== 'node_modules') walk(f); else if (/\.(mjs|sql)$/.test(e.name) && !e.name.includes('.test.')) files.push(f); } };
  walk(join(ROOT, 'apps/server')); walk(join(ROOT, 'tools/reconcile'));
  assert.deepEqual(files.filter((f) => /economy_mode\s*=\s*'server'/i.test(readFileSync(f, 'utf8'))), []);
});

// ---- buying ----

test('a basket is one charge at the server\'s prices, and the goods are eaten, stored and taken back exactly', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  const k = key();
  const lines = { bread: 2, malt: 1 };
  const first = await ok(p.act('shop.checkout', { shopId: 'estate-store', lines: { biscuits: 1, water: 2 } }));
  assert.equal(first.total, 300 + 2 * 200);
  const bought = await ok(p.act('shop.checkout', { shopId: 'w2-supermarket', lines }, { key: k }));
  assert.equal(bought.total, 3000);
  assert.equal((await p.act('shop.checkout', { shopId: 'w2-supermarket', lines }, { key: k })).data.replayed, true);
  assert.equal(await p.balance(), STARTER - 3700);
  assert.equal(await why(p.act('shop.checkout', { shopId: 'w2-clinic', lines: { bread: 1 } })), 'not_sold_here');
  assert.equal(await why(p.act('shop.checkout', { shopId: 'toString', lines })), 'unknown_shop');
  for (const bad of [{ shopId: 'w2-market', lines: { garri: 0 } }, { shopId: 'w2-market', lines: { garri: 11 } }, { shopId: 'w2-market', lines: { garri: 1.5 } }, { shopId: 'w2-market', lines: { garri: -3 } },
    { shopId: 'w2-market', lines: {} }, { shopId: 'w2-market', lines: { garri: 1 }, total: 1 }]) assert.equal((await p.act('shop.checkout', bad)).status, 400, JSON.stringify(bad));
  assert.equal((await ok(p.act('item.use', { itemId: 'bread' }))).left, 1);
  assert.equal(await why(p.act('item.use', { itemId: 'suya_wrap' })), 'not_enough_items');
  assert.equal(await why(p.act('home.store', { homeId: 'slum_room', itemId: 'bread', quantity: 1 })), 'not_your_home');
  await p.clock(0);
  await ok(p.act('home.store', { homeId: 'slum_room', itemId: 'bread', quantity: 1 }));
  assert.equal(await why(p.act('home.store', { homeId: 'slum_room', itemId: 'bread', quantity: 1 })), 'not_enough_items');
  assert.equal(await why(p.act('home.take', { homeId: 'slum_room', itemId: 'bread', quantity: 2 })), 'not_enough_items');
  await ok(p.act('shop.checkout', { shopId: 'estate-market', lines: { water: 10 } }));
  await ok(p.act('shop.checkout', { shopId: 'estate-market', lines: { water: 10 } }));
  assert.equal(await why(p.act('home.store', { homeId: 'slum_room', itemId: 'water', quantity: 20 })), 'storage_full');
  // moving out puts what was stored into the Bag
  await ok(p.act('home.leave', { homeId: 'slum_room' }));
  const mine = (await p.get('/api/game/belongings')).data;
  assert.deepEqual([mine.bag, mine.homes], [{ biscuits: 1, bread: 1, malt: 1, water: 22 }, {}]);
  await reconciled(db);
});

test('the restaurant: takeaway to the Bag; dine-in at one table, eaten portion by portion or packed', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  await ok(p.act('restaurant.order', { fulfilment: 'takeaway', lines: { r_moi_moi: 1 } }));
  const meal = await ok(p.act('restaurant.order', { fulfilment: 'dine_in', lines: { r_jollof_chicken: 1, r_zobo: 2 } }));
  assert.deepEqual([meal.total, meal.tableId], [4500, 't1']);
  assert.equal(await why(p.act('restaurant.order', { fulfilment: 'dine_in', lines: { r_zobo: 1 } })), 'meal_in_progress');
  assert.equal((await p.act('restaurant.order', { fulfilment: 'takeaway', lines: { r_zobo: 10, r_water: 10, r_dodo: 1 } })).status, 400, 'at most 20 portions');
  assert.equal((await ok(p.act('restaurant.eat', { itemId: 'r_jollof_chicken' }))).finished, false);
  assert.equal(await why(p.act('restaurant.eat', { itemId: 'r_jollof_chicken' })), 'not_enough_items');
  assert.equal((await ok(p.act('restaurant.pack'))).packed, 2);
  assert.equal(await why(p.act('restaurant.eat', { itemId: 'r_zobo' })), 'no_meal');
  assert.deepEqual((await p.get('/api/game/belongings')).data.bag, { r_moi_moi: 1, r_zobo: 2 });
  assert.equal(await p.balance(), STARTER - 800 - 4500);
  await reconciled(db);
});

test('clothes, tips and services: the server\'s price, the thing itself, and each rule', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  await earn(db, p, 200_000);
  let money = await p.balance();
  const paid = async (answer) => { const r = await ok(answer); const now = await p.balance(); const cost = money - now; money = now; return [cost, r]; };
  assert.equal((await paid(p.act('outfit.buy', { outfitId: 'm_top_1' })))[0], 8500);
  assert.equal(await why(p.act('outfit.buy', { outfitId: 'm_top_1' })), 'already_owned');
  assert.equal((await p.act('outfit.buy', { outfitId: 'm_top_2', price: 1 })).status, 400);
  assert.equal((await paid(p.act('tip.give', { recipientId: 'street_vendor' })))[0], 1000);
  assert.equal(await why(p.act('tip.give', { recipientId: 'a friend I typed' })), 'unknown_recipient');
  assert.equal(await why(p.act('service.buy', { serviceId: 'weapon', weaponId: 'licensed-pistol' })), 'licence_needed');
  const expected = [['vip_table', {}, 5000], ['sponsored_post', {}, 500], ['crew_recruit', { name: 'Musa', role: 'Driver' }, 2000], ['campaign_rally', {}, 3000], ['firearm_licence', {}, 5000],
    ['weapon', { weaponId: 'licensed-pistol' }, 12_000], ['date', { companionId: 'chioma' }, 3000], ['ransom', {}, 10_000], ['ground_tax', {}, 2000],
    ['wedding', { partnerName: 'Tomi', familyName: 'Bello' }, 15_000]];
  assert.deepEqual(expected.map(([s]) => s).sort(), [...SERVICE_IDS].sort(), 'every service is tried');
  assert.equal(await why(p.act('family.add', { name: 'Ada' })), 'not_married');
  for (const [serviceId, more, cost] of expected) assert.equal((await paid(p.act('service.buy', { serviceId, ...more })))[0], cost, serviceId);
  for (const [serviceId, more] of [['firearm_licence', {}], ['weapon', { weaponId: 'licensed-pistol' }], ['wedding', { partnerName: 'A', familyName: 'B' }]]) {
    assert.equal(await why(p.act('service.buy', { serviceId, ...more })), 'already_owned');
  }
  await ok(p.act('family.add', { name: 'Ada' }));
  assert.equal((await paid(p.act('service.buy', { serviceId: 'ransom' })))[0], 5000, 'half with a child');
  assert.equal((await p.act('service.buy', { serviceId: 'ransom', amount: 1 })).status, 400);
  const mine = (await p.get('/api/game/belongings')).data;
  assert.deepEqual(mine.entitlements.map((e) => e.kind).sort(), ['crew', 'heir', 'licence', 'marriage', 'weapon']);
  assert.deepEqual(mine.wardrobe, ['m_top_1']);
  // age and family-safe rules hold for paid romance too
  const minor = await player(call, { age: 15 });
  assert.equal(await why(minor.act('service.buy', { serviceId: 'date', companionId: 'chioma' })), 'adults_only');
  assert.equal(await why(minor.act('service.buy', { serviceId: 'wedding', partnerName: 'A', familyName: 'B' })), 'adults_only');
  await p.act('profile.set', { familySafe: true });
  assert.equal(await why(p.act('service.buy', { serviceId: 'date', companionId: 'chioma' })), 'family_safe');
  assert.equal(await p.balance(), money, 'refusals cost nothing');
  await reconciled(db);
});

test('not enough money: every purchase is refused whole, with nothing given', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  await earn(db, p, 100 - STARTER);
  const before = (await p.get('/api/game/belongings')).data;
  for (const [kind, params] of [['shop.checkout', { shopId: 'mama_chidi', lines: { water: 1 } }], ['restaurant.order', { fulfilment: 'dine_in', lines: { r_water: 1 } }], ['outfit.buy', { outfitId: 'm_top_1' }],
    ['tip.give', { recipientId: 'street_vendor' }], ['service.buy', { serviceId: 'crew_recruit', name: 'Musa', role: 'Driver' }], ['service.buy', { serviceId: 'wedding', partnerName: 'A', familyName: 'B' }],
    ['music.record', { title: 'A', artist: 'B', genre: 'alte' }]]) assert.equal(await why(p.act(kind, params)), 'insufficient_funds', kind);
  assert.deepEqual((await p.get('/api/game/belongings')).data, before);
  assert.equal(await p.balance(), 100);
});

// ---- work ----

test('parcels (D4): five paid a game day, alone or together; map travel, haste and distance do not pay', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const [p, friend] = [await player(call), await player(call)];
  await befriend(db, p, friend);
  const spot = { districtId: 'abuja-estate', x: 0, z: 0 };
  assert.equal((await p.position({ ...spot })).status, 200);
  const { attemptId } = await ok(p.act('job.accept', { jobId: 'job_parcel_01' }));
  await atCounter(db, p.id);
  await ok(p.act('job.collect', { attemptId }));
  assert.equal(await why(p.act('job.collect', { attemptId })), 'wrong_step');
  // travel by map to the desk
  const desk = PARCEL_DESKS[0];
  assert.equal((await p.position({ districtId: desk.districtId, x: desk.x, z: desk.z, jump: true })).data.jumped, true);
  assert.equal(await why(p.act('job.deliver', { attemptId })), 'travelled');
  await atCounter(db, p.id);
  assert.equal((await ok(p.act('job.collect', { attemptId }))).state, 'collected', 'it can be collected again');
  await standAt(db, p.id, desk);
  assert.equal(await why(p.act('job.deliver', { attemptId })), 'too_soon');
  await atDesk(db, p.id);
  await ok(p.act('job.deliver', { attemptId }));
  const { rows: [first] } = await db.query('SELECT paid_at FROM paid_activities WHERE account_id = $1', [p.id]);
  assert.ok(first);
  // at once after a payment: wait
  const second = (await ok(p.act('job.accept', { jobId: 'job_parcel_01' }))).attemptId;
  await atCounter(db, p.id); await ok(p.act('job.collect', { attemptId: second }));
  await standAt(db, p.id, desk);
  await db.query(`UPDATE mission_attempts SET updated_at = updated_at - interval '1 minute' WHERE attempt_id = $1`, [second]);
  assert.equal(await why(p.act('job.deliver', { attemptId: second })), 'cooldown');
  await atDesk(db, p.id); await ok(p.act('job.deliver', { attemptId: second }));
  // a run for two counts in the same five
  const { activityId } = await ok(p.act('activity.invite', { username: friend.name }));
  await ok(friend.act('activity.answer', { activityId, accept: true }));
  await atCounter(db, p.id); await ok(p.act('activity.collect', { activityId })); await atDesk(db, p.id); await ok(p.act('activity.deliver', { activityId }));
  for (let i = 0; i < 2; i++) {
    const a = (await ok(p.act('job.accept', { jobId: 'job_parcel_01' }))).attemptId;
    await atCounter(db, p.id); await ok(p.act('job.collect', { attemptId: a })); await atDesk(db, p.id); await ok(p.act('job.deliver', { attemptId: a }));
  }
  assert.equal(await why(p.act('job.accept', { jobId: 'job_parcel_01' })), 'daily_limit');
  assert.equal(await why(p.act('activity.invite', { username: friend.name })), 'daily_limit');
  // the game's own clock and sleep do not bring a new day of pay
  await p.clock(0); await ok(p.act('needs.sleep', { hours: 10 })); await ok(p.act('needs.sleep', { hours: 10 })); await ok(p.act('needs.sleep', { hours: 10 }));
  assert.equal(await why(p.act('job.accept', { jobId: 'job_parcel_01' })), 'daily_limit');
  await nextGameDay(db, p.id);
  await ok(p.act('job.accept', { jobId: 'job_parcel_01' }));
  assert.equal(await p.balance(), STARTER + 5 * 3500);
  await reconciled(db);
});

test('a reload where the player stands is not travel; many short jumps are', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  const travelled = async () => (await db.query('SELECT travelled_at FROM player_worlds WHERE account_id = $1', [p.id])).rows[0].travelled_at;
  await p.position({ districtId: 'wuse-2', x: 0, z: 0 });
  await db.query('UPDATE player_worlds SET travelled_at = NULL WHERE account_id = $1', [p.id]);
  await p.position({ districtId: 'wuse-2', x: 10, z: 0, jump: true });
  assert.equal(await travelled(), null);
  await p.position({ districtId: 'wuse-2', x: 20, z: 0, jump: true });
  assert.notEqual(await travelled(), null, 'a second one within the minute');
});

test('missions (D3): steps in order, at their place, not by map; paid once; one kind each a day', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  const later = () => db.query(`UPDATE mission_runs SET step_at = step_at - interval '1 hour' WHERE account_id = $1`, [p.id]);
  async function run(params) {
    const m = await ok(p.act('mission.start', params));
    let last;
    for (const [i, s] of m.steps.entries()) { await standAt(db, p.id, PLACES[s.placeId]); await later(); last = await ok(p.act('mission.step', { runId: m.runId, step: i })); }
    return { m, last };
  }
  const offered = (await p.get('/api/game/missions')).data;
  assert.deepEqual(offered.offered.slice(0, -2).map((m) => [m.missionId, m.reward]), seededFactionMissions().map((m) => [m.id, m.rewardNaira]));
  assert.deepEqual(Object.fromEntries(offered.custom.map((c) => [c.objectiveType, c.reward])), { ...CUSTOM_MISSION_REWARD });
  // the bullion escort was one tap for ₦18,000
  const m = await ok(p.act('mission.start', { missionId: 'bullion_escort' }));
  assert.equal(await why(p.act('mission.start', { missionId: 'corporate_merger' })), 'mission_active');
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 0 })), 'position_unknown');
  await standAt(db, p.id, PLACES['aminu-kano']);
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 0 })), 'too_far');
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 2 })), 'wrong_step');
  await standAt(db, p.id, PLACES['w2-vault']);
  await ok(p.act('mission.step', { runId: m.runId, step: 0 }));
  await standAt(db, p.id, PLACES['aminu-kano']);
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 1 })), 'too_soon');
  await db.query('UPDATE player_worlds SET travelled_at = clock_timestamp() WHERE account_id = $1', [p.id]);
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 1 })), 'travelled');
  await ok(p.act('mission.cancel'));
  assert.equal(await why(p.act('mission.step', { runId: m.runId, step: 1 })), 'not_active');
  await db.query(`UPDATE player_worlds SET travelled_at = NULL WHERE account_id = $1`, [p.id]);
  assert.equal(await p.balance(), STARTER, 'nothing yet');
  const done = await run({ missionId: 'bullion_escort' });
  assert.equal(done.last.reward, 18_000);
  assert.equal(await why(p.act('mission.step', { runId: done.m.runId, step: 2 })), 'already_paid');
  assert.equal(await why(p.act('mission.start', { missionId: 'bullion_escort' })), 'daily_limit');
  assert.equal(await why(p.act('mission.start', { missionId: 'corporate_merger' })), 'cooldown');
  await db.query(`UPDATE paid_activities SET paid_at = paid_at - interval '3 minutes' WHERE account_id = $1`, [p.id]);
  let earned = 18_000;
  const next = () => db.query(`UPDATE paid_activities SET paid_at = paid_at - interval '3 minutes' WHERE account_id = $1`, [p.id]);
  const stories = seededFactionMissions(), most = RULES['mission.per_day'].value;
  for (const story of stories.slice(0, most)) { earned += (await run({ missionId: story.id })).last.reward; await next(); assert.equal(await why(p.act('mission.start', { missionId: story.id })), 'daily_limit'); }
  assert.ok(stories.length > most, 'there are more missions than one day allows');
  assert.equal(await why(p.act('mission.start', { missionId: stories[most].id })), 'daily_limit');
  await nextGameDay(db, p.id);
  for (const story of stories.slice(most)) { earned += (await run({ missionId: story.id })).last.reward; await next(); }
  for (let i = 0; i < 2; i++) { earned += (await run({ missionId: 'custom', objectiveType: 'delivery', targetPlaceId: 'dokolo-close' })).last.reward; await next(); }
  assert.equal(await why(p.act('mission.start', { missionId: 'custom', objectiveType: 'escort', targetPlaceId: 'ajesa-st' })), 'daily_limit');
  assert.equal(await why(p.act('mission.start', { missionId: 'custom', objectiveType: 'constructor', targetPlaceId: 'ajesa-st' })), 'unknown_mission');
  assert.equal(await p.balance(), STARTER + earned);
  const other = await player(call);
  assert.equal(await why(other.act('mission.step', { runId: done.m.runId, step: 0 })), 'no_such_run');
  await reconciled(db);
});

test('music (D3): a song is promoted once, and royalties stop at the day\'s limit with the rest kept', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  const songs = [];
  for (const title of ['One', 'Two']) {
    const { trackId } = await ok(p.act('music.record', { title, artist: 'Test', genre: 'afrobeats' }));
    songs.push(trackId);
    await ok(p.act('music.promote', { trackId }));
    assert.equal(await why(p.act('music.promote', { trackId })), 'already_promoted');
  }
  const first = await ok(p.act('music.claim'));
  assert.deepEqual([first.amount, first.waiting], [4100, 4100]);
  assert.equal(await why(p.act('music.claim')), 'daily_limit');
  await nextGameDay(db, p.id);
  assert.deepEqual([(await ok(p.act('music.claim'))).amount, await why(p.act('music.claim'))], [4100, 'nothing_to_claim']);
  assert.equal(await p.balance(), STARTER - 7000 + 8200);
  assert.equal(await why((await player(call)).act('music.promote', { trackId: songs[0] })), 'no_such_track');
  await reconciled(db);
});

// ---- rent help ----

test('rent help reaches the rent and never the owner; what the rent does not need goes back once', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const [owner, guest] = [await player(call), await player(call)];
  await owner.clock(0);
  await befriend(db, owner, guest);
  const { shareId } = await ok(owner.act('home.share', { homeId: 'slum_room', username: guest.name, permissions: { payRent: true } }));
  await ok(guest.act('home.share_answer', { shareId, accept: true }));
  const due = (p, day) => db.transaction(async (tx) => { await lockPlayers(tx, [p.id]); return stepHomes(tx, p.id, day); });
  await ok(guest.act('home.help_rent', { shareId, amount: 1000 }));
  assert.equal(await owner.balance(), STARTER);
  assert.deepEqual((await due(owner, 8)).map((e) => [e.kind, e.amount, e.fromFriends]), [['paid', 3000, 1000]]);
  assert.equal(await owner.balance(), STARTER - 2000);
  // the owner cannot pay: the rent is overdue, and help that completes it settles it there and then
  await earn(db, owner, 500 - (STARTER - 2000));
  await db.query('UPDATE player_clock SET game_minute = $2 WHERE account_id = $1', [owner.id, 14 * 1440]);
  assert.equal((await due(owner, 15))[0].kind, 'overdue');
  assert.equal((await ok(guest.act('home.help_rent', { shareId, amount: 1000 }))).rentPaid, false);
  assert.equal((await ok(guest.act('home.help_rent', { shareId, amount: 1500 }))).rentPaid, true);
  assert.equal(await owner.balance(), 0);
  assert.equal((await owner.get('/api/game/ownership')).data.homes[0].overdueSince, null);
  // paid for next week, then the owner leaves
  const k = key();
  await ok(guest.act('home.help_rent', { shareId, amount: 700 }, { key: k }));
  await ok(owner.act('home.leave', { homeId: 'slum_room' }));
  assert.equal(await owner.balance(), 0, 'the owner does not get it');
  const { rows: [g] } = await db.query('SELECT wallet::bigint AS wallet FROM accounts WHERE id = $1', [guest.id]);
  assert.equal(Number(g.wallet), STARTER - 4200, 'waiting for the guest');
  assert.equal(await guest.balance(), STARTER - 3500);
  assert.equal(await guest.balance(), STARTER - 3500, 'once');
  assert.equal((await guest.act('home.help_rent', { shareId, amount: 700 }, { key: k })).data.replayed, true);
  const { rows } = await db.query('SELECT state, sum(amount)::int AS n FROM home_rent_contributions GROUP BY state ORDER BY state');
  assert.deepEqual(rows, [{ state: 'refunded', n: 700 }, { state: 'used', n: 3500 }]);
  // buying the home you rent gives back what was held as well
  await ok(owner.act('needs.sleep', { hours: 1 }));
  await reconciled(db);
});

// ---- sending money ----

test('transfers (D5): a friend, confirmed, within the limit, with a receipt each; never starting money', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const [a, b, stranger, minor] = [await player(call), await player(call), await player(call), await player(call, { age: 15 })];
  const to = (p, amount) => ({ username: p.name, amount });
  assert.equal(await why(a.act('transfer.prepare', to(b, 100))), 'not_friends');
  assert.equal(await why(a.act('transfer.prepare', { username: 'nobody_here', amount: 100 })), 'no_such_player');
  assert.equal(await why(a.act('transfer.prepare', to(minor, 100))), 'age_group');
  await befriend(db, a, b, { hours: 1 });
  assert.equal(await why(a.act('transfer.prepare', to(b, 100))), 'friendship_too_new');
  await db.query(`UPDATE player_friends SET since = since - interval '2 days'`);
  assert.equal(await why(a.act('transfer.prepare', to(b, 100))), 'starting_money');
  await earn(db, a, 60_000);
  for (const bad of [0, -5, 1.5, '100', null, 2 ** 60]) assert.equal((await a.act('transfer.prepare', to(b, bad))).status, 400);
  assert.equal(await why(a.act('transfer.prepare', to(b, 50_001))), 'transfer_limit');
  const t = await ok(a.act('transfer.prepare', to(b, 30_000)));
  assert.deepEqual([t.to, t.amount, t.leftAfter], [b.name, 30_000, 20_000]);
  assert.equal(await a.balance(), STARTER + 60_000, 'nothing moves before the confirmation');
  assert.equal(await why(a.act('transfer.confirm', { transferId: t.transferId, ...to(b, 1) })), 'confirmation_mismatch');
  assert.equal(await why(a.act('transfer.confirm', { transferId: t.transferId, ...to(stranger, 30_000) })), 'confirmation_mismatch');
  assert.equal(await why(b.act('transfer.confirm', { transferId: t.transferId, ...to(b, 30_000) })), 'no_such_transfer');
  const k = key(), body = { transferId: t.transferId, ...to(b, 30_000) };
  const sent = await ok(a.act('transfer.confirm', body, { key: k }));
  assert.equal((await a.act('transfer.confirm', body, { key: k })).data.replayed, true);
  assert.equal(await why(a.act('transfer.confirm', body)), 'already_paid');
  assert.deepEqual([await a.balance(), await b.balance()], [STARTER + 30_000, STARTER + 30_000]);
  const mine = (await a.get('/api/game/receipts/' + sent.receiptId)).data;
  assert.deepEqual([mine.amount, mine.receipt.to], [-30_000, b.name]);
  assert.equal((await b.get('/api/game/receipts/' + sent.receiptId)).status, 404, 'each player reads their own');
  const theirs = (await b.get('/api/game/wallet/history')).data.entries[0];
  assert.equal(theirs.amount, 30_000);
  assert.equal((await b.get('/api/game/receipts/' + theirs.receiptId)).data.receipt.from, a.name);
  assert.equal(await why(a.act('transfer.prepare', to(b, 20_001))), 'transfer_limit');
  // prepared, then blocked, cancelled or late
  const u = await ok(a.act('transfer.prepare', to(b, 1000)));
  await db.query(`UPDATE player_transfers SET expires_at = clock_timestamp() - interval '1 second' WHERE transfer_id = $1`, [u.transferId]);
  assert.equal(await why(a.act('transfer.confirm', { transferId: u.transferId, ...to(b, 1000) })), 'expired');
  const v = await ok(a.act('transfer.prepare', to(b, 1000)));
  await ok(a.act('transfer.cancel', { transferId: v.transferId }));
  assert.equal(await why(a.act('transfer.confirm', { transferId: v.transferId, ...to(b, 1000) })), 'transfer_closed');
  const w = await ok(a.act('transfer.prepare', to(b, 1000)));
  await ok(b.act('player.block', { username: a.name }));
  assert.equal(await why(a.act('transfer.confirm', { transferId: w.transferId, ...to(b, 1000) })), 'blocked');
  assert.deepEqual([await a.balance(), await b.balance()], [STARTER + 30_000, STARTER + 30_000]);
  await reconciled(db);
});

// ---- guests and old balances ----

test('a guest\'s money (D2): from the save, only what the game pays, at most ₦15,000, one pass and one account', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const pass = async (minutes = 60) => {
    const { status, data } = await call('/api/game/guest-pass', { method: 'POST', body: {} });
    assert.equal(status, 201);
    await db.query(`UPDATE guest_passes SET created_at = created_at - make_interval(mins => $1) WHERE used_by IS NULL AND created_at > clock_timestamp() - interval '1 minute'`, [minutes]);
    return data.guestPass;
  };
  const guest = async (save) => { const p = await player(call); if (save) assert.equal((await p.save(save)).status, 200); return p; };
  const wage = credit('abuja_express', 3500);
  const honest = deviceSave({ origin: 'hustler', entries: [debit('mama_chidi', 10_000), wage], economy: { inventory: { water: 3 } } });
  const p = await guest(honest);
  const one = await pass();
  assert.equal((await p.act('guest.convert', { guestPass: one, balance: 99_999 })).status, 400);
  const k = key();
  const r = await ok(p.act('guest.convert', { guestPass: one }, { key: k }));
  assert.deepEqual([r.amount, r.capped, r.goodsBrought, r.originId], [8500, false, true, 'hustler']);
  assert.equal((await p.act('guest.convert', { guestPass: one }, { key: k })).data.replayed, true);
  assert.equal(await p.balance(), 8500);
  assert.deepEqual((await p.get('/api/game/belongings')).data.bag, { water: 3 });
  assert.equal(await why(p.act('guest.convert', { guestPass: await pass() })), 'already_converted');
  assert.equal(await why(p.act('origin.choose', { originId: 'connected_citizen' })), 'origin_already_chosen');
  assert.equal(await why((await guest(honest)).act('guest.convert', { guestPass: one })), 'pass_used');
  // a made-up balance, and made-up income, bring nothing extra
  const forged = await guest(deviceSave({ balance: 9_000_000, economy: { inventory: { first_aid: 500 } } }));
  assert.deepEqual(await ok(forged.act('guest.convert', { guestPass: await pass() })).then((x) => [x.amount, x.capped, x.goodsBrought]), [15_000, true, false]);
  assert.deepEqual((await forged.get('/api/game/belongings')).data.bag, {});
  const spent = await guest(deviceSave({ entries: [debit('car_dealership', 25_000), credit('w2-vault', 18_000)] }));
  assert.equal((await ok(spent.act('guest.convert', { guestPass: await pass() }))).amount, 0, 'the one-tap ₦18,000 is not counted');
  // who may not
  assert.equal(await why((await guest(honest)).act('guest.convert', { guestPass: await pass(5) })), 'pass_too_new');
  assert.equal(await why((await guest(null)).act('guest.convert', { guestPass: await pass() })), 'no_save');
  assert.equal(await why((await guest(honest)).act('guest.convert', { guestPass: 'x'.repeat(43) })), 'unknown_pass');
  const used = await guest(honest);
  await ok(used.act('origin.choose', { originId: 'graduate' }));
  assert.equal(await why(used.act('guest.convert', { guestPass: await pass() })), 'after_activity');
  // guest money cannot be collected from many accounts into one
  const friend = await player(call);
  await befriend(db, forged, friend);
  assert.equal(await why(forged.act('transfer.prepare', { username: friend.name, amount: 1 })), 'starting_money');
  await db.transaction((tx) => setRule(tx, 'guest.per_address_day', 3, 'test'));
  assert.equal(await why((await guest(honest)).act('guest.convert', { guestPass: await pass() })), 'too_many');
  await reconciled(db);
});

/** A song recorded and promoted with the game's own music code, and what the save then holds. */
function recorded() {
  const entries = [];
  const beats = createNaijaBeatsStore({ payFromWallet: (to, name, about, amount) => { entries.unshift(debit(to, amount)); return { ok: true }; }, creditWallet: () => ({ ok: true }),
    addClout: () => 0, postGist: () => {}, playTrackAudio: () => {}, stopTrackAudio: () => {} });
  const made = beats.generateAiSong({ title: 'Mine', artist: 'Me', prompt: '', genre: 'amapiano' });
  beats.promoteTrack(made.track.id);
  return { entries, music: beats.snapshot() };
}

test('a converted guest never gets starting money as well, nor royalties past the cap', { skip: skipLite }, async () => {
  const db = await liteDb();
  // the server's starting money equals the cap: the conversion then moves nothing and leaves no ledger entry
  const call = await gameServer(db, { starterAllowance: 15_000 });
  const guest = async (save) => {
    const p = await player(call);
    assert.equal((await p.save(save)).status, 200);
    const { data } = await call('/api/game/guest-pass', { method: 'POST', body: {} });
    await db.query('UPDATE guest_passes SET created_at = created_at - make_interval(mins => 60) WHERE used_by IS NULL');
    return { p, r: await ok(p.act('guest.convert', { guestPass: data.guestPass })) };
  };
  const plain = await guest(deviceSave({}));
  assert.deepEqual([plain.r.amount, plain.r.originId], [15_000, null]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM wallet_transactions WHERE account_id = $1', [plain.p.id])).rows[0].n, 1);
  assert.equal(await why(plain.p.act('origin.choose', { originId: 'connected_citizen' })), 'origin_not_available');
  assert.equal(await plain.p.balance(), 15_000);
  // each origin: at most the cap, once, and never its starting money on top
  for (const [origin, money] of [['hustler', 15_000], ['graduate', 25_000], ['connected_citizen', 100_000]]) {
    const { p, r } = await guest(deviceSave({ origin }));
    assert.deepEqual([r.amount, r.capped, r.originId, await p.balance()], [15_000, money > 15_000, origin, 15_000]);
    assert.equal(await why(p.act('origin.choose', { originId: 'connected_citizen' })), 'origin_already_chosen');
    assert.equal(await p.balance(), 15_000);
  }
  // songs come over; the money waiting on them does not
  const singer = await guest(deviceSave(recorded()));
  const { songs } = (await singer.p.get('/api/game/belongings')).data;
  assert.deepEqual(songs.map((s) => [s.title, s.unclaimed]), [['Mine', 0]]);
  assert.equal(await why(singer.p.act('music.claim')), 'nothing_to_claim');
  await reconciled(db);
});

test('royalties waiting in an old save are kept when the history explains them, and reviewed when it does not', () => {
  const { entries, music } = recorded();
  assert.equal(music.playerTracks[0].royaltiesUnclaimed, 4100);
  assert.deepEqual(auditSave(deviceSave({ entries, music })).flags, []);
  const more = { playerTracks: [...music.playerTracks, { ...music.playerTracks[0], id: 'another', royaltiesUnclaimed: 4000 }] };
  assert.deepEqual(auditSave(deviceSave({ entries, music: more })).flags, ['unexplained_royalties']);
});

test('old balances (D1): kept in full when the history adds up; anything doubtful waits, unchanged, for a person', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const story = seededFactionMissions()[0];
  const parked = { districtId: 'wuse-2', x: 5, z: 6, yaw: 1 };
  const saves = {
    clean: deviceSave({ origin: 'connected_citizen', entries: [debit('car_dealership', 60_000, 'car:p1'), debit('wardrobe_store', 8500), credit('mission_' + story.id + '_r1', story.rewardNaira)],
      economy: { outfitReceipts: [{ outfitId: 'm_top_1' }], inventory: {}, clout: 222 }, owned: { version: 1, vehicles: [{ id: 'car_p1', typeId: 'w201_1982', name: 'Mercedes', plate: 'ABJ 123 XY', parked, status: 'parked' }] } }),
    singer: deviceSave({ ...recorded(), economy: { dineIn: [{ id: 'd1', status: 'served', remaining: { r_dodo: 1, r_zobo: 0 } }, { id: 'd0', status: 'finished', remaining: {} }] } }),
    poor: deviceSave({ entries: [debit('mama_chidi', 24_000)] }),
    mismatch: deviceSave({ balance: 700_000 }),
    test: deviceSave({ entries: [credit('test-funds', 100_000)] }),
    endless: deviceSave({ entries: [credit('w2-towers', 12_000), credit('w2-towers', 12_000)] }),
    odd: deviceSave({ entries: [credit('someone', 5)] }),
    stolen: deviceSave({ economy: { inventory: { first_aid: 100 } } }),
    v2: { ...deviceSave(), version: 2, economy: { inventory: {} } },
    none: null,
  };
  const p = {};
  for (const [name, save] of Object.entries(saves)) { p[name] = await player(call); if (save) assert.equal((await p[name].save(save)).status, 200, name); }
  const wallets = async () => Object.fromEntries((await db.query('SELECT id, wallet::int AS wallet FROM accounts')).rows.map((r) => [Object.keys(p).find((n) => p[n].id === r.id), r.wallet]));
  const start = await wallets();
  const dry = await postOpenings(db, { dryRun: true });
  assert.deepEqual([dry.posted, dry.review, dry.noBalance], [3, 5, 2]);
  assert.deepEqual(await wallets(), start, 'a dry run changes nothing');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM wallet_openings')).rows[0].n, 0);
  const done = await postOpenings(db);
  assert.deepEqual({ ...done, dryRun: true }, dry);
  assert.deepEqual(done.flags, { goods_exceed_spending: 1, history_mismatch: 1, test_money: 1, unknown_credit: 1, unlimited_earner: 1 });
  const cleanBalance = saves.clean.economy.balance;
  assert.deepEqual(await wallets(), { ...start, clean: cleanBalance, poor: 1000, singer: saves.singer.economy.balance });
  const again = await postOpenings(db);
  assert.deepEqual([again.alreadyDone, again.posted, again.review], [8, 0, 0], 'twice changes nothing');
  const own = (await p.clean.get('/api/game/ownership')).data;
  assert.deepEqual([own.vehicles.map((v) => [v.typeId, v.plate, v.parked]), own.homes.map((h) => [h.homeId, h.paidThrough]), own.clock.day], [[['w201_1982', 'ABJ 123 XY', parked]], [['slum_room', 8]], 5]);
  const mine = (await p.clean.get('/api/game/belongings')).data;
  assert.deepEqual([mine.wardrobe, mine.standing.clout], [['m_top_1'], 222]);
  const singer = (await p.singer.get('/api/game/belongings')).data;
  assert.deepEqual([singer.songs.map((s) => [s.title, s.genre, s.unclaimed]), singer.bag], [[['Mine', 'amapiano', 4100]], { r_dodo: 1 }], 'a song, its royalties and a paid meal come over');
  assert.equal((await waiting(db)).length, 5);
  assert.ok(!JSON.stringify([done, await waiting(db)]).includes(p.mismatch.name), 'the reports name nobody');
  // the owner decides
  await assert.rejects(release(db, p.mismatch.id, { reason: '' }), /reason/);
  await assert.rejects(release(db, p.mismatch.id, { reason: 'too much', amount: 700_001 }), /balance found/);
  assert.equal((await release(db, p.mismatch.id, { reason: 'owner checked it' })).posted, 700_000);
  await assert.rejects(release(db, p.mismatch.id, { reason: 'again' }), /waiting/);
  // a stale save: changed since the review
  await p.test.save({ ...saves.test, savedAt: Date.now() + 5, economy: { ...saves.test.economy, balance: 1 } });
  await assert.rejects(release(db, p.test.id, { reason: 'owner checked it' }), /changed/);
  assert.equal(await p.test.balance(), STARTER);
  await reconciled(db);
});

test('going back: the server\'s balance and goods return to the save, the old save is kept, and the game can read it', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  const own = recorded().music;
  await p.save(deviceSave({ music: own }));
  await p.clock(0);
  await earn(db, p, 100_000);
  await ok(p.act('music.record', { title: 'Server song', artist: 'Me', genre: 'alte' }));
  await ok(p.act('shop.checkout', { shopId: 'mama_chidi', lines: { zobo: 2 } }));
  await ok(p.act('restaurant.order', { fulfilment: 'dine_in', lines: { r_dodo: 1 } }));
  await ok(p.act('vehicle.buy', { typeId: 'w201_1982' }));
  await ok(p.act('outfit.buy', { outfitId: 'm_top_3' }));
  const balance = await p.balance();
  const dry = await restore(db, p.id, { dryRun: true });
  assert.equal((await call('/api/accounts/me', { token: p.token })).data.save.economy.balance, STARTER);
  assert.deepEqual({ ...await restore(db, p.id), dryRun: true }, dry);
  const save = (await call('/api/accounts/me', { token: p.token })).data.save, e = save.economy;
  assert.equal(e.balance, balance);
  assert.equal(e.transactions.reduce((n, t) => n + (t.recipientId === 'self' ? t.amount : -t.amount), 0), balance, 'and its history adds up');
  assert.deepEqual([e.inventory, e.outfitReceipts.map((r) => r.outfitId), save.owned.vehicles.map((v) => v.typeId), e.housing.livingIn], [{ zobo: 2, r_dodo: 1 }, ['m_top_3'], ['w201_1982'], 'slum_room']);
  assert.ok(e.housing.tenancies.every((t) => Number.isInteger(t.paidThrough)));
  const { rows: [b] } = await db.query('SELECT save FROM account_save_backups WHERE account_id = $1', [p.id]);
  assert.equal(b.save.economy.balance, STARTER);
  assert.ok(!auditSave(save).flags.includes('history_mismatch'));
  // the game's own music code reads the songs back, old and new
  const beats = createNaijaBeatsStore({ stopTrackAudio: () => {} });
  beats.hydrate(save.music);
  assert.deepEqual(beats.snapshot().playerTracks.map((t) => [t.title, t.royaltiesUnclaimed]).sort(), [['Mine', 4100], ['Server song', 600]]);
});

test('to the server and back, each step repeated: no asset, payment, song, royalty or meal is lost or doubled', { skip: skipLite }, async () => {
  const db = await liteDb();
  const call = await gameServer(db);
  const p = await player(call);
  const story = seededFactionMissions()[0];
  const pay = Array.from({ length: 30 }, (_, i) => credit('mission_' + story.id + '_r' + i, story.rewardNaira));
  const { entries, music } = recorded();
  const parked = { districtId: 'wuse-2', x: 5, z: 6, yaw: 1 };
  const cheapest = Object.entries(PROPERTIES).sort((a, b) => a[1].price - b[1].price)[0];
  const original = deviceSave({ origin: 'hustler', music,
    entries: [debit('estate_agent', cheapest[1].price), debit('car_dealership', 22_000), debit('wardrobe_store', 8500), debit('armory', 17_000), debit('iya_bisi', 5000), ...entries, ...pay],
    economy: { inventory: { water: 3 }, outfitReceipts: [{ outfitId: 'm_top_1' }], clout: 180, home: { ownerId: 'self', storage: { zobo: 2 }, acquiredBy: 'rent' },
      housing: { livingIn: 'no12', roomStorage: { bread: 1 }, tenancies: [{ homeId: 'slum_room', tenure: 'rent', since: 1, paidThrough: 8, overdueSince: null }, { homeId: 'no12', tenure: 'rent', since: 2, paidThrough: 9, overdueSince: null }] },
      dineIn: [{ id: 'd1', status: 'served', remaining: { r_dodo: 2, r_zobo: 1 } }] },
    owned: { version: 1, vehicles: [{ id: 'car_1', typeId: 'bike_city', name: 'Bike', plate: 'ABJ 123 XY', parked, status: 'parked' }] },
    properties: { owned: [{ id: cheapest[0], price: cheapest[1].price, boughtAt: 1 }] },
    armory: { hasFirearmLicense: true, ownedWeapons: ['licensed-pistol'] },
    missions: { crew: { members: [{ id: 'c1', name: 'Musa', role: 'Driver', skill: 80 }] } }, romance: { spouseName: 'Ebele', familyName: 'The Okafor Dynasty', children: ['Chidi'] } });
  assert.equal((await p.save(original)).status, 200);

  /** What the player has, whichever side holds it. */
  const onServer = async (who) => {
    const own = (await who.get('/api/game/ownership')).data, b = (await who.get('/api/game/belongings')).data;
    const kind = (k) => b.entitlements.filter((x) => x.kind === k);
    return { balance: await who.balance(), bag: b.bag, clothes: b.wardrobe, no12: b.homes.no12, room: b.homes.slum_room, meal: b.meal,
      cars: own.vehicles.map((v) => [v.typeId, v.plate, v.parked]), properties: own.properties.map((x) => x.listingId), homes: own.homes.map((h) => [h.homeId, h.tenure, h.paidThrough]).sort(),
      songs: b.songs.map((s) => [s.title, s.artist, s.unclaimed]), clout: b.standing.clout, licence: kind('licence').length, weapons: kind('weapon').map((w) => w.entitlementId),
      crew: kind('crew').map((c) => [c.name, c.role, c.skill]), spouse: kind('marriage').map((m) => m.partner), children: kind('heir').map((h) => h.name) };
  };
  const inSave = async () => {
    const s = (await call('/api/accounts/me', { token: p.token })).data.save, e = s.economy;
    const beats = createNaijaBeatsStore({ stopTrackAudio: () => {} });
    beats.hydrate(s.music);
    return { balance: e.balance, bag: e.inventory, clothes: e.outfitReceipts.map((r) => r.outfitId), no12: e.home.storage, room: e.housing.roomStorage, meal: e.dineIn.find((o) => o.status === 'served') ?? null,
      cars: s.owned.vehicles.map((v) => [v.typeId, v.plate, v.parked]), properties: s.properties.owned.map((x) => x.id), homes: e.housing.tenancies.map((h) => [h.homeId, h.tenure, h.paidThrough]).sort(),
      songs: beats.snapshot().playerTracks.map((t) => [t.title, t.artist, t.royaltiesUnclaimed]), clout: e.clout, licence: s.armory.hasFirearmLicense ? 1 : 0, weapons: s.armory.ownedWeapons.map((w) => 'weapon:' + w),
      crew: s.missions.crew.members.map((c) => [c.name, c.role, c.skill]), spouse: [s.romance.spouseName], children: s.romance.children };
  };
  const counts = async (id) => (await db.query(`SELECT (SELECT count(*) FROM wallet_transactions WHERE account_id = $1)::int AS entries, (SELECT count(*) FROM player_tracks WHERE account_id = $1)::int AS songs,
    (SELECT count(*) FROM player_ownership WHERE account_id = $1)::int AS deeds, (SELECT count(*) FROM player_entitlements WHERE account_id = $1)::int AS held, (SELECT wallet::int FROM accounts WHERE id = $1) AS wallet`, [id])).rows[0];
  const expected = { balance: original.economy.balance, bag: { r_dodo: 2, r_zobo: 1, water: 3 }, clothes: ['m_top_1'], no12: { zobo: 2 }, room: { bread: 1 }, meal: null,
    cars: [['bike_city', 'ABJ 123 XY', parked]], properties: [cheapest[0]], homes: [['no12', 'rent', 9], ['slum_room', 'rent', 8]], songs: [['Mine', 'Me', 4100]], clout: 180,
    licence: 1, weapons: ['weapon:licensed-pistol'], crew: [['Musa', 'Driver', 80]], spouse: ['Ebele'], children: ['Chidi'] };

  // over: this much mission pay is looked at by a person first, and until then nothing moves
  assert.equal((await postOpenings(db)).review, 1);
  assert.deepEqual((await waiting(db))[0].flags, ['repeated_missions']);
  assert.equal(await p.balance(), STARTER);
  await release(db, p.id, { reason: 'owner checked it' });
  assert.deepEqual(await onServer(p), expected);
  const after = await counts(p.id);
  // again: nothing is posted, brought or decided twice
  assert.deepEqual(await postOpenings(db).then((r) => [r.alreadyDone, r.posted, r.review]), [1, 0, 0]);
  await assert.rejects(release(db, p.id, { reason: 'once more' }), /waiting/);
  assert.deepEqual([await counts(p.id), await onServer(p)], [after, expected]);

  // back, twice: the same belongings, one copy of each
  for (let i = 0; i < 2; i++) {
    await restore(db, p.id);
    assert.deepEqual(await inSave(), expected, 'going back, time ' + (i + 1));
    assert.deepEqual(await counts(p.id), after, 'and the server\'s records are as they were');
  }
  const { rows: kept } = await db.query('SELECT save FROM account_save_backups WHERE account_id = $1 ORDER BY id', [p.id]);
  assert.deepEqual([kept.length, kept[0].save.economy, kept[0].save.music], [2, original.economy, original.music], 'the save as it was is kept');
  // over again after going back: the same account is not opened a second time
  assert.equal((await postOpenings(db)).alreadyDone, 1);
  assert.deepEqual([await counts(p.id), await onServer(p)], [after, expected]);

  // and the save that came back is whole: a server that never saw the account reads the same belongings from it
  const returned = (await call('/api/accounts/me', { token: p.token })).data.save;
  const fresh = await liteDb();
  const freshCall = await gameServer(fresh);
  const q = await player(freshCall);
  assert.equal((await q.save(returned)).status, 200);
  await postOpenings(fresh);
  await release(fresh, q.id, { reason: 'owner checked it' });
  assert.deepEqual(await onServer(q), expected);
  await reconciled(db);
  await reconciled(fresh);
});

// ---- reading and rules ----

test('history in pages without a gap or a repeat; the economy page; rules changed with a reason and kept in range', { skip: skipLite }, async () => {
  const { db, call } = await world();
  const p = await player(call);
  for (let i = 0; i < 11; i++) await earn(db, p, i + 1);
  const seen = [];
  let next = null;
  do { const { data } = await p.get('/api/game/wallet/history?limit=4' + (next ? '&before=' + next : '')); seen.push(...data.entries.map((x) => x.amount)); next = data.next; } while (next);
  assert.deepEqual(seen, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, STARTER]);
  for (const bad of ['limit=0', 'limit=x', 'before=nonsense']) assert.equal((await p.get('/api/game/wallet/history?' + bad)).status, 400);
  assert.equal((await call('/api/game/wallet/history')).status, 401);
  const eco = (await p.get('/api/game/economy')).data;
  assert.equal(eco.rules['parcel.per_day'], 5);
  assert.equal(eco.rules['guest.min_minutes'], undefined, 'abuse limits are not published');
  assert.equal(eco.features.salaries.state, 'off');
  const state = (await p.get('/api/game/state')).data;
  assert.equal(state.economyMode, 'device');
  // the owner's approved values
  assert.deepEqual(['guest.cap', 'parcel.per_day', 'transfer.daily_limit'].map((k) => RULES[k].value), [15_000, 5, 50_000]);
  await db.transaction((tx) => setRule(tx, 'transfer.daily_limit', 10, 'a test'));
  assert.equal((await p.get('/api/game/economy')).data.rules['transfer.daily_limit'], 10);
  await db.transaction((tx) => setRule(tx, 'transfer.daily_limit', 50_000, 'back again'));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM economy_rule_changes')).rows[0].n, 2);
  await assert.rejects(db.transaction((tx) => setRule(tx, 'parcel.per_day', 51, 'a test')), RangeError);
  await assert.rejects(db.transaction((tx) => setRule(tx, 'parcel.per_day', 6, '')), /reason/);
  assert.deepEqual(await allRules(db), Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, r.value])));
});
