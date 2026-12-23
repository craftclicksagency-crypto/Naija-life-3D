/**
 * The game's server authority for the first day (roadmap M1; docs/GAME_AUTHORITY_M1.md). Mounted next to the PostgreSQL
 * account store (accountsPostgres.mjs) and signed in the same way.
 *
 *   GET  /api/game/state                 wallet (balance, revision, recent entries), origin, needs, active job
 *   POST /api/game/actions               { requestKey, kind, params?, expectedWalletRevision? }
 *   GET  /api/game/actions/<requestKey>  the stored outcome of an action (after a lost reply)
 *   POST /api/game/actions/cancel        { requestKey, kind, params }: the stored outcome, or a refusal that stops the
 *                                        request from ever running (INT-03)
 *   POST /api/game/position              where the player stands (position.mjs; roadmap M3)
 *   GET  /api/game/taxi                  the player's taxi ride, its car and driver; closes a ride whose driver was lost
 *   POST /api/game/clock                 { minute }: the player's game time; rent falls due with it (ownership.mjs; M4)
 *   GET  /api/game/ownership             cars, homes, properties, the clock, and what is for sale (ownership.mjs; M4)
 *   GET  /api/game/social                friends, requests, blocks, mutes, home shares, NPC relationships (social.mjs; M5)
 *   GET  /api/game/players/<username>    another player's public card: public name only (social.mjs; M5)
 *   GET  /api/game/activities            shared activities (shared.mjs; M5)
 *   GET  /api/game/business              the tailor's business, its orders and the next offer (business.mjs; M5)
 *   GET  /api/game/progress              achievements and the chosen path (achievements.mjs; M5)
 *   GET  /api/game/economy               prices, limits, and which features the server runs (INT-02)
 *   GET  /api/game/wallet/history        ?limit=&before= every ledger entry, newest first, in pages (INT-02)
 *   GET  /api/game/receipts/<id>         one of the player's own receipts (INT-02)
 *   GET  /api/game/belongings            Bag, clothes, home storage, meal, standing, licences, crew, songs (INT-02)
 *   GET  /api/game/missions              the mission under way and those offered (missions.mjs; INT-02)
 *   POST /api/game/guest-pass            for a device starting guest play; no sign-in (guest.mjs; INT-02)
 * The taxi (game/taxi, roadmap M3, docs/TAXI_SERVER_M3.md) runs only when the server is started with it (taxi option;
 * NAIJA_TAXI=on in index.mjs). Its actions are taxi.quote, taxi.request, taxi.board and taxi.cancel.
 * Ownership (roadmap M4, docs/OWNERSHIP_SERVER_M4.md): vehicle.buy, vehicle.park, home.rent, home.buy, home.pay,
 * home.leave, home.live and property.buy. With `release`, cars and listings whose rights are not cleared are not sold.
 * M5 (docs/SOCIAL_BUSINESS_SERVER_M5.md): profile, friend, player (block, mute, report), npc, home sharing, activity,
 * business, order and achievement actions; see M5_KINDS below.
 *
 * The action lifecycle (interface I-06):
 *  - the client makes a request key once per player intent, and sends the same key on every retry;
 *  - the server runs the action and stores its outcome in one transaction, under a per-player lock (both players' locks
 *    for an action between two; locks.mjs), so the action applies at most once. A retry gets the stored answer (`replayed: true`); the same key with a different request is
 *    refused (409 request_key_reused);
 *  - outcomes are `succeeded` (200) or `rejected` (422, with a reason: not enough money, already done...). Both are kept;
 *  - `pending` is the client's state until an answer arrives. With no answer, GET /api/game/actions/<key> says whether
 *    it happened (404 `unknown` means it did not, and the same key may be sent again);
 *  - expectedWalletRevision, if sent, must match the wallet's revision, or the action is not run (409 stale_revision,
 *    with the current revision; not stored, so it can be retried with fresh state).
 * Paid work checks the player's reported position (places.mjs). Purchases do not yet: the shops' interaction anchors
 * (docs/handover-crusher/anchors) are unverified in play.
 */
