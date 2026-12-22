/**
 * Ownership on the server (roadmap M4, interfaces I-11 and I-12; docs/OWNERSHIP_SERVER_M4.md): the player's game clock,
 * homes rented or bought with the rent cycle, cars bought and parked, and Estate properties. Every function runs in the
 * caller's transaction after the per-player lock (game-actions:<account>), so money, homes and the clock change together.
 *
 * Rent follows gameplay/housing.ts exactly: a game week (7 game days) is paid in advance; when it cannot be paid there is
 * a warning, three game days' grace, then the player is moved out. The clock runs only in play, so a long absence never
 * charges rent. Each week's rent is paid at most once: one row in home_rent_payments and a ledger id fixed by its due day
 * (tx_rent_<tenancy>_d<day>). Money friends paid towards it comes off first (rentHelp.mjs).
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { giveBack, heldFor, helpersFor, recordRent } from './rentHelp.mjs';
import { CAR_PRICES, GAME_MINUTES_PER_REAL_MINUTE, GOVERNMENT_VEHICLES, GRACE_DAYS, HOMES, PROPERTIES, RENT_WEEK, STARTER_HOME,
  carAvailable, carForSale, gameDay, licenceOf, newPlate } from './ownershipCatalogue.mjs';

/** Real minutes counted between two clock reports at most: time away from the game does not move the clock. */
export const MAX_REAL_MINUTES = 10;
const json = (value) => JSON.stringify(value);

export async function receipt(tx, accountId, transactionId, body) {
  const receiptId = 'rcpt_' + randomUUID();
  await tx.query('INSERT INTO purchase_receipts(receipt_id, account_id, transaction_id, receipt) VALUES ($1, $2, $3, $4::jsonb)',
    [receiptId, accountId, transactionId, json({ receiptId, ...body })]);
  return receiptId;
}

export async function deed(tx, accountId, itemId, kind, name) {
  const ownershipId = kind.slice(0, 4) + '_' + randomUUID();
  await tx.query(`INSERT INTO player_ownership(ownership_id, account_id, item_id, ownership_kind, item_name, purchased_at)
    VALUES ($1, $2, $3, $4, $5, clock_timestamp())`, [ownershipId, accountId, itemId ?? ownershipId, kind, name]);
  return ownershipId;
}

const event = (tx, accountId, homeId, kind, day, amount = null) =>
  tx.query('INSERT INTO player_home_events(account_id, home_id, kind, game_day, amount) VALUES ($1, $2, $3, $4, $5)', [accountId, homeId, kind, day, amount]);

/** Pays once per ledger id; false (nothing written) if the wallet cannot cover it. */
async function payOnce(tx, accountId, entry) {
  if ((await tx.query('SELECT 1 FROM wallet_transactions WHERE account_id = $1 AND id = $2', [accountId, entry.id])).rows.length) return true;
  await tx.query('SAVEPOINT rent_payment');
  try {
    await postWallet(tx, accountId, entry);
    await tx.query('RELEASE SAVEPOINT rent_payment');
    return true;
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT rent_payment');
    if (error instanceof Rejection && error.reason === 'insufficient_funds') return false;
    throw error;
  }
}

// ---- the clock ----

export async function clockOf(tx, accountId) {
  const { rows: [c] } = await tx.query(`SELECT game_minute, revision,
      extract(epoch FROM clock_timestamp() - reported_at)::float8 AS elapsed FROM player_clock WHERE account_id = $1 FOR UPDATE`, [accountId]);
  return c ? { minute: Number(c.game_minute), day: gameDay(Number(c.game_minute)), elapsed: c.elapsed, revision: Number(c.revision) } : null;
}

async function setClock(tx, accountId, minute) {
  await tx.query(`UPDATE player_clock SET game_minute = $2, reported_at = clock_timestamp(), revision = revision + 1 WHERE account_id = $1`, [accountId, minute]);
}

const SELF_ID = 'self';

/**
 * The homes a player starts with, when the server first learns their game day (demoEconomy.ts starterHousing and
 * savedHousing): a new player rents the slum room with the first week free; an account moved from the old store keeps
 * the homes its save held, field by field, and a save from before homes could be rented keeps No. 12, owned.
 */
