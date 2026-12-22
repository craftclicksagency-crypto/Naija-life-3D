/**
 * The player's tailor business (roadmap M5, interface I-14; docs/SOCIAL_BUSINESS_SERVER_M5.md). A workbench the player
 * opens, fabric bought from a supplier, a repeat customer who orders native wear from the game's wardrobe, and up to two
 * assistants. Taking an order reserves its fabric and a place at the workbench; the garment is ready after its sewing
 * time on the player's game clock (M4); delivering it settles once: one ledger entry (the customer's payment less the
 * assistants' wage) and one receipt with the breakdown. Cancelling releases the reservation.
 *
 * All money values are GAME VALUES, PROVISIONAL, for the owner to adjust here. They are not real-world prices.
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { clockOf } from './ownership.mjs';
import { recordPaid, requireAllowance } from './rules.mjs';

export const TAILOR = Object.freeze({
  openingFee: 20_000,        // the workbench, sewing machine and the first month's stall
  fabricPerYard: 1_200,      // from the cloth supplier
  maxYardsPerPurchase: 100,
  assistantWagePerOrder: 800,
  maxAssistants: 2,
  benchPlaces: 1,            // orders sewn at once without assistants; each assistant adds one
});

/** What the repeat customer orders, in turn. Garments are the wardrobe's own native wear (wardrobe/catalogue.ts). */
export const GARMENTS = Object.freeze([
  { id: 'm_starter_kaftan', name: 'Senator', yards: 4, price: 9_000, hours: 6 },
  { id: 'f_starter_casual', name: 'Ankara', yards: 3, price: 7_000, hours: 5 },
  { id: 'f_starter_long', name: 'Emerald', yards: 5, price: 11_000, hours: 8 },
  { id: 'f_starter_ankara', name: 'Regal lace', yards: 5, price: 12_000, hours: 8 },
  { id: 'm_starter_ankara', name: 'Politician', yards: 6, price: 14_000, hours: 10 },
].map(Object.freeze));

/** The repeat customer: a fictional regular, not a real person. */
export const CUSTOMER = Object.freeze({ id: 'cust_mrs_bello', name: 'Mrs Bello' });

const text = (params, key) => (typeof params[key] === 'string' ? params[key] : '');

async function bench(tx, id) {
  const { rows: [b] } = await tx.query(`SELECT * FROM player_businesses WHERE account_id = $1 AND business_id = 'tailor' FOR UPDATE`, [id]);
  if (!b) throw new Rejection('no_business', 'Open your tailor\'s workbench first.');
  return b;
}
const openOrders = async (tx, id) =>
  (await tx.query(`SELECT * FROM business_orders WHERE account_id = $1 AND business_id = 'tailor' AND status = 'reserved' ORDER BY created_at`, [id])).rows;
const places = (b) => TAILOR.benchPlaces + b.assistants;
/** The customer's next garment: they order the list in turn, one order after another. */
const nextGarment = (b, taken) => GARMENTS[(b.orders_delivered + taken) % GARMENTS.length];

async function receipt(tx, accountId, transactionId, body) {
  const receiptId = 'rcpt_' + randomUUID();
  await tx.query('INSERT INTO purchase_receipts(receipt_id, account_id, transaction_id, receipt) VALUES ($1, $2, $3, $4::jsonb)',
    [receiptId, accountId, transactionId, JSON.stringify({ receiptId, ...body })]);
  return receiptId;
}

export async function open(tx, id) {
  if ((await tx.query(`SELECT 1 FROM player_businesses WHERE account_id = $1 AND business_id = 'tailor'`, [id])).rows.length) {
    throw new Rejection('already_open', 'Your tailor\'s workbench is already open.');
  }
  const paid = await postWallet(tx, id, { id: 'tx_business_open_tailor', amount: -TAILOR.openingFee, description: 'Tailor\'s workbench opened' });
  const ownershipId = 'busi_' + randomUUID();
  await tx.query(`INSERT INTO player_ownership(ownership_id, account_id, item_id, ownership_kind, item_name, purchased_at)
    VALUES ($1, $2, 'business:tailor', 'business', 'Tailor''s workbench', clock_timestamp())`, [ownershipId, id]);
  await tx.query(`INSERT INTO player_businesses(account_id, business_id, ownership_id) VALUES ($1, 'tailor', $2)`, [id, ownershipId]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'business', businessId: 'tailor', price: TAILOR.openingFee });
  return { businessId: 'tailor', price: TAILOR.openingFee, receiptId };
}