import { createHash, randomUUID } from 'node:crypto';
import { RequestError, readBody, send } from '../accounts.mjs';
import { allowOrigin, signedIn } from '../accountsPostgres.mjs';
import { JOBS, MEALS, ORIGIN_BALANCE, ORIGIN_NAME } from './catalogue.mjs';
import { EFFECTS, apply } from './needs.mjs';
import { lockNeeds, saveNeeds } from './needsStore.mjs';
import { Rejection, lockWallet, postWallet } from './wallet.mjs';
import * as owning from './ownership.mjs';
import * as social from './social.mjs';
import * as shared from './shared.mjs';
import * as business from './business.mjs';
import * as achievements from './achievements.mjs';
import * as shop from './shop.mjs';
import * as services from './services.mjs';
import * as missions from './missions.mjs';
import * as transfers from './transfers.mjs';
import * as guest from './guest.mjs';
import { history, receiptOf } from './history.mjs';
import { FEATURES } from './coverage.mjs';
import * as prices from './priceList.mjs';
import { settleCredits } from './rentHelp.mjs';
import { requireDelivery, requireParcelWork } from './parcels.mjs';
import { PARCEL_COUNTERS, PARCEL_RADIUS_M, requireAt, travelledSince } from './places.mjs';
import { recordPaid, ruleOf } from './rules.mjs';
import { setStanding, standingOf } from './standing.mjs';
import { ORIGINS } from '../../../packages/shared/src/origins.ts';
import { PartnerChanged, lockForAction, lockPlayers } from './locks.mjs';

const KEY = /^[A-Za-z0-9_-]{8,80}$/;
const json = (value) => JSON.stringify(value);
const fingerprintOf = (kind, params) => createHash('sha256').update(json([kind, params])).digest('hex');

async function attempt(tx, accountId, attemptId) {
  const { rows: [row] } = await tx.query(`SELECT attempt_id, mission_id, state, objective_index, payload, updated_at FROM mission_attempts
    WHERE account_id = $1 AND attempt_id = $2 FOR UPDATE`, [accountId, attemptId]);
  if (!row) throw new Rejection('unknown_attempt', 'That job is not yours.');
  return row;
}

async function moveAttempt(tx, accountId, row, state, objectiveIndex) {
  const payload = { ...row.payload, state, objectiveIndex, [state + 'At']: Date.now() };
  await tx.query(`UPDATE mission_attempts SET state = $3, objective_index = $4, payload = $5::jsonb, updated_at = clock_timestamp()
    WHERE account_id = $1 AND attempt_id = $2`, [accountId, row.attempt_id, state, objectiveIndex, json(payload)]);
}

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The taxi code, when this server runs taxis; otherwise a stored refusal. */
async function taxiOf(ctx) {
  if (!ctx?.taxi) throw new Rejection('taxi_unavailable', 'Taxis are not running on this server.');
  return ctx.taxi.rides;
}
function rideOf(params) {
  const rideId = text(params, 'rideId');
  if (!UUID.test(rideId)) throw new RequestError(400, 'A taxi action needs the rideId from its fare.');
  return rideId;
}
/** Runs ride code, turning its refusals (stale_quote, blocked_door...) into stored rejections. */
async function riding(taxi, work) {
  try { return await work(); } catch (error) { throw taxi.asRejection(error); }
}