export async function startHomes(tx, accountId, day, economyFromSave) {
  if ((await tx.query('SELECT 1 FROM player_homes WHERE account_id = $1 UNION ALL SELECT 1 FROM player_home_events WHERE account_id = $1', [accountId])).rows.length) return;
  // the operator's import, or the save a balance was opened from (opening.mjs); never one a player sent since
  const legacy = economyFromSave ? { save: { economy: economyFromSave } }
    : (await tx.query('SELECT save FROM legacy_game_saves WHERE account_id = $1', [accountId])).rows[0];
  const economy = legacy?.save?.economy;
  const h = economy?.housing;
  const starter = [{ homeId: STARTER_HOME, tenure: 'rent', since: 0, paidThrough: -1, overdueSince: null }];
  let tenancies, livingIn;
  if (h && typeof h === 'object') {
    const num = (v, d) => (Number.isInteger(v) ? v : d);
    tenancies = (Array.isArray(h.tenancies) ? h.tenancies : [])
      .filter((t) => t && Object.hasOwn(HOMES, t.homeId) && (t.tenure === 'rent' || t.tenure === 'own'))
      .map((t) => ({ homeId: t.homeId, tenure: t.tenure, since: num(t.since, 1), paidThrough: num(t.paidThrough, 0), overdueSince: Number.isInteger(t.overdueSince) ? t.overdueSince : null }))
      .filter((t, i, all) => all.findIndex((o) => o.homeId === t.homeId) === i);
    livingIn = tenancies.some((t) => t.homeId === h.livingIn) ? h.livingIn : tenancies[0]?.homeId ?? null;
  } else if (legacy && economy?.home?.ownerId === SELF_ID) {
    tenancies = [{ homeId: 'no12', tenure: 'own', since: 1, paidThrough: null, overdueSince: null }];
    livingIn = 'no12';
  } else {
    tenancies = starter;
    livingIn = STARTER_HOME;
  }
  for (const t of tenancies) {
    const rent = t.tenure === 'rent';
    // a starter tenancy (since 0) begins today with its first week free (demoEconomy.ts housingTick)
    const fresh = rent && t.since < 1;
    const since = fresh ? day : Math.max(1, t.since);
    const paidThrough = rent ? (fresh ? day + RENT_WEEK - 1 : t.paidThrough) : null;
    await tx.query(`INSERT INTO player_homes(account_id, home_id, tenure, tenancy, since_day, paid_through, overdue_since, living_in)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [accountId, t.homeId, t.tenure, `start_${t.homeId}`, since, paidThrough, rent ? t.overdueSince : null, t.homeId === livingIn]);
    await event(tx, accountId, t.homeId, rent ? 'rented' : 'bought', since);
    if (!rent) await deed(tx, accountId, 'home:' + t.homeId, 'home', HOMES[t.homeId].name);
  }
}

/** What was stored in a home the player leaves goes into the Bag (demoEconomy.ts vacate). */
async function emptyHome(tx, accountId, homeId) {
  await tx.query(`INSERT INTO player_items(account_id, location, item_id, quantity)
    SELECT account_id, 'bag', item_id, quantity FROM player_home_items WHERE account_id = $1 AND home_id = $2
    ON CONFLICT (account_id, location, item_id) DO UPDATE SET quantity = player_items.quantity + excluded.quantity`, [accountId, homeId]);
  await tx.query('DELETE FROM player_home_items WHERE account_id = $1 AND home_id = $2', [accountId, homeId]);
}

/** Moves a player out of a home: the next home they hold becomes where they live. */
async function vacate(tx, accountId, homeId, day, kind) {
  const { rows: [left] } = await tx.query('SELECT tenancy FROM player_homes WHERE account_id = $1 AND home_id = $2', [accountId, homeId]);
  if (left) await giveBack(tx, accountId, left.tenancy);
  await emptyHome(tx, accountId, homeId);
  await tx.query('DELETE FROM player_homes WHERE account_id = $1 AND home_id = $2', [accountId, homeId]);
  await tx.query(`UPDATE player_homes SET living_in = true WHERE account_id = $1 AND home_id = (SELECT home_id FROM player_homes
    WHERE account_id = $1 ORDER BY since_day, home_id LIMIT 1) AND NOT EXISTS (SELECT 1 FROM player_homes WHERE account_id = $1 AND living_in)`, [accountId]);
  await event(tx, accountId, homeId, kind, day);
}

/** Rent for every rented home up to game day `day` (housing.ts stepRent). Returns what happened. */
export async function stepHomes(tx, accountId, day) {
  const { rows } = await tx.query(`SELECT * FROM player_homes WHERE account_id = $1 AND tenure = 'rent' ORDER BY home_id FOR UPDATE`, [accountId]);
  const events = [];
  for (const t of rows) {
    const home = HOMES[t.home_id];
    let paidThrough = t.paid_through;
    let overdue = t.overdue_since;
    let gone = false;
    while (day > paidThrough) {
      const due = paidThrough + 1;
      const fromFriends = await heldFor(tx, accountId, t.tenancy, due); // never more than the rent (social.mjs helpRent)
      const left = home.weeklyRent - fromFriends;
      const paid = left === 0 || await payOnce(tx, accountId, { id: `tx_rent_${t.tenancy}_d${due}`, amount: -left,
        description: 'Weekly rent: ' + home.name, metadata: { homeId: t.home_id, dueDay: due, ...(fromFriends ? { fromFriends } : {}) } });
      if (paid) {
        await recordRent(tx, accountId, { homeId: t.home_id, tenancy: t.tenancy, dueDay: due, total: home.weeklyRent, fromFriends });
        paidThrough += RENT_WEEK;
        overdue = null;
        events.push({ kind: 'paid', homeId: t.home_id, amount: home.weeklyRent, ...(fromFriends ? { fromFriends } : {}), through: paidThrough });
        await event(tx, accountId, t.home_id, 'rent_paid', due, home.weeklyRent);
        continue;
      }
      const since = overdue ?? due;
      if (day - since >= GRACE_DAYS) {
        gone = true;
        events.push({ kind: 'moved_out', homeId: t.home_id });
        await vacate(tx, accountId, t.home_id, day, 'evicted');
        break;
      }
      if (overdue === null) await event(tx, accountId, t.home_id, 'overdue', day, home.weeklyRent);
      overdue = since;
      events.push({ kind: 'overdue', homeId: t.home_id, amount: left, daysLeft: GRACE_DAYS - (day - since) });
      break;
    }
    if (!gone && (paidThrough !== t.paid_through || overdue !== t.overdue_since)) {
      await tx.query('UPDATE player_homes SET paid_through = $3, overdue_since = $4, updated_at = clock_timestamp() WHERE account_id = $1 AND home_id = $2',
        [accountId, t.home_id, paidThrough, overdue]);
    }
  }
  return events;
}

/**
 * The client's game clock (game minutes from the start of day 1). The first report sets it; later ones may move it on
 * by at most 30 game minutes per real minute since the last (counting at most 10 real minutes), never back. A report
 * beyond that is accepted only as far as allowed (`clamped`), and the client takes the server's time.
 */
export async function reportClock(tx, accountId, minute) {
  const clock = await clockOf(tx, accountId);
  if (!clock) {
    await tx.query('INSERT INTO player_clock(account_id, game_minute) VALUES ($1, $2)', [accountId, minute]);
    await startHomes(tx, accountId, gameDay(minute));
    return { minute, day: gameDay(minute), clamped: false, events: await stepHomes(tx, accountId, gameDay(minute)) };
  }
  const allowed = clock.minute + Math.ceil(GAME_MINUTES_PER_REAL_MINUTE * Math.min(clock.elapsed / 60, MAX_REAL_MINUTES) * 1.05) + 10;
  const next = Math.max(clock.minute, Math.min(minute, allowed));
  if (next !== clock.minute) await setClock(tx, accountId, next);
  return { minute: next, day: gameDay(next), clamped: next !== minute, events: await stepHomes(tx, accountId, gameDay(next)) };
}

/** Sleeping moves the clock on by the hours slept (needs.sleep), and rent with it. Null without a clock yet. */
export async function sleepClock(tx, accountId, hours) {
  const clock = await clockOf(tx, accountId);
  if (!clock) return null;
  const next = clock.minute + hours * 60;
  await setClock(tx, accountId, next);
  return { minute: next, day: gameDay(next), events: await stepHomes(tx, accountId, gameDay(next)) };
}

async function today(tx, accountId) {
  const clock = await clockOf(tx, accountId);
  if (!clock) throw new Rejection('clock_unknown', 'The game time has not reached the server yet.');
  await stepHomes(tx, accountId, clock.day);
  return clock.day;
}

// ---- actions (each inside the game action's transaction; actions.mjs) ----

const textParam = (params, key) => (typeof params[key] === 'string' ? params[key] : '');

export async function buyVehicle(tx, accountId, params, actionId, { release = false } = {}) {
  const typeId = textParam(params, 'typeId');
  if (GOVERNMENT_VEHICLES.has(typeId)) throw new Rejection('government_vehicle', 'Police vehicles belong to the government and are not for sale.');
  const car = carForSale(typeId, { release });
  if (!car) throw new Rejection('not_for_sale', 'That car is not for sale.');
  const paid = await postWallet(tx, accountId, { id: 'tx_' + actionId, amount: -car.price, description: 'Car dealership: ' + typeId, metadata: { typeId } });
  const ownershipId = await deed(tx, accountId, null, 'vehicle', typeId);
  const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM player_vehicles WHERE account_id = $1', [accountId]);
  const plate = newPlate(n + 1);
  await tx.query(`INSERT INTO player_vehicles(account_id, ownership_id, type_id, plate, price, transaction_id) VALUES ($1, $2, $3, $4, $5, $6)`,
    [accountId, ownershipId, typeId, plate, car.price, paid.transactionId]);
  const receiptId = await receipt(tx, accountId, paid.transactionId, { kind: 'vehicle', typeId, plate, price: car.price, licence: car.licence });
  return { vehicleId: ownershipId, typeId, plate, price: car.price, receiptId };
}

/** Where the player left their car: within 15 m of where the server has the player (the player has just got out). */
export async function parkVehicle(tx, accountId, params, { release = false } = {}) {
  const { vehicleId, districtId, x, z, yaw = 0 } = params;
  if (typeof vehicleId !== 'string' || !['abuja-estate', 'wuse-2'].includes(districtId)
      || ![x, z, yaw].every((v) => Number.isFinite(v)) || Math.abs(x) >= 10000 || Math.abs(z) >= 10000) {
    throw new RequestError(400, 'Parking needs vehicleId, districtId, x, z and optionally yaw.');
  }
  const { rows: [car] } = await tx.query('SELECT type_id FROM player_vehicles WHERE account_id = $1 AND ownership_id = $2 FOR UPDATE', [accountId, vehicleId]);
  if (!car) throw new Rejection('not_owner', 'That car is not yours.');
  if (!carAvailable(car.type_id, { release })) throw new Rejection('vehicle_unavailable', 'That car is not available in this version of the game.');
  const { rows: [w] } = await tx.query('SELECT district, x, z, moved_at FROM player_worlds WHERE account_id = $1', [accountId]);
  if (!w || w.moved_at === null) throw new Rejection('position_unknown', 'Your position has not reached the server yet.');
  const { toAbuja } = await import('../../client/src/world/link/abujaNetwork.ts');
  const [ax, az] = toAbuja(w.district, w.x, w.z);
  const [bx, bz] = toAbuja(districtId, x, z);
  if (Math.hypot(ax - bx, az - bz) > 15) throw new Rejection('too_far', 'You can only park a car where you are.');
  const parked = { districtId, x, z, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) };
  await tx.query('UPDATE player_vehicles SET parked = $3::jsonb WHERE account_id = $1 AND ownership_id = $2', [accountId, vehicleId, json(parked)]);
  return { vehicleId, parked };
}

function homeOf(params) {
  const homeId = textParam(params, 'homeId');
  if (!Object.hasOwn(HOMES, homeId)) throw new Rejection('unknown_home', 'That home is not on the market.');
  return HOMES[homeId];
}
const heldHome = async (tx, accountId, homeId) =>
  (await tx.query('SELECT * FROM player_homes WHERE account_id = $1 AND home_id = $2 FOR UPDATE', [accountId, homeId])).rows[0];

/** Rent a home: the first week is paid now. Every player rents their own copy; several homes are allowed (K16). */
export async function rentHome(tx, accountId, params, actionId) {
  const home = homeOf(params);
  const day = await today(tx, accountId);
  const held = await heldHome(tx, accountId, home.id);
  if (held) throw new Rejection(held.tenure === 'own' ? 'already_owned' : 'already_rented', `You already ${held.tenure === 'own' ? 'own' : 'rent'} ${home.name}.`);
  const tenancy = actionId;
  const paid = await postWallet(tx, accountId, { id: `tx_rent_${tenancy}_d${day}`, amount: -home.weeklyRent,
    description: 'First week, rent: ' + home.name, metadata: { homeId: home.id, dueDay: day } });
  const { rows: [{ living }] } = await tx.query('SELECT bool_or(living_in) IS TRUE AS living FROM player_homes WHERE account_id = $1', [accountId]);
  await tx.query(`INSERT INTO player_homes(account_id, home_id, tenure, tenancy, since_day, paid_through, living_in) VALUES ($1, $2, 'rent', $3, $4, $5, $6)`,
    [accountId, home.id, tenancy, day, day + RENT_WEEK - 1, !living]);
  await recordRent(tx, accountId, { homeId: home.id, tenancy, dueDay: day, total: home.weeklyRent });
  await event(tx, accountId, home.id, 'rented', day, home.weeklyRent);
  const receiptId = await receipt(tx, accountId, paid.transactionId, { kind: 'rent', homeId: home.id, name: home.name, amount: home.weeklyRent, fromDay: day, toDay: day + RENT_WEEK - 1 });
  return { homeId: home.id, tenure: 'rent', paidThrough: day + RENT_WEEK - 1, amount: home.weeklyRent, receiptId };
}

/** Buy a home outright, once. Buying the home you rent ends the rent. */
export async function buyHome(tx, accountId, params) {
  const home = homeOf(params);
  const day = await today(tx, accountId);
  const held = await heldHome(tx, accountId, home.id);
  if (held?.tenure === 'own') throw new Rejection('already_owned', `You already own ${home.name}.`);
  const id = `tx_home_buy_${home.id}`;
  const paid = await postWallet(tx, accountId, { id, amount: -home.price, description: 'Bought: ' + home.name, metadata: { homeId: home.id } });
  await deed(tx, accountId, 'home:' + home.id, 'home', home.name);
  if (held) {
    await giveBack(tx, accountId, held.tenancy);
    await tx.query(`UPDATE player_homes SET tenure = 'own', paid_through = NULL, overdue_since = NULL, updated_at = clock_timestamp()
      WHERE account_id = $1 AND home_id = $2`, [accountId, home.id]);
  } else {
    const { rows: [{ living }] } = await tx.query('SELECT bool_or(living_in) IS TRUE AS living FROM player_homes WHERE account_id = $1', [accountId]);
    await tx.query(`INSERT INTO player_homes(account_id, home_id, tenure, tenancy, since_day, living_in) VALUES ($1, $2, 'own', $3, $4, $5)`, [accountId, home.id, id, day, !living]);
  }
  await event(tx, accountId, home.id, 'bought', day, home.price);
  const receiptId = await receipt(tx, accountId, paid.transactionId, { kind: 'home', homeId: home.id, name: home.name, price: home.price });
  return { homeId: home.id, tenure: 'own', price: home.price, receiptId };
}

/** Pay rent that is due now (after a warning, once there is money). */
export async function payRent(tx, accountId, params) {
  const home = homeOf(params);
  const clock = await clockOf(tx, accountId);
  if (!clock) throw new Rejection('clock_unknown', 'The game time has not reached the server yet.');
  const held = await heldHome(tx, accountId, home.id);
  if (!held || held.tenure !== 'rent') throw new Rejection('not_tenant', `You don't rent ${home.name}.`);
  if (clock.day <= held.paid_through) throw new Rejection('already_paid', `Rent is paid until day ${held.paid_through}.`);
  const events = await stepHomes(tx, accountId, clock.day);
  if (!events.some((e) => e.kind === 'paid' && e.homeId === home.id)) {
    throw new Rejection('insufficient_funds', 'Not enough money for the rent.',
      { needed: home.weeklyRent - await heldFor(tx, accountId, held.tenancy, held.paid_through + 1) });
  }
  return { homeId: home.id, events };
}

/** Leave a rented home. An owned home is kept: choose another home to live in instead (the deed is never lost). */
export async function leaveHome(tx, accountId, params) {
  const home = homeOf(params);
  const day = await today(tx, accountId);
  const held = await heldHome(tx, accountId, home.id);
  if (!held) throw new Rejection('not_tenant', `You don't live in ${home.name}.`);
  if (held.tenure === 'own') throw new Rejection('home_owned', `You own ${home.name}. Choose another home to live in; it stays yours.`);
  await vacate(tx, accountId, home.id, day, 'moved_out');
  return { homeId: home.id, left: true };
}

export async function liveIn(tx, accountId, params) {
  const home = homeOf(params);
  if (!(await heldHome(tx, accountId, home.id))) throw new Rejection('not_tenant', `You don't rent or own ${home.name}.`);
  await tx.query('UPDATE player_homes SET living_in = false WHERE account_id = $1 AND living_in AND home_id <> $2', [accountId, home.id]);
  await tx.query('UPDATE player_homes SET living_in = true WHERE account_id = $1 AND home_id = $2', [accountId, home.id]);
  return { homeId: home.id, livingIn: true };
}

/** Buy an Estate app property, once per player (every player may own their own copy). */
export async function buyProperty(tx, accountId, params, { release = false } = {}) {
  const listingId = textParam(params, 'listingId');
  const listing = Object.hasOwn(PROPERTIES, listingId) ? PROPERTIES[listingId] : null;
  if (!listing || (release && listing.devOnly)) throw new Rejection('not_for_sale', 'This property is not for sale.');
  if ((await tx.query('SELECT 1 FROM player_properties WHERE account_id = $1 AND listing_id = $2', [accountId, listingId])).rows.length) {
    throw new Rejection('already_owned', `The ${listing.label} is already yours.`);
  }
  const paid = await postWallet(tx, accountId, { id: 'tx_property_' + listingId, amount: -listing.price, description: 'Property: ' + listing.label, metadata: { listingId } });
  const ownershipId = await deed(tx, accountId, 'property:' + listingId, 'property', listing.label);
  await tx.query('INSERT INTO player_properties(account_id, listing_id, ownership_id, price, transaction_id) VALUES ($1, $2, $3, $4, $5)',
    [accountId, listingId, ownershipId, listing.price, paid.transactionId]);
  const receiptId = await receipt(tx, accountId, paid.transactionId, { kind: 'property', listingId, label: listing.label, price: listing.price });
  return { listingId, price: listing.price, receiptId };
}

/** Everything the player owns or rents, the clock, and what is for sale at the server's prices. */
export async function ownershipState(tx, accountId, { release = false } = {}) {
  const clock = await clockOf(tx, accountId);
  if (clock) await stepHomes(tx, accountId, clock.day);
  const { rows: cars } = await tx.query('SELECT ownership_id, type_id, plate, price, parked, bought_at FROM player_vehicles WHERE account_id = $1 ORDER BY bought_at', [accountId]);
  const { rows: homes } = await tx.query('SELECT * FROM player_homes WHERE account_id = $1 ORDER BY since_day, home_id', [accountId]);
  const help = {};
  for (const h of homes) {
    if (h.tenure !== 'rent') continue;
    const from = await helpersFor(tx, accountId, h.tenancy, h.paid_through + 1);
    const held = from.reduce((n, f) => n + f.amount, 0);
    help[h.home_id] = { held, left: HOMES[h.home_id].weeklyRent - held, from };
  }
  const { rows: props } = await tx.query('SELECT listing_id, price, bought_at FROM player_properties WHERE account_id = $1 ORDER BY bought_at', [accountId]);
  const { rows: events } = await tx.query('SELECT home_id, kind, game_day, amount, created_at FROM player_home_events WHERE account_id = $1 ORDER BY id DESC LIMIT 10', [accountId]);
  return {
    clock: clock ? { minute: clock.minute, day: clock.day } : null,
    vehicles: cars.map((c) => ({ vehicleId: c.ownership_id, typeId: c.type_id, plate: c.plate, price: Number(c.price), parked: c.parked,
      licence: licenceOf(c.type_id), available: carAvailable(c.type_id, { release }) })),
    homes: homes.map((h) => ({ homeId: h.home_id, name: HOMES[h.home_id]?.name ?? h.home_id, tenure: h.tenure, sinceDay: h.since_day,
      paidThrough: h.paid_through, overdueSince: h.overdue_since, livingIn: h.living_in,
      ...(h.tenure === 'rent' ? { weeklyRent: HOMES[h.home_id].weeklyRent, nextDueDay: h.paid_through + 1, rentHelp: help[h.home_id],
        ...(h.overdue_since !== null && clock ? { graceDaysLeft: Math.max(0, GRACE_DAYS - (clock.day - h.overdue_since)) } : {}) } : {}) })),
    properties: props.map((p) => ({ listingId: p.listing_id, label: PROPERTIES[p.listing_id]?.label ?? p.listing_id, price: Number(p.price) })),
    events: events.map((e) => ({ homeId: e.home_id, kind: e.kind, day: e.game_day, amount: e.amount === null ? null : Number(e.amount) })),
    forSale: {
      vehicles: Object.keys(CAR_PRICES).map((t) => carForSale(t, { release })).filter(Boolean),
      homes: Object.values(HOMES).map(({ id, name, weeklyRent, price }) => ({ homeId: id, name, weeklyRent, price })),
      properties: Object.entries(PROPERTIES).filter(([, l]) => !(release && l.devOnly)).map(([listingId, l]) => ({ listingId, label: l.label, price: l.price })),
    },
  };
}