export async function buyFabric(tx, id, params, actionId) {
  const yards = params.yards;
  if (!Number.isInteger(yards) || yards < 1 || yards > TAILOR.maxYardsPerPurchase) throw new RequestError(400, `Buy 1 to ${TAILOR.maxYardsPerPurchase} yards.`);
  await bench(tx, id);
  const cost = yards * TAILOR.fabricPerYard;
  const paid = await postWallet(tx, id, { id: 'tx_' + actionId, amount: -cost, description: `Fabric, ${yards} yards`, metadata: { yards } });
  await tx.query(`UPDATE player_businesses SET fabric_yards = fabric_yards + $2 WHERE account_id = $1 AND business_id = 'tailor'`, [id, yards]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'fabric', yards, perYard: TAILOR.fabricPerYard, cost });
  return { yards, cost, receiptId };
}

export async function hire(tx, id) {
  const b = await bench(tx, id);
  if (b.assistants >= TAILOR.maxAssistants) throw new Rejection('no_room', 'Your workbench has room for two assistants.');
  await tx.query(`UPDATE player_businesses SET assistants = assistants + 1 WHERE account_id = $1 AND business_id = 'tailor'`, [id]);
  return { assistants: b.assistants + 1, places: places(b) + 1, wagePerOrder: TAILOR.assistantWagePerOrder * (b.assistants + 1) };
}

export async function dismiss(tx, id) {
  const b = await bench(tx, id);
  if (b.assistants === 0) throw new Rejection('no_assistant', 'You have no assistant.');
  if ((await openOrders(tx, id)).length > places(b) - 1) throw new Rejection('orders_in_hand', 'Finish an order first: the workbench is full.');
  await tx.query(`UPDATE player_businesses SET assistants = assistants - 1 WHERE account_id = $1 AND business_id = 'tailor'`, [id]);
  return { assistants: b.assistants - 1 };
}

/** Take the customer's next order: reserves its fabric and a place at the workbench. */
export async function takeOrder(tx, id) {
  const b = await bench(tx, id);
  const clock = await clockOf(tx, id);
  if (!clock) throw new Rejection('clock_unknown', 'The game time has not reached the server yet.');
  const orders = await openOrders(tx, id);
  if (orders.length >= places(b)) throw new Rejection('no_capacity', 'Your workbench is full. Deliver an order or hire an assistant.');
  const g = nextGarment(b, orders.length);
  if (b.fabric_yards - b.reserved_yards < g.yards) {
    throw new Rejection('no_stock', `The ${g.name} needs ${g.yards} yards of fabric.`, { needed: g.yards, free: b.fabric_yards - b.reserved_yards });
  }
  const orderId = 'ord_' + randomUUID();
  await tx.query(`UPDATE player_businesses SET reserved_yards = reserved_yards + $2 WHERE account_id = $1 AND business_id = 'tailor'`, [id, g.yards]);
  await tx.query(`INSERT INTO business_orders(order_id, account_id, business_id, customer_id, garment_id, yards, price, status, placed_minute, ready_minute)
    VALUES ($1, $2, 'tailor', $3, $4, $5, $6, 'reserved', $7, $8)`, [orderId, id, CUSTOMER.id, g.id, g.yards, g.price, clock.minute, clock.minute + g.hours * 60]);
  return { orderId, customer: CUSTOMER.name, garmentId: g.id, garment: g.name, yards: g.yards, price: g.price, readyMinute: clock.minute + g.hours * 60 };
}

async function order(tx, id, params) {
  const { rows: [o] } = await tx.query(`SELECT * FROM business_orders WHERE order_id = $1 AND account_id = $2 FOR UPDATE`, [text(params, 'orderId'), id]);
  if (!o) throw new Rejection('no_such_order', 'That order is not yours.');
  return o;
}