/** Each action: checks its request (400), then refuses (Rejection) or applies. Runs inside the action's transaction. */
const KINDS = {
  /** The owner's "Spread": a new character's starting money is its origin's amount, set once (conflict K1). */
  async 'origin.choose'(tx, id, params) {
    const originId = text(params, 'originId');
    if (!(originId in ORIGIN_BALANCE)) throw new RequestError(400, 'Choose one of the five origins.');
    if ((await tx.query('SELECT 1 FROM player_origins WHERE account_id = $1', [id])).rows.length) {
      throw new Rejection('origin_already_chosen', 'The origin is chosen once.');
    }
    // owner, 22 Dec: accounts moved from the old store keep the standard allowance
    if ((await tx.query('SELECT 1 FROM legacy_game_saves WHERE account_id = $1', [id])).rows.length) {
      throw new Rejection('origin_not_available', 'This account was moved from the old store and keeps its starting money.');
    }
    // money brought from a save or from guest play takes the place of starting money (INT-02), also when the two are equal
    // and there is no ledger entry to show it
    if ((await tx.query('SELECT 1 FROM wallet_openings WHERE account_id = $1', [id])).rows.length) {
      throw new Rejection('origin_not_available', 'This account keeps the money it came with.');
    }
    const { rows: ledger } = await tx.query('SELECT id FROM wallet_transactions WHERE account_id = $1', [id]);
    if (ledger.some((t) => t.id !== 'tx_starter_' + id)) {
      throw new Rejection('origin_after_activity', 'The origin is chosen for a new game, before any money is earned or spent.');
    }
    const wallet = await lockWallet(tx, id);
    const change = ORIGIN_BALANCE[originId] - wallet.balance;
    const posted = change === 0 ? null : await postWallet(tx, id, { id: 'tx_origin_' + id, amount: change,
      description: 'Starting money: ' + ORIGIN_NAME[originId], metadata: { originId } });
    await tx.query('INSERT INTO player_origins(account_id, origin_id, transaction_id) VALUES ($1, $2, $3)', [id, originId, posted?.transactionId ?? null]);
    await setStanding(tx, id, { clout: ORIGINS[originId].clout, heat: ORIGINS[originId].streetHeat });
    return { originId, startingMoney: ORIGIN_BALANCE[originId] };
  },

  /** Buy one portion and eat it: one charge, one receipt, hunger restored once. */
  async 'needs.eat'(tx, id, params, actionId) {
    const meal = MEALS[text(params, 'itemId')];
    if (!meal) throw new RequestError(400, 'That food is not sold.');
    const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -meal.price, description: meal.name, metadata: { itemId: meal.id } });
    const needs = await saveNeeds(tx, id, apply((await lockNeeds(tx, id)).values, EFFECTS.eat(meal.satiety)));
    const receiptId = await owning.receipt(tx, id, paid.transactionId, { kind: 'meal', itemId: meal.id, name: meal.name, price: meal.price });
    return { itemId: meal.id, price: meal.price, receiptId, needs: needs.values };
  },

  async 'needs.sleep'(tx, id, params) {
    const hours = params.hours;
    if (!Number.isInteger(hours) || hours < 1 || hours > 10) throw new RequestError(400, 'Sleep for 1 to 10 hours.');
    const needs = await saveNeeds(tx, id, apply((await lockNeeds(tx, id)).values, EFFECTS.sleep(hours)));
    // the game clock moves on by the hours slept, and any rent due with it (M4)
    const clock = await owning.sleepClock(tx, id, hours);
    return { hours, needs: needs.values, ...(clock ? { clock } : {}) };
  },

  async 'needs.wash'(tx, id) {
    const needs = await saveNeeds(tx, id, apply((await lockNeeds(tx, id)).values, EFFECTS.wash()));
    return { needs: needs.values };
  },

  /** The parcel run, on the DB lane's mission_attempts (one active job per player, one wage per attempt). */
  async 'job.accept'(tx, id, params) {
    const job = JOBS[text(params, 'jobId')];
    if (!job) throw new RequestError(400, 'That job does not exist.');
    if ((await tx.query(`SELECT 1 FROM mission_attempts WHERE account_id = $1 AND state IN ('accepted', 'collected')`, [id])).rows.length) {
      throw new Rejection('job_already_active', 'Finish or cancel your current job first.');
    }
    await requireParcelWork(tx, id);
    const attemptId = 'att_' + randomUUID();
    const payload = { attemptId, accountId: id, jobId: job.id, state: 'accepted', objectiveIndex: 0, acceptedAt: Date.now() };
    await tx.query(`INSERT INTO mission_attempts(attempt_id, account_id, mission_id, state, objective_index, payload)
      VALUES ($1, $2, $3, 'accepted', 0, $4::jsonb)`, [attemptId, id, job.id, json(payload)]);
    return { attemptId, jobId: job.id, state: 'accepted', wage: job.wage };
  },

  async 'job.collect'(tx, id, params) {
    const row = await attempt(tx, id, text(params, 'attemptId'));
    const world = await requireAt(tx, id, PARCEL_COUNTERS, PARCEL_RADIUS_M, "Go to Mama Chidi's counter for the parcel.");
    // a parcel taken before map travel does not count: it can be collected again
    if (row.state !== 'accepted' && !(row.state === 'collected' && travelledSince(world, row.updated_at))) {
      throw new Rejection('wrong_step', 'The parcel is not waiting to be collected.');
    }
    await moveAttempt(tx, id, row, 'collected', 1);
    return { attemptId: row.attempt_id, state: 'collected' };
  },

  async 'job.deliver'(tx, id, params) {
    const row = await attempt(tx, id, text(params, 'attemptId'));
    if (row.state === 'delivered') throw new Rejection('already_paid', 'This job is already delivered and paid.');
    if (row.state !== 'collected') throw new Rejection('wrong_step', 'Collect the parcel first.');
    await requireDelivery(tx, id, row.updated_at);
    const job = JOBS[row.mission_id];
    await moveAttempt(tx, id, row, 'delivered', 2);
    // the wage: one ledger entry per attempt (the DB lane's wallet_single_reward index refuses a second)
    const paid = await postWallet(tx, id, { id: 'tx_wage_' + row.attempt_id, amount: job.wage, description: 'Wage: ' + job.title,
      attemptId: row.attempt_id, metadata: { jobId: job.id } });
    await recordPaid(tx, id, 'parcel', row.attempt_id, job.wage);
    const receiptId = await owning.receipt(tx, id, paid.transactionId, { kind: 'wage', jobId: job.id, employer: job.employer, amount: job.wage });
    return { attemptId: row.attempt_id, state: 'delivered', wage: job.wage, receiptId };
  },

  async 'job.cancel'(tx, id, params) {
    const row = await attempt(tx, id, text(params, 'attemptId'));
    if (!['accepted', 'collected'].includes(row.state)) throw new Rejection('not_active', 'That job is not active.');
    await moveAttempt(tx, id, row, 'cancelled', row.objective_index);
    return { attemptId: row.attempt_id, state: 'cancelled' };
  },

  /** Ownership (M4): every player buys their own copy; each purchase is one charge and one receipt. */
  'vehicle.buy': (tx, id, params, actionId, ctx) => owning.buyVehicle(tx, id, params, actionId, ctx),
  'vehicle.park': (tx, id, params, actionId, ctx) => owning.parkVehicle(tx, id, params, ctx),
  'home.rent': (tx, id, params, actionId) => owning.rentHome(tx, id, params, actionId),
  'home.buy': (tx, id, params) => owning.buyHome(tx, id, params),
  'home.pay': (tx, id, params) => owning.payRent(tx, id, params),
  'home.leave': (tx, id, params) => owning.leaveHome(tx, id, params),
  'home.live': (tx, id, params) => owning.liveIn(tx, id, params),
  'property.buy': (tx, id, params, actionId, ctx) => owning.buyProperty(tx, id, params, ctx),

  /** A fare from where the player stands to a map point (shared Abuja frame). No car is sent and no money moves. */
  async 'taxi.quote'(tx, id, params, actionId, ctx) {
    const taxi = await taxiOf(ctx);
    const d = params.destination;
    if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).some((k) => !['area', 'x', 'z'].includes(k))
        || !['abuja-estate', 'wuse-2'].includes(d.area) || ![d.x, d.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 10000)) {
      throw new RequestError(400, 'A destination is { area, x, z } in Abuja Estate or Wuse II.');
    }
    return riding(taxi, async () => {
      const player = await taxi.rider(tx, id);
      if (!player.placed) throw new Rejection('position_unknown', 'Your position has not reached the server yet.');
      if (player.occupied) throw new Error('vehicle_occupied');
      if (await taxi.activeRide(tx, id)) throw new Rejection('ride_active', 'You already have a taxi on the way.');
      const { rideId, fare, km, minutes, pickupMinutes, routeM } = await taxi.recordQuote(tx, player, { area: d.area, x: d.x, z: d.z });
      return { rideId, fare, km, minutes, pickupMinutes, routeM };
    });
  },

  /** The player's yes to the fare: a W201 with its driver is sent to the pickup. Still no money. */
  async 'taxi.request'(tx, id, params, actionId, ctx) {
    const taxi = await taxiOf(ctx);
    const rideId = rideOf(params);
    return riding(taxi, async () => ({ rideId, phase: await taxi.assignTaxi(tx, rideId, id, ctx.taxi.liveWorld, ctx.prepared) }));
  },

  /** The player gets in at the rear door: the fare is taken, and only then does the car move off. */
  async 'taxi.board'(tx, id, params, actionId, ctx) {
    const taxi = await taxiOf(ctx);
    const rideId = rideOf(params);
    return riding(taxi, async () => ({ rideId, phase: await taxi.boardTaxi(tx, rideId, id, ctx.taxi.liveWorld), fare: Number(
      (await tx.query('SELECT fare FROM taxi_rides WHERE id = $1', [rideId])).rows[0].fare) }));
  },

  /** Called off before getting in. Once paid, the ride finishes, or the server refunds it if it cannot. */
  async 'taxi.cancel'(tx, id, params, actionId, ctx) {
    const taxi = await taxiOf(ctx);
    const rideId = rideOf(params);
    return riding(taxi, async () => {
      const phase = await taxi.cancelTaxi(tx, rideId, id);
      if (!phase) throw new Rejection('ride_paid', 'You are in the car. The ride ends at the destination, or is refunded if it cannot finish.');
      return { rideId, phase };
    });
  },
};

