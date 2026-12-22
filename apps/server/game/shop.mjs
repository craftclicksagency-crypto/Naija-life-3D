/**
 * Shops, the Bag, home storage, the restaurant and clothes on the server (INT-02). A purchase is one action: the charge,
 * the goods and the receipt are kept together or not at all. Runs inside the game action's transaction (actions.mjs).
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { EFFECTS, apply } from './needs.mjs';
import { lockNeeds, saveNeeds } from './needsStore.mjs';
import { receipt } from './ownership.mjs';
import { addStanding } from './standing.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { GARMENTS, HOME_CAPACITY, ITEMS, MAX_ORDER_PORTIONS, MAX_QUANTITY, MAX_STORAGE_MOVE, OUTFIT_CLOUT, RESTAURANT_MENU,
  RESTAURANT_TABLES, SHOPS } from './priceList.mjs';

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');

// ---- the Bag ----

export async function addToBag(tx, id, itemId, quantity) {
  await tx.query(`INSERT INTO player_items(account_id, location, item_id, quantity) VALUES ($1, 'bag', $2, $3)
    ON CONFLICT (account_id, location, item_id) DO UPDATE SET quantity = player_items.quantity + $3`, [id, itemId, quantity]);
}
/** Takes items out of the Bag; refuses if there are fewer. */
async function takeFromBag(tx, id, itemId, quantity) {
  const { rows: [held] } = await tx.query(`SELECT quantity FROM player_items WHERE account_id = $1 AND location = 'bag' AND item_id = $2 FOR UPDATE`, [id, itemId]);
  const have = held?.quantity ?? 0;
  if (have < quantity) throw new Rejection('not_enough_items', `You have ${have} ${ITEMS[itemId].name} in your Bag.`, { have });
  if (have === quantity) await tx.query(`DELETE FROM player_items WHERE account_id = $1 AND location = 'bag' AND item_id = $2`, [id, itemId]);
  else await tx.query(`UPDATE player_items SET quantity = quantity - $3 WHERE account_id = $1 AND location = 'bag' AND item_id = $2`, [id, itemId, quantity]);
  return have - quantity;
}

/** The order's lines at the server's prices. `lines` is { itemId: quantity }; anything else in the request is refused. */
function priced(lines, allowed) {
  if (!lines || typeof lines !== 'object' || Array.isArray(lines)) throw new RequestError(400, 'An order is a list of items and quantities.');
  const entries = Object.entries(lines);
  if (!entries.length || entries.length > 40) throw new RequestError(400, 'Choose at least one item.');
  const out = entries.map(([itemId, quantity]) => {
    if (!allowed.includes(itemId)) throw new Rejection('not_sold_here', 'Something in the order is not sold here.', { itemId: itemId.slice(0, 40) });
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new RequestError(400, `Quantities are whole numbers from 1 to ${MAX_QUANTITY}.`);
    const { name, price } = ITEMS[itemId];
    return { itemId, name, quantity, unitPrice: price, lineTotal: price * quantity };
  });
  return { lines: out, total: out.reduce((n, l) => n + l.lineTotal, 0) };
}
const words = (lines) => lines.map((l) => `${l.quantity} × ${l.name}`).join(', ');
const only = (params, keys) => {
  const extra = Object.keys(params).find((k) => !keys.includes(k));
  if (extra) throw new RequestError(400, `An order does not carry ${extra.slice(0, 40)}; the server sets prices.`);
};

/** shop.checkout { shopId, lines }: pays for the whole basket; the goods go into the Bag. */
export async function checkout(tx, id, params, actionId) {
  only(params, ['shopId', 'lines']);
  const shopId = text(params, 'shopId');
  if (!Object.hasOwn(SHOPS, shopId)) throw new Rejection('unknown_shop', 'That shop is not open.');
  const order = priced(params.lines, SHOPS[shopId]);
  const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -order.total, description: 'Purchase: ' + words(order.lines), metadata: { shopId } });
  for (const l of order.lines) await addToBag(tx, id, l.itemId, l.quantity);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'shop', shopId, ...order });
  return { shopId, ...order, receiptId };
}

/** item.use { itemId }: eats or uses one from the Bag. */
export async function useItem(tx, id, params) {
  const itemId = text(params, 'itemId');
  if (!Object.hasOwn(ITEMS, itemId)) throw new Rejection('unknown_item', 'That cannot be used.');
  const left = await takeFromBag(tx, id, itemId, 1);
  const { satiety } = ITEMS[itemId];
  const needs = satiety ? await saveNeeds(tx, id, apply((await lockNeeds(tx, id)).values, EFFECTS.eat(satiety))) : await lockNeeds(tx, id);
  return { itemId, left, needs: needs.values };
}

