/**
 * Where the money in a save came from (INT-02, D1 and D2). A save is written by the player's device, so its balance is a
 * claim. Its own history (economy.transactions, never trimmed by the game) is checked against what the game can pay.
 * This reads a save and changes nothing. An edited save with a careful false history can still pass: that is why a guest's
 * money has a cap, and why an existing player's odd balance goes to a person and is never cut by a rule.
 */
import { createHash } from 'node:crypto';
import { CAR_PRICES, HOMES, PROPERTIES, licenceOf } from './ownershipCatalogue.mjs';
import { JOBS, ORIGIN_BALANCE } from './catalogue.mjs';
import { GARMENTS, ITEMS, LICENCE_PRICE, PROMOTION, STUDIO, WEAPONS } from './priceList.mjs';
import { CUSTOM_MISSION_REWARD, seededFactionMissions } from '../../client/src/gameplay/missionsCore.ts';

const SELF = 'self';
/** The balance every device started with before origins, and now until one is chosen. */
const DEVICE_START = 25_000;
const STORY = seededFactionMissions();
const CUSTOM = Object.values(CUSTOM_MISSION_REWARD);
/** Paid at one tap, without limit, on the device (D3). */
const UNLIMITED = new Set(['w2-towers', 'w2-vault', 'aso_rock_treasury', 'naijabeats_royalties']);
const TEST = new Set(['test-funds', 'qa_setup']);

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const counts = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).filter(([, n]) => Number.isSafeInteger(n) && n > 0) : []);

export const digestOf = (save) => createHash('sha256').update(JSON.stringify(save)).digest('hex');
/** The save's balance, or null if it holds none (no save, or a version 2 save, which carries no wallet). */
export const balanceOf = (save) => (Number.isFinite(save?.economy?.balance) && save.economy.balance >= 0 ? Math.floor(save.economy.balance) : null);

/** The player's own songs, as naijaBeatsCore.ts snapshot() saves them. */
export const songsOf = (save) => list(save.music?.playerTracks).filter((t) => t.isPlayerOwned === true);

/** What the save says the player has, limited to what the server knows. `unknown` counts the rest. */
export function goodsOf(save) {
  const e = save.economy ?? {};
  let unknown = 0;
  const items = (v) => counts(v).filter(([id, n]) => { const ok = Object.hasOwn(ITEMS, id) && n <= 1_000_000; if (!ok) unknown++; return ok; });
  const cars = list(save.owned?.vehicles).filter((v) => { const ok = Object.hasOwn(CAR_PRICES, v.typeId) && !!licenceOf(v.typeId); if (!ok) unknown++; return ok; });
  const uniq = (ids, known) => [...new Set(ids)].filter((id) => { const ok = typeof id === 'string' && Object.hasOwn(known, id); if (!ok) unknown++; return ok; });
  return {
    // a dine-in meal already paid for and still on the table is packed into the Bag
    bag: [e.inventory, ...list(e.dineIn).filter((o) => o.status === 'served').map((o) => o.remaining)].flatMap(items), no12: items(e.home?.storage), room: items(e.housing?.roomStorage),
    clothes: uniq(list(e.outfitReceipts).map((r) => r.outfitId), GARMENTS),
    cars: cars.map((v) => ({ typeId: v.typeId, plate: typeof v.plate === 'string' && v.plate.length >= 3 && v.plate.length <= 16 ? v.plate : null, parked: v.parked ?? null })),
    properties: uniq(list(save.properties?.owned).map((p) => p.id), PROPERTIES),
    ownedHomes: list(e.housing?.tenancies).filter((t) => t.tenure === 'own' && Object.hasOwn(HOMES, t.homeId)).map((t) => t.homeId),
    // No. 12 was given to every player before homes could be bought
    grantedHome: !e.housing || e.home?.acquiredBy === 'starter_grant',
    licence: save.armory?.hasFirearmLicense === true,
    weapons: uniq((Array.isArray(save.armory?.ownedWeapons) ? save.armory.ownedWeapons : []).filter((w) => w !== 'none'), WEAPONS),
    unknown,
  };
}