/**
 * Slow, read-only work done before an action's transaction, so no lock or connection is held during it (Crusher's
 * rule: plan the taxi's route outside the transaction). The action itself still checks everything again inside.
 */
const PREPARE = {
  async 'taxi.request'(db, id, params, ctx) {
    if (!ctx?.taxi || !UUID.test(text(params, 'rideId'))) return undefined;
    const { rows: [ride] } = await db.query(`SELECT origin, destination FROM taxi_rides WHERE id = $1 AND account_id = $2 AND phase = 'quoted'`,
      [params.rideId, id]);
    return ride ? ctx.taxi.rides.preparePlan(ride) : undefined;
  },
};

/** M5: social life, households, shared activities, the tailor's business and achievements. */
const M5_KINDS = {
  'profile.set': (tx, id, p) => social.setProfile(tx, id, p),
  'friend.invite': (tx, id, p) => social.inviteFriend(tx, id, p),
  'friend.answer': (tx, id, p) => social.answerRequest(tx, id, p),
  'friend.cancel': (tx, id, p) => social.cancelRequest(tx, id, p),
  'friend.remove': (tx, id, p) => social.unfriend(tx, id, p),
  'player.block': (tx, id, p) => social.block(tx, id, p),
  'player.unblock': (tx, id, p) => social.unblock(tx, id, p),
  'player.mute': (tx, id, p) => social.mute(tx, id, p, true),
  'player.unmute': (tx, id, p) => social.mute(tx, id, p, false),
  'player.report': (tx, id, p) => social.report(tx, id, p),
  'npc.answer': (tx, id, p) => social.answerNpc(tx, id, p),
  'home.share': (tx, id, p) => social.shareHome(tx, id, p),
  'home.share_answer': (tx, id, p) => social.answerShare(tx, id, p),
  'home.share_update': (tx, id, p) => social.updateShare(tx, id, p),
  'home.share_end': (tx, id, p) => social.endShare(tx, id, p),
  'home.help_rent': (tx, id, p, actionId) => social.helpRent(tx, id, p, actionId),
  'activity.invite': (tx, id, p) => shared.invite(tx, id, p),
  'activity.answer': (tx, id, p) => shared.answer(tx, id, p),
  'activity.collect': (tx, id, p) => shared.collect(tx, id, p),
  'activity.deliver': (tx, id, p) => shared.deliver(tx, id, p),
  'activity.leave': (tx, id, p) => shared.leave(tx, id, p),
  'business.open': (tx, id) => business.open(tx, id),
  'business.fabric': (tx, id, p, actionId) => business.buyFabric(tx, id, p, actionId),
  'business.hire': (tx, id) => business.hire(tx, id),
  'business.dismiss': (tx, id) => business.dismiss(tx, id),
  'order.take': (tx, id) => business.takeOrder(tx, id),
  'order.deliver': (tx, id, p) => business.deliverOrder(tx, id, p),
  'order.cancel': (tx, id, p) => business.cancelOrder(tx, id, p),
  'achievement.choose': (tx, id, p) => achievements.choose(tx, id, p),
  'achievement.clear': (tx, id) => achievements.clearChoice(tx, id),
};
/** INT-02: the rest of the game's economy (docs/INT02_UNIFIED_ECONOMY_PLAN.md). */
const ECONOMY_KINDS = {
  'shop.checkout': shop.checkout, 'item.use': shop.useItem, 'home.store': shop.store, 'home.take': shop.take,
  'restaurant.order': shop.orderFood, 'restaurant.eat': shop.eatAtTable, 'restaurant.pack': shop.packMeal, 'outfit.buy': shop.buyOutfit,
  'tip.give': services.giveTip, 'service.buy': services.buyService, 'family.add': services.addHeir,
  'music.record': services.recordSong, 'music.promote': services.promoteSong, 'music.claim': services.claimRoyalties,
  'mission.start': missions.start, 'mission.step': missions.step, 'mission.cancel': missions.cancel,
  'transfer.prepare': transfers.prepare, 'transfer.confirm': transfers.confirm, 'transfer.cancel': transfers.cancel,
  'guest.convert': guest.convert,
};
for (const [kind, work] of Object.entries({ ...M5_KINDS, ...ECONOMY_KINDS })) {
  if (Object.hasOwn(KINDS, kind)) throw new Error('Duplicate game action ' + kind);
  KINDS[kind] = work;
}
/** Every action this server knows. */
export const ACTION_KINDS = Object.freeze(Object.keys(KINDS));