// ---- storage at home ----

async function storageOf(tx, id, params) {
  const homeId = text(params, 'homeId'), itemId = text(params, 'itemId'), quantity = params.quantity;
  if (!Object.hasOwn(ITEMS, itemId)) throw new Rejection('unknown_item', 'That cannot be stored.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STORAGE_MOVE) throw new RequestError(400, `Move 1 to ${MAX_STORAGE_MOVE} at a time.`);
  // the player's lock is held, so the home and what is in it cannot change under this action
  if (!(await tx.query('SELECT 1 FROM player_homes WHERE account_id = $1 AND home_id = $2', [id, homeId])).rows.length) {
    throw new Rejection('not_your_home', 'You can only store things in a home you rent or own.');
  }
  const { rows } = await tx.query('SELECT item_id, quantity FROM player_home_items WHERE account_id = $1 AND home_id = $2 FOR UPDATE', [id, homeId]);
  return { homeId, itemId, quantity, stored: rows.find((r) => r.item_id === itemId)?.quantity ?? 0, used: rows.reduce((n, r) => n + r.quantity, 0) };
}

export async function store(tx, id, params) {
  const s = await storageOf(tx, id, params);
  const room = HOME_CAPACITY[s.homeId] - s.used;
  if (s.quantity > room) throw new Rejection('storage_full', `There is room for ${Math.max(0, room)} more.`, { room });
  const carried = await takeFromBag(tx, id, s.itemId, s.quantity);
  await tx.query(`INSERT INTO player_home_items(account_id, home_id, item_id, quantity) VALUES ($1, $2, $3, $4)
    ON CONFLICT (account_id, home_id, item_id) DO UPDATE SET quantity = player_home_items.quantity + $4`, [id, s.homeId, s.itemId, s.quantity]);
  return { homeId: s.homeId, itemId: s.itemId, stored: s.stored + s.quantity, carried };
}

export async function take(tx, id, params) {
  const s = await storageOf(tx, id, params);
  if (s.quantity > s.stored) throw new Rejection('not_enough_items', `Only ${s.stored} in storage.`, { have: s.stored });
  if (s.quantity === s.stored) await tx.query('DELETE FROM player_home_items WHERE account_id = $1 AND home_id = $2 AND item_id = $3', [id, s.homeId, s.itemId]);
  else await tx.query('UPDATE player_home_items SET quantity = quantity - $4 WHERE account_id = $1 AND home_id = $2 AND item_id = $3', [id, s.homeId, s.itemId, s.quantity]);
  await addToBag(tx, id, s.itemId, s.quantity);
  return { homeId: s.homeId, itemId: s.itemId, stored: s.stored - s.quantity };
}

// ---- Iya Bisi's Kitchen ----

const served = async (tx, id) =>
  (await tx.query(`SELECT * FROM restaurant_orders WHERE account_id = $1 AND status = 'served' FOR UPDATE`, [id])).rows[0];

/** restaurant.order { fulfilment: 'takeaway' | 'dine_in', lines }. */
export async function orderFood(tx, id, params, actionId) {
  only(params, ['fulfilment', 'lines']);
  const { fulfilment } = params;
  if (!['takeaway', 'dine_in'].includes(fulfilment)) throw new RequestError(400, 'Choose takeaway or dine_in.');
  const order = priced(params.lines, RESTAURANT_MENU);
  if (order.lines.reduce((n, l) => n + l.quantity, 0) > MAX_ORDER_PORTIONS) throw new RequestError(400, `One order has at most ${MAX_ORDER_PORTIONS} portions.`);
  if (fulfilment === 'dine_in' && await served(tx, id)) throw new Rejection('meal_in_progress', 'Finish or pack the meal on your table first, or order takeaway.');
  const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -order.total,
    description: (fulfilment === 'takeaway' ? 'Takeaway: ' : 'Dine-in: ') + words(order.lines), metadata: { shopId: 'iya_bisi', fulfilment } });
  let table = null, orderId = null;
  if (fulfilment === 'takeaway') {
    for (const l of order.lines) await addToBag(tx, id, l.itemId, l.quantity);
  } else {
    const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM restaurant_orders WHERE account_id = $1', [id]);
    table = RESTAURANT_TABLES[n % RESTAURANT_TABLES.length];
    orderId = 'dine_' + randomUUID();
    await tx.query(`INSERT INTO restaurant_orders(order_id, account_id, transaction_id, table_id, remaining, status) VALUES ($1, $2, $3, $4, $5::jsonb, 'served')`,
      [orderId, id, paid.transactionId, table, JSON.stringify(Object.fromEntries(order.lines.map((l) => [l.itemId, l.quantity])))]);
  }
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'restaurant', fulfilment, ...(table ? { tableId: table } : {}), ...order });
  return { fulfilment, ...order, ...(table ? { tableId: table, orderId } : {}), receiptId };
}