function valueOf(g) {
  const sum = (rows, price) => rows.reduce((n, r) => n + price(r), 0);
  const things = (rows) => sum(rows, ([id, n]) => ITEMS[id].price * n);
  return things(g.bag) + things(g.no12) + things(g.room) + sum(g.clothes, (id) => GARMENTS[id].price) + sum(g.cars, (c) => CAR_PRICES[c.typeId])
    + sum(g.properties, (id) => PROPERTIES[id].price) + sum(g.ownedHomes, (id) => (id === 'no12' && g.grantedHome ? 0 : HOMES[id].price))
    + (g.licence ? LICENCE_PRICE : 0) + sum(g.weapons, (id) => WEAPONS[id].price);
}

/**
 * @returns found: the save's balance; verified: what is left of the income the game pays once and can be recognised
 * (starting money, the one parcel wage, each story mission once, refunds of real charges); flags: what does not add up.
 */
export function auditSave(save, { repeatableAbove, balanceAbove } = {}) {
  const found = balanceOf(save);
  const flags = new Set();
  const goods = goodsOf(save);
  const e = save.economy ?? {};
  let credits = 0, debits = 0, known = 0, repeatable = 0, royalties = 0, start = false, wage = false;
  const done = new Set(), ids = new Set();
  const charges = new Map();
  if (!Array.isArray(e.transactions)) flags.add('no_history');
  const history = list(e.transactions);
  for (const t of history) if (t.senderId === SELF) charges.set(t.id, t.amount);
  for (const t of history) {
    if (!Number.isSafeInteger(t.amount) || t.amount < 0 || typeof t.id !== 'string' || ids.has(t.id)) { flags.add('bad_entry'); continue; }
    ids.add(t.id);
    if (t.senderId === SELF && t.recipientId !== SELF) {
      debits += t.amount;
      if (t.recipientId === 'naijabeats_studio' && t.amount === STUDIO.price) royalties += STUDIO.royalties;
      if (t.recipientId === 'naijabeats_promo' && t.amount === PROMOTION.price) royalties += PROMOTION.royalties;
      continue;
    }
    if (t.recipientId !== SELF || t.senderId === SELF) { flags.add('bad_entry'); continue; }
    credits += t.amount;
    const story = typeof t.senderId === 'string' && STORY.find((m) => t.senderId.startsWith(`mission_${m.id}_`));
    if (t.id === 'tx_init_01' && !start && t.amount === (Object.hasOwn(ORIGIN_BALANCE, e.origin ?? '') ? ORIGIN_BALANCE[e.origin] : DEVICE_START)) { start = true; known += t.amount; }
    else if (t.senderId === 'abuja_express' && !wage && t.amount === JOBS.job_parcel_01.wage) { wage = true; known += t.amount; }
    else if (t.id.endsWith(':refund') && charges.get(t.id.slice(0, -7)) === t.amount) known += t.amount;
    else if (story && t.amount === story.rewardNaira && !done.has(story.id)) { done.add(story.id); known += t.amount; }
    else if (String(t.senderId).startsWith('mission_') && (CUSTOM.includes(t.amount) || STORY.some((m) => m.rewardNaira === t.amount))) repeatable += t.amount;
    else if (TEST.has(t.senderId)) flags.add('test_money');
    else if (UNLIMITED.has(t.senderId)) flags.add('unlimited_earner');
    else flags.add('unknown_credit');
  }
  if (found === null || credits - debits !== found) flags.add('history_mismatch');
  const value = valueOf(goods);
  if (value > debits) flags.add('goods_exceed_spending');
  if (goods.unknown) flags.add('unknown_goods');
  const songs = songsOf(save);
  if (songs.some((t) => Number(t.royaltiesUnclaimed) > STUDIO.royalties + PROMOTION.royalties)) flags.add('unlimited_earner');
  // royalties waiting to be claimed are money too: each studio session and promotion paid for explains a fixed amount
  if (songs.reduce((n, t) => n + (Number(t.royaltiesUnclaimed) || 0), 0) > royalties) flags.add('unexplained_royalties');
  if (repeatableAbove !== undefined && repeatable > repeatableAbove) flags.add('repeated_missions');
  if (balanceAbove !== undefined && found > balanceAbove) flags.add('large_balance');
  return { found: found ?? 0, verified: Math.max(0, Math.min(found ?? 0, known - debits)), known, credits, debits, repeatable, goods, goodsValue: value, flags: [...flags].sort() };
}