/** Wallet, origin, needs and the active job, as the client should show them. */
async function gameState(db, id) {
  return db.transaction(async (tx) => {
    await lockPlayers(tx, [id]);
    await settleCredits(tx, id);
    const wallet = await lockWallet(tx, id);
    const { rows: [{ economy_mode: economyMode }] } = await tx.query('SELECT economy_mode FROM accounts WHERE id = $1', [id]);
    const needs = await lockNeeds(tx, id);
    const { rows: entries } = await tx.query(`SELECT id, amount::bigint AS amount, description, created_at FROM wallet_transactions
      WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 20`, [id]);
    const { rows: [origin] } = await tx.query('SELECT origin_id FROM player_origins WHERE account_id = $1', [id]);
    const { rows: [job] } = await tx.query(`SELECT attempt_id, mission_id, state FROM mission_attempts
      WHERE account_id = $1 AND state IN ('accepted', 'collected')`, [id]);
    return {
      saveVersion: 2,
      economyMode, // 'device' for everyone until the owner approves the switch
      wallet: { ...wallet, entries: entries.map((e) => ({ id: e.id, amount: Number(e.amount), description: e.description, at: e.created_at })) },
      origin: origin?.origin_id ?? null,
      needs: needs.values,
      standing: await standingOf(tx, id),
      job: job ? { attemptId: job.attempt_id, jobId: job.mission_id, state: job.state } : null,
    };
  });
}

