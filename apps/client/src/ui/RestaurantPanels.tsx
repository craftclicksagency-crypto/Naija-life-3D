import React, { useRef, useState } from 'react';
import type { OrderReceipt } from '@naija-life/shared';
import {
  Fulfilment,
  MAX_QUANTITY,
  RESTAURANT_NAME,
  activeDineIn,
  economy,
  findItem,
  tableName,
  useEconomy,
} from '../gameplay/demoEconomy';
import { RESTAURANT_MENU } from '../world/buildings/restaurant';
import { Sheet } from './ShopPanels';
import { authoritativeGameClient, useAuthoritativeSession } from '../gameplay/authoritativeGameClient';

const newOrderKey = () => `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
const parseQty = (v: string) => (v === '' ? 0 : Number(v));
const validQty = (v: string) => {
  const n = parseQty(v);
  return Number.isInteger(n) && n >= 0 && n <= MAX_QUANTITY;
};

/** Seated dining needs sit/eat clips the current character does not have. */
export const SEATED_DINING_NOTE = 'Seated dining is pending: the current character has no sitting or eating animation, so you eat standing at the table.';

/**
 * Order at the counter: takeaway or dine-in, quantities, review, confirm & pay.
 * Closing before paying cancels the order at no cost. Payment is idempotent per
 * order (orderKey), and the Pay button is guarded against double taps.
 */
export const RestaurantOrderPanel: React.FC<{ playerX: number; playerZ: number; onClose: () => void }> = ({ onClose }) => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const dineIn = activeDineIn(econ);
  const [fulfilment, setFulfilment] = useState<Fulfilment>('takeaway');
  const [qty, setQty] = useState<Record<string, string>>({});
  const [step, setStep] = useState<'menu' | 'review' | 'done'>('menu');
  const [orderKey, setOrderKey] = useState(newOrderKey);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const lines = RESTAURANT_MENU.map((item) => ({ item, raw: qty[item.id] ?? '' }))
    .filter(({ raw }) => validQty(raw) && parseQty(raw) > 0)
    .map(({ item, raw }) => ({ item, quantity: parseQty(raw), lineTotal: item.price * parseQty(raw) }));
  const invalid = RESTAURANT_MENU.some((i) => !validQty(qty[i.id] ?? ''));
  const total = lines.reduce((s, l) => s + l.lineTotal, 0);
  const portions = lines.reduce((s, l) => s + l.quantity, 0);
  const dineInBlocked = fulfilment === 'dine_in' && !!dineIn;

  const setItem = (id: string, v: string) => {
    setError(null);
    setQty((q) => ({ ...q, [id]: v }));
  };
  // Functional update: rapid taps each count (no stale quantity between renders).
  const step1 = (id: string, d: number) => {
    setError(null);
    setQty((q) => {
      const cur = q[id] ?? '';
      const n = validQty(cur) ? parseQty(cur) : 0;
      return { ...q, [id]: String(Math.min(MAX_QUANTITY, Math.max(0, n + d))) };
    });
  };

  const pay = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    const r = token
      ? await authoritativeGameClient.restaurantOrder(fulfilment, lines.map((l) => ({ itemId: l.item.id, quantity: l.quantity })), orderKey)
      : { ok: false as const, message: 'Sign in to pay at the restaurant.' };
    setSubmitting(false);
    setTimeout(() => (inFlight.current = false), 400);
    if (r.ok) {
      setReceipt(r.receipt);
      economy.applyServerRestaurant(r.receipt, r.dineIn, r.inventory);
      setStep('done');
      setError(null);
    } else {
      setError(r.message);
    }
  };

  const startNew = () => {
    setQty({});
    setReceipt(null);
    setError(null);
    setOrderKey(newOrderKey());
    setStep('menu');
  };

  return (
    <Sheet wide title={`${RESTAURANT_NAME} · Menu`} subtitle="Order at the counter" onClose={onClose}>
      {step === 'menu' && (
        <div className="rest-layout">
          <div className="rest-top">
          <div className="seg-toggle" role="radiogroup" aria-label="Order type">
            {(['takeaway', 'dine_in'] as Fulfilment[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={fulfilment === f} className={fulfilment === f ? 'active' : ''} onClick={() => setFulfilment(f)}>
                {f === 'takeaway' ? '🥡 Takeaway' : '🍽️ Dine-in'}
              </button>
            ))}
          </div>
          <p className="sheet-note">
            {fulfilment === 'takeaway' ? 'Takeaway goes into your Bag. Eat it from the Bag app.' : 'Dine-in is served at a table assigned when you pay.'}
          </p>
          {dineInBlocked && <div className="shop-error">Your meal is still waiting at {tableName(dineIn!.tableId)}. Finish it first, or order takeaway.</div>}
          </div>

          <div className="menu-list">
            {RESTAURANT_MENU.map((item) => {
              const raw = qty[item.id] ?? '';
              const bad = !validQty(raw);
              return (
                <div key={item.id} className={`menu-row${bad ? ' bad' : ''}`}>
                  <span className="menu-emoji" aria-hidden>
                    {item.emoji}
                  </span>
                  <div className="menu-text">
                    <strong>{item.name}</strong>
                    <span>{item.description}</span>
                    <span className="menu-price">₦{item.price.toLocaleString()}</span>
                    {bad && <span className="menu-bad">Enter a whole number from 0 to {MAX_QUANTITY}.</span>}
                  </div>
                  <div className="menu-stepper">
                    <button type="button" className="btn-secondary qty-btn" aria-label={`Fewer ${item.name}`} onClick={() => step1(item.id, -1)}>
                      −
                    </button>
                    <input
                      className="form-input"
                      inputMode="numeric"
                      aria-label={`${item.name} quantity`}
                      value={raw}
                      placeholder="0"
                      onChange={(e) => setItem(item.id, e.target.value.replace(/[^0-9.-]/g, '').slice(0, 3))}
                    />
                    <button type="button" className="btn-secondary qty-btn" aria-label={`More ${item.name}`} onClick={() => step1(item.id, 1)}>
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rest-bottom">
          <div className="menu-footer">
            <span>
              {portions} item{portions === 1 ? '' : 's'} · <strong>₦{total.toLocaleString()}</strong>
            </span>
            <button type="button" className="btn-primary" style={{ minHeight: 44 }} disabled={lines.length === 0 || invalid || dineInBlocked} onClick={() => setStep('review')}>
              Review order
            </button>
          </div>
          <p className="sheet-note">Closing the menu before paying cancels the order. Nothing is charged. Once paid, orders can&apos;t be cancelled or refunded.</p>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div className="rest-review">
          <div className="review-box">
            <div style={{ fontWeight: 700 }}>{fulfilment === 'takeaway' ? '🥡 Takeaway' : '🍽️ Dine-in'}</div>
            {lines.map((l) => (
              <div key={l.item.id} className="review-line">
                <span>
                  {l.quantity} × {l.item.name}
                </span>
                <span>₦{l.lineTotal.toLocaleString()}</span>
              </div>
            ))}
            <div className="review-line total">
              <span>Total</span>
              <span>₦{total.toLocaleString()}</span>
            </div>
            <div className="review-line">
              <span>Wallet</span>
              <span>₦{econ.balance.toLocaleString()}</span>
            </div>
          </div>
          <div className="rest-review-side">
          <div className="refund-note" role="note">
            <strong>No refunds:</strong> the kitchen starts cooking as soon as you pay, so paid orders can&apos;t be cancelled or refunded.
            {fulfilment === 'dine_in' ? ' Uneaten dine-in food is packed into your Bag if you leave.' : ''}
          </div>
          {error && (
            <div className="shop-error" role="alert">
              {error}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => setStep('menu')} disabled={submitting}>
              ← Change order
            </button>
            <button type="button" className="btn-primary" style={{ flex: 2, minHeight: 44 }} onClick={pay} disabled={submitting}>
              {submitting ? 'Paying…' : `Confirm & pay ₦${total.toLocaleString()}`}
            </button>
          </div>
          </div>
        </div>
      )}

      {step === 'done' && receipt && (
        <>
          <div className="shop-receipt" role="status">
            <div style={{ fontWeight: 700 }}>✓ Paid ₦{receipt.total.toLocaleString()} · receipt {receipt.receiptId}</div>
            <div>{receipt.lines.map((l) => `${l.quantity} × ${l.itemName}`).join(', ')}</div>
            <div style={{ marginTop: 4 }}>
              {receipt.fulfilment === 'takeaway'
                ? 'Packed for takeaway and added to your Bag.'
                : `Served at ${tableName(receipt.tableId!)}. Walk to the table and press E (or tap the button) to eat.`}
            </div>
            <div>Wallet: ₦{receipt.balanceAfter.toLocaleString()}</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={startNew}>
              New order
            </button>
            <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} onClick={onClose}>
              Done
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
};

/** Eat a dine-in order at its table, one portion per tap. */
export const RestaurantTablePanel: React.FC<{ playerX: number; playerZ: number; onClose: () => void }> = ({ onClose }) => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const order = activeDineIn(econ);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = useRef(false);

  const eat = async (itemId: string) => {
    if (busy.current) return; // double taps eat one portion only
    busy.current = true;
    const r = token && order
      ? await authoritativeGameClient.eatRestaurant(order.orderId, itemId)
      : { ok: false as const, message: 'Sign in to eat from server-owned meals.' };
    setTimeout(() => (busy.current = false), 350);
    if (!r.ok) setMsg({ ok: false, text: r.message });
    else { economy.applyServerDineIn(r.itemId, r.left, r.finished); setMsg(r.finished ? { ok: true, text: `Meal finished. Thanks for eating at ${RESTAURANT_NAME}!` } : { ok: true, text: `You had a portion. ${r.left} left of that.` }); }
  };

  const rows = order ? Object.entries(order.remaining).filter(([, n]) => n > 0) : [];
  return (
    <Sheet title={order ? `${tableName(order.tableId)} · Your meal` : 'Your table'} subtitle="Each tap eats one portion" onClose={onClose}>
      <p className="sheet-note">{SEATED_DINING_NOTE}</p>
      {rows.length === 0 && <div className="sheet-note">Nothing left on the table.</div>}
      <div className="menu-list">
        {rows.map(([itemId, n]) => {
          const item = findItem(itemId)!;
          return (
            <div key={itemId} className="menu-row">
              <span className="menu-emoji" aria-hidden>
                {item.emoji}
              </span>
              <div className="menu-text">
                <strong>{item.name}</strong>
                <span>
                  {n} portion{n === 1 ? '' : 's'} on the table
                </span>
              </div>
              <button type="button" className="btn-primary" style={{ minHeight: 44, minWidth: 88 }} onClick={() => eat(itemId)}>
                {item.category === 'drink' ? 'Drink one' : 'Eat one'}
              </button>
            </div>
          );
        })}
      </div>
      {msg && (
        <div className={msg.ok ? 'shop-receipt' : 'shop-error'} role="status">
          {msg.text}
        </div>
      )}
      <p className="sheet-note">If you leave the restaurant before finishing, the rest is packed into your Bag.</p>
      <button type="button" className="btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
};