/** restaurant.eat { itemId }: one portion at the table. */
export async function eatAtTable(tx, id, params) {
  const itemId = text(params, 'itemId');
  const order = await served(tx, id);
  if (!order) throw new Rejection('no_meal', 'You have no food waiting at a table.');
  const left = Object.hasOwn(order.remaining, itemId) ? order.remaining[itemId] : 0;
  if (left < 1) throw new Rejection('not_enough_items', 'That is already finished.');
  const remaining = { ...order.remaining, [itemId]: left - 1 };
  const finished = Object.values(remaining).every((n) => n === 0);
  await tx.query('UPDATE restaurant_orders SET remaining = $2::jsonb, status = $3 WHERE order_id = $1', [order.order_id, JSON.stringify(remaining), finished ? 'finished' : 'served']);
  const needs = await saveNeeds(tx, id, apply((await lockNeeds(tx, id)).values, EFFECTS.eat(ITEMS[itemId].satiety)));
  return { orderId: order.order_id, itemId, left: left - 1, finished, needs: needs.values };
}

/** restaurant.pack: what is left on the table goes into the Bag. */
export async function packMeal(tx, id) {
  const order = await served(tx, id);
  if (!order) throw new Rejection('no_meal', 'You have no food waiting at a table.');
  let packed = 0;
  for (const [itemId, n] of Object.entries(order.remaining)) if (n > 0) { await addToBag(tx, id, itemId, n); packed += n; }
  await tx.query(`UPDATE restaurant_orders SET remaining = '{}'::jsonb, status = 'packed' WHERE order_id = $1`, [order.order_id]);
  return { orderId: order.order_id, packed };
}

// ---- clothes ----

/** outfit.buy { outfitId }: each garment once. */
export async function buyOutfit(tx, id, params) {
  only(params, ['outfitId']);
  const outfitId = text(params, 'outfitId');
  if (!Object.hasOwn(GARMENTS, outfitId)) throw new Rejection('not_for_sale', 'That garment is not for sale.');
  const g = GARMENTS[outfitId];
  if ((await tx.query(`SELECT 1 FROM player_items WHERE account_id = $1 AND location = 'wardrobe' AND item_id = $2`, [id, outfitId])).rows.length) {
    throw new Rejection('already_owned', `You already own the ${g.name}.`);
  }
  const paid = await postWallet(tx, id, { id: 'tx_outfit_' + outfitId, amount: -g.price, description: 'Clothing: ' + g.name, metadata: { outfitId } });
  await tx.query(`INSERT INTO player_items(account_id, location, item_id, quantity) VALUES ($1, 'wardrobe', $2, 1)`, [id, outfitId]);
  const standing = await addStanding(tx, id, { clout: OUTFIT_CLOUT });
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'outfit', outfitId, name: g.name, price: g.price });
  return { outfitId, price: g.price, receiptId, standing };
}

/** What the player holds: the Bag, clothes, each home's storage and a meal on the table. */
export async function belongings(tx, id) {
  const { rows } = await tx.query('SELECT location, item_id, quantity FROM player_items WHERE account_id = $1 ORDER BY item_id', [id]);
  const { rows: stored } = await tx.query('SELECT home_id, item_id, quantity FROM player_home_items WHERE account_id = $1 ORDER BY home_id, item_id', [id]);
  const { rows: [meal] } = await tx.query(`SELECT order_id, table_id, remaining FROM restaurant_orders WHERE account_id = $1 AND status = 'served'`, [id]);
  const homes = {};
  for (const r of stored) (homes[r.home_id] ??= {})[r.item_id] = r.quantity;
  return {
    bag: Object.fromEntries(rows.filter((r) => r.location === 'bag').map((r) => [r.item_id, r.quantity])),
    wardrobe: rows.filter((r) => r.location === 'wardrobe').map((r) => r.item_id),
    homes,
    meal: meal ? { orderId: meal.order_id, tableId: meal.table_id, remaining: meal.remaining } : null,
  };
}