/** What a request says it wants, checked for shape only. */
function readRequest(body) {
  const { requestKey, kind } = body;
  const params = body.params ?? {};
  if (typeof requestKey !== 'string' || !KEY.test(requestKey)) throw new RequestError(400, 'Each action needs a request key of 8 to 80 letters, digits, - or _.');
  if (!Object.hasOwn(KINDS, kind)) throw new RequestError(400, 'That action does not exist.');
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new RequestError(400, 'Action details must be an object.');
  return { requestKey, kind, params, fingerprint: fingerprintOf(kind, params) };
}

/** The answer already given to this request, if any. Its key belongs to one action only. */
async function storedAnswer(tx, accountId, requestKey, fingerprint) {
  const { rows: [stored] } = await tx.query(`SELECT fingerprint, response FROM game_actions WHERE account_id = $1 AND request_key = $2`, [accountId, requestKey]);
  if (!stored) return null;
  if (stored.fingerprint !== fingerprint) {
    const error = new RequestError(409, 'That request key was already used for a different action.');
    error.body = { code: 'request_key_reused', message: error.message };
    throw error;
  }
  return { ...stored.response, replayed: true };
}
const keepAnswer = (tx, accountId, fingerprint, response) => tx.query(`INSERT INTO game_actions(account_id, request_key, action_id, kind, fingerprint, status, reason, response)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`, [accountId, response.requestKey, response.actionId, response.kind, fingerprint, response.status, response.reason ?? null, json(response)]);

/**
 * Settles a request whose answer never reached the player (INT-03): the stored answer if it ran, or a refusal kept under
 * its key, so that the original, still on its way through a slow network, can never run afterwards.
 */
function cancelAction(db, accountId, body) {
  const { requestKey, kind, fingerprint } = readRequest(body);
  return db.transaction(async (tx) => {
    await lockPlayers(tx, [accountId]);
    const stored = await storedAnswer(tx, accountId, requestKey, fingerprint);
    if (stored) return stored;
    const response = { actionId: 'act_' + randomUUID(), requestKey, kind, status: 'rejected', reason: 'cancelled',
      message: 'This was cancelled before it went through.', wallet: await lockWallet(tx, accountId) };
    await keepAnswer(tx, accountId, fingerprint, response);
    return response;
  });
}

async function runAction(db, accountId, body, ctx) {
  const { requestKey, kind, params, fingerprint } = readRequest(body);
  const expected = body.expectedWalletRevision;
  if (expected !== undefined && !Number.isSafeInteger(expected)) throw new RequestError(400, 'expectedWalletRevision must be a whole number.');
  let prepared;
  if (PREPARE[kind] && !(await db.query('SELECT 1 FROM game_actions WHERE account_id = $1 AND request_key = $2', [accountId, requestKey])).rows.length) {
    prepared = await PREPARE[kind](db, accountId, params, ctx);
  }

  // locks.mjs keeps two players' actions from ever waiting on each other in a circle. Should PostgreSQL still abort one
  // (40P01), or should the other player have appeared after the locks were taken, nothing of it was kept: it is logged
  // and runs again after a short random wait, at most three times more.
  for (let attempt = 1; ; attempt++) {
    try {
      return await runOnce(db, accountId, { requestKey, kind, params, expected, fingerprint, prepared }, ctx);
    } catch (error) {
      if ((error?.code !== '40P01' && !(error instanceof PartnerChanged)) || attempt >= 4) throw error;
      console.warn('Game action run again', kind, error.code ?? 'partner changed');
      await new Promise((done) => setTimeout(done, attempt * 20 + Math.random() * 60));
    }
  }
}

function runOnce(db, accountId, { requestKey, kind, params, expected, fingerprint, prepared }, ctx) {
  return db.transaction(async (tx) => {
    // one action at a time per player: a retry racing its original waits here, then finds the stored answer
    await lockForAction(tx, accountId, kind, params);
    const stored = await storedAnswer(tx, accountId, requestKey, fingerprint);
    if (stored) return stored;
    const wallet = await lockWallet(tx, accountId);
    if (expected !== undefined && expected !== wallet.revision) {
      const error = new RequestError(409, 'Your money changed since this screen was shown.');
      error.body = { code: 'stale_revision', message: error.message, wallet };
      throw error;
    }
    await settleCredits(tx, accountId); // money owed to this player arrives before they spend (rentHelp.mjs)
    const actionId = 'act_' + randomUUID();
    let outcome;
    await tx.query('SAVEPOINT game_action');
    try {
      outcome = { status: 'succeeded', result: await KINDS[kind](tx, accountId, params, actionId, { ...ctx, prepared }) };
    } catch (error) {
      if (!(error instanceof Rejection)) throw error;
      await tx.query('ROLLBACK TO SAVEPOINT game_action'); // nothing of a refused action is kept
      outcome = { status: 'rejected', reason: error.reason, message: error.message, ...(Object.keys(error.details).length ? { details: error.details } : {}) };
    }
    const response = { actionId, requestKey, kind, ...outcome, wallet: await lockWallet(tx, accountId) };
    await keepAnswer(tx, accountId, fingerprint, response);
    return response;
  });
}