/** Hand the finished garment over: the order settles once, with one ledger entry and one receipt. */
export async function deliverOrder(tx, id, params) {
  const o = await order(tx, id, params);
  if (o.status === 'delivered') throw new Rejection('already_settled', 'That order is delivered and paid.');
  if (o.status !== 'reserved') throw new Rejection('order_closed', 'That order was cancelled.');
  const clock = await clockOf(tx, id);
  if (!clock || clock.minute < Number(o.ready_minute)) {
    throw new Rejection('not_ready', 'The garment is still being sewn.', { readyMinute: Number(o.ready_minute) });
  }
  // sleeping is free and moves the game clock on, so the limit counts on the database's clock (rules.mjs)
  await requireAllowance(tx, id, { activity: 'tailor', limit: 'tailor.per_day', message: 'Your customer has taken all the orders they need today. It will keep.' });
  const b = await bench(tx, id);
  const wage = b.assistants * TAILOR.assistantWagePerOrder;
  const fabricValue = o.yards * TAILOR.fabricPerYard;
  const breakdown = { price: Number(o.price), fabricYards: o.yards, fabricValue, assistants: b.assistants, assistantWage: wage,
    net: Number(o.price) - wage, profit: Number(o.price) - wage - fabricValue };
  const g = GARMENTS.find((x) => x.id === o.garment_id);
  const paid = await postWallet(tx, id, { id: 'tx_order_' + o.order_id, amount: breakdown.net,
    description: `Tailoring: ${g?.name ?? o.garment_id} for ${CUSTOMER.name}`, metadata: { orderId: o.order_id, breakdown } });
  await recordPaid(tx, id, 'tailor', o.order_id, breakdown.net);
  await tx.query(`UPDATE business_orders SET status = 'delivered', breakdown = $2::jsonb, transaction_id = $3, settled_at = clock_timestamp() WHERE order_id = $1`,
    [o.order_id, JSON.stringify(breakdown), paid.transactionId]);
  await tx.query(`UPDATE player_businesses SET fabric_yards = fabric_yards - $2, reserved_yards = reserved_yards - $2,
    orders_delivered = orders_delivered + 1, reputation = reputation + 1 WHERE account_id = $1 AND business_id = 'tailor'`, [id, o.yards]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'order', orderId: o.order_id, customer: CUSTOMER.name, garment: g?.name, ...breakdown });
  return { orderId: o.order_id, ...breakdown, receiptId };
}

export async function cancelOrder(tx, id, params) {
  const o = await order(tx, id, params);
  if (o.status !== 'reserved') throw new Rejection('order_closed', 'That order is no longer open.');
  await tx.query(`UPDATE business_orders SET status = 'cancelled', settled_at = clock_timestamp() WHERE order_id = $1`, [o.order_id]);
  await tx.query(`UPDATE player_businesses SET reserved_yards = reserved_yards - $2 WHERE account_id = $1 AND business_id = 'tailor'`, [id, o.yards]);
  return { orderId: o.order_id, status: 'cancelled', fabricReleased: o.yards };
}

export async function businessState(tx, id) {
  const { rows: [b] } = await tx.query(`SELECT * FROM player_businesses WHERE account_id = $1 AND business_id = 'tailor'`, [id]);
  if (!b) return { tailor: null, openingFee: TAILOR.openingFee };
  const clock = await clockOf(tx, id);
  const orders = await openOrders(tx, id);
  const { rows: done } = await tx.query(`SELECT order_id, garment_id, breakdown, settled_at FROM business_orders
    WHERE account_id = $1 AND status = 'delivered' ORDER BY settled_at DESC LIMIT 10`, [id]);
  const next = nextGarment(b, orders.length);
  return {
    tailor: {
      fabricYards: b.fabric_yards, reservedYards: b.reserved_yards, freeYards: b.fabric_yards - b.reserved_yards,
      assistants: b.assistants, places: places(b), reputation: b.reputation, ordersDelivered: b.orders_delivered,
      wagePerOrder: b.assistants * TAILOR.assistantWagePerOrder,
      open: orders.map((o) => ({ orderId: o.order_id, garmentId: o.garment_id, yards: o.yards, price: Number(o.price),
        readyMinute: Number(o.ready_minute), ready: !!clock && clock.minute >= Number(o.ready_minute) })),
      delivered: done.map((o) => ({ orderId: o.order_id, garmentId: o.garment_id, ...o.breakdown })),
      offer: orders.length < places(b) ? { customer: CUSTOMER.name, garmentId: next.id, garment: next.name, yards: next.yards, price: next.price, hours: next.hours } : null,
    },
    prices: { fabricPerYard: TAILOR.fabricPerYard, assistantWagePerOrder: TAILOR.assistantWagePerOrder },
  };
}

export const ordersDelivered = async (tx, id) =>
  Number((await tx.query(`SELECT coalesce(sum(orders_delivered), 0)::int AS n FROM player_businesses WHERE account_id = $1`, [id])).rows[0].n);