const PUBLIC_RULES = ['gameday.seconds', 'parcel.per_day', 'parcel.cooldown_seconds', 'mission.per_day', 'custom.per_day', 'contract.per_day',
  'mission.cooldown_seconds', 'tailor.per_day', 'music.royalties_per_day', 'transfer.daily_limit', 'transfer.friend_hours', 'transfer.expires_minutes', 'guest.cap'];
/** Prices, limits and which features the server runs. The same for every player. */
async function economyInfo(db) {
  const rules = {};
  for (const key of PUBLIC_RULES) rules[key] = await ruleOf(db, key);
  return {
    features: FEATURES, rules,
    items: prices.ITEMS, shops: prices.SHOPS, restaurantMenu: prices.RESTAURANT_MENU, garments: prices.GARMENTS, homeCapacity: prices.HOME_CAPACITY,
    services: { vip_table: prices.VIP_TABLE.price, sponsored_post: prices.SPONSORED_POST.price, crew_recruit: prices.RECRUIT.price, campaign_rally: prices.RALLY.price,
      firearm_licence: prices.LICENCE_PRICE, wedding: prices.WEDDING.price, ransom: prices.RANSOM, ransom_with_child: prices.RANSOM / 2, ground_tax: prices.GROUND_TAX },
    weapons: prices.WEAPONS, tip: { amount: prices.TIP_AMOUNT, recipients: Object.keys(prices.TIPS) },
    music: { record: prices.STUDIO.price, promote: prices.PROMOTION.price, genres: prices.GENRES },
  };
}

/** The player's ride, after closing one whose driver was lost (reconnect; DB-05C.3). */
async function taxiState(db, id, taxi) {
  if (!taxi) return { available: false, ride: null };
  const rides = await taxi.rides;
  return db.transaction(async (tx) => {
    await rides.lockPlayer(tx, id);
    const recovered = await rides.recoverRide(tx, id);
    return { available: true, recovered: ['refunded', 'cancelled'].includes(recovered) ? recovered : null,
      ride: await rides.rideView(tx, id), wallet: await lockWallet(tx, id) };
  });
}

/**
 * The /api/game routes. `db` as for createPostgresAccountHandler; requires migrations 013-018.
 * `taxi`, if given ({ worker?: boolean, liveWorld? }), runs the server taxi; `worker` also drives its cars here.
 * `release`: a release build. Cars and listings whose rights are not cleared are neither sold nor brought out.
 */
export function createGameHandler({ db, allowedOrigins = [], taxi: taxiOptions = null, release = false }) {
  const taxi = taxiOptions ? { ...taxiOptions, rides: import('./taxi/rides.mjs') } : null;
  const ctx = { taxi: null, release: release === true };
  const locked = (id, work) => db.transaction(async (tx) => {
    await lockPlayers(tx, [id]);
    return work(tx);
  });
  let stopWorker = () => {};
  if (taxi) {
    // the taxi's road graph takes a few seconds to build: start it now, not on the first rider
    taxi.rides.then((rides) => {
      ctx.taxi = { ...taxi, rides };
      if (taxi.worker) stopWorker = startWorker(db, rides, taxi.liveWorld);
    }, (error) => console.error('The taxi could not start', error));
  }
  async function route(req, res, pathname) {
    if (req.headers.origin) allowOrigin(req, res, allowedOrigins);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' });
      res.end();
      return;
    }
    if (req.method === 'POST' && pathname === '/api/game/guest-pass') { // before sign-in: a guest has no account
      send(res, 201, await guest.issuePass(db, req.socket?.remoteAddress ?? 'local'));
      return;
    }
    const { row } = await signedIn(db, req);
    if (req.method === 'GET' && pathname === '/api/game/state') {
      send(res, 200, await gameState(db, row.id));
    } else if (req.method === 'GET' && pathname === '/api/game/economy') {
      send(res, 200, await economyInfo(db));
    } else if (req.method === 'GET' && pathname === '/api/game/wallet/history') {
      send(res, 200, await history(db, row.id, new URL(req.url, 'http://game').searchParams));
    } else if (req.method === 'GET' && pathname.startsWith('/api/game/receipts/')) {
      send(res, 200, await receiptOf(db, row.id, decodeURIComponent(pathname.slice('/api/game/receipts/'.length))));
    } else if (req.method === 'GET' && pathname === '/api/game/belongings') {
      send(res, 200, await locked(row.id, async (tx) => ({ ...await shop.belongings(tx, row.id), ...await services.servicesState(tx, row.id) })));
    } else if (req.method === 'GET' && pathname === '/api/game/missions') {
      send(res, 200, await locked(row.id, (tx) => missions.missionState(tx, row.id)));
    } else if (req.method === 'GET' && pathname === '/api/game/taxi') {
      send(res, 200, await taxiState(db, row.id, taxi));
    } else if (req.method === 'POST' && pathname === '/api/game/position') {
      const input = await readBody(req, 1024);
      const { reportPosition } = await import('./position.mjs');
      send(res, 200, await db.transaction(async (tx) => {
        await lockPlayers(tx, [row.id]);
        return reportPosition(tx, row.id, input);
      }));
    } else if (req.method === 'POST' && pathname === '/api/game/clock') {
      const { minute } = await readBody(req, 256);
      if (!Number.isSafeInteger(minute) || minute < 0) throw new RequestError(400, 'The game time is a whole number of game minutes from 0.');
      send(res, 200, await locked(row.id, (tx) => owning.reportClock(tx, row.id, minute)));
    } else if (req.method === 'GET' && pathname === '/api/game/ownership') {
      send(res, 200, await locked(row.id, (tx) => owning.ownershipState(tx, row.id, ctx)));
    } else if (req.method === 'GET' && pathname === '/api/game/social') {
      send(res, 200, await locked(row.id, (tx) => social.socialState(tx, row.id)));
    } else if (req.method === 'GET' && pathname.startsWith('/api/game/players/')) {
      const username = decodeURIComponent(pathname.slice('/api/game/players/'.length));
      if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) throw new RequestError(404, 'No player by that name.');
      send(res, 200, await db.transaction((tx) => social.publicCard(tx, row.id, username)));
    } else if (req.method === 'GET' && pathname === '/api/game/activities') {
      send(res, 200, { activities: await locked(row.id, (tx) => shared.activities(tx, row.id)) });
    } else if (req.method === 'GET' && pathname === '/api/game/business') {
      send(res, 200, await locked(row.id, (tx) => business.businessState(tx, row.id)));
    } else if (req.method === 'GET' && pathname === '/api/game/progress') {
      send(res, 200, { achievements: await locked(row.id, (tx) => achievements.progress(tx, row.id)) });
    } else if (req.method === 'POST' && pathname === '/api/game/actions') {
      if (taxi && !ctx.taxi) await taxi.rides.catch(() => {}).then(() => new Promise(setImmediate));
      const response = await runAction(db, row.id, await readBody(req, 8192), { ...ctx, address: req.socket?.remoteAddress ?? 'local' });
      send(res, response.status === 'succeeded' ? 200 : 422, response);
    } else if (req.method === 'POST' && pathname === '/api/game/actions/cancel') {
      const response = await cancelAction(db, row.id, await readBody(req, 8192));
      send(res, response.status === 'succeeded' ? 200 : 422, response);
    } else if (req.method === 'GET' && pathname.startsWith('/api/game/actions/')) {
      const key = decodeURIComponent(pathname.slice('/api/game/actions/'.length));
      const { rows: [stored] } = KEY.test(key)
        ? await db.query('SELECT response FROM game_actions WHERE account_id = $1 AND request_key = $2', [row.id, key]) : { rows: [] };
      if (stored) send(res, 200, stored.response);
      else send(res, 404, { status: 'unknown', message: 'No action with that request key has happened. It is safe to send it again.' });
    } else {
      throw new RequestError(404, 'That game action is unavailable.');
    }
  }

  const handler = (req, res, next) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (!pathname.startsWith('/api/game/')) { next(); return; }
    void route(req, res, pathname).catch((error) => {
      if (!(error instanceof RequestError)) console.error('Game service error', error);
      if (!res.headersSent) send(res, error.status ?? 500, error.status ? (error.body ?? { message: error.message }) : { message: 'The game service could not complete the request.' });
    });
  };
  /** Resolves once the taxi (if any) is loaded; for tests and start-up checks. */
  handler.ready = () => (taxi ? taxi.rides.then(() => new Promise(setImmediate)) : Promise.resolve());
  handler.close = () => stopWorker();
  return handler;
}

/** The taxi driver loop (Crusher's taxiWorker main): a pass every 250 ms while cars are due, else every second. */
function startWorker(db, rides, liveWorld) {
  let stopped = false;
  let timer = null;
  const pass = async () => {
    let count = 0;
    try { count = await rides.runBatch(db, liveWorld); } catch (error) { console.error('Taxi worker pass failed', error.code ?? error.message); }
    if (!stopped) timer = setTimeout(pass, count ? 250 : 1000);
  };
  timer = setTimeout(pass, 0);
  return () => { stopped = true; clearTimeout(timer); };
}
