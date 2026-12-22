import React, { useEffect, useRef, useState } from 'react';
import type { OrderReceipt } from '@naija-life/shared';
import {
  MAX_QUANTITY,
  SHOP_CATALOGUE,
  SHOP_NAME,
  basketCount,
  basketLines,
  basketTotal,
  economy,
  useEconomy,
} from '../gameplay/demoEconomy';
import { SHOP_STATIONS } from '../world/buildings/mamaChidi';
import { authoritativeGameClient, useAuthoritativeSession } from '../gameplay/authoritativeGameClient';

/** Shared sheet chrome (bottom sheet on phones, dialog on larger screens). */
export const Sheet: React.FC<{ title: string; subtitle: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, subtitle, onClose, children, wide }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => closeRef.current?.focus(), []);
  return (
    <div className="sheet-backdrop ui-interactive" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`glass-panel sheet-panel${wide ? ' wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 800, color: '#fff' }}>{title}</h2>
            <p style={{ fontSize: '0.68rem', color: '#f5a623' }}>{subtitle}</p>
          </div>
          <button ref={closeRef} type="button" className="btn-icon" onClick={onClose} aria-label="Close" style={{ minWidth: 44, minHeight: 44 }}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

/** Quantity input with -/+; steps are functional updates so rapid taps each count. */
const QuantityStepper: React.FC<{ value: string; onChange: React.Dispatch<React.SetStateAction<string>> }> = ({ value, onChange }) => {
  const step = (d: number) =>
    onChange((prev) => {
      const n = Number(prev);
      const valid = Number.isInteger(n) && n >= 1 && n <= MAX_QUANTITY;
      return String(Math.min(MAX_QUANTITY, Math.max(1, (valid ? n : 1) + d)));
    });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button type="button" className="btn-secondary qty-btn" onClick={() => step(-1)} aria-label="Fewer">
        −
      </button>
      <input
        className="form-input"
        inputMode="numeric"
        aria-label="Quantity"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
        style={{ width: 60, textAlign: 'center', minHeight: 44 }}
      />
      <button type="button" className="btn-secondary qty-btn" onClick={() => step(1)} aria-label="More">
        +
      </button>
    </div>
  );
};

/** Browse one shelf: inspect products and add them to the basket (no payment here). */
export const ShelfPanel: React.FC<{ shelfId: string; onClose: () => void }> = ({ shelfId, onClose }) => {
  const econ = useEconomy();
  const shelf = SHOP_STATIONS.shelves.find((s) => s.id === shelfId);
  const items = SHOP_CATALOGUE.filter((i) => (shelf?.items as readonly string[] | undefined)?.includes(i.id));
  const [selected, setSelected] = useState<string | null>(items[0]?.id ?? null);
  const [qty, setQty] = useState('1');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const item = items.find((i) => i.id === selected);
  const n = Number(qty);
  const qtyValid = Number.isInteger(n) && n >= 1 && n <= MAX_QUANTITY;

  const add = () => {
    if (!item) return;
    const r = economy.addToBasket(item.id, n);
    setMsg(r.ok ? { ok: true, text: `Added ${n} × ${item.name} to your basket. Pay at the counter.` } : { ok: false, text: r.message });
    if (r.ok) setQty('1');
  };

  return (
    <Sheet title={`🛍️ ${shelf?.name ?? 'Shelf'}`} subtitle={`${SHOP_NAME} · browsing is free`} onClose={onClose}>
      <div className="shop-grid">
        {items.map((i) => (
          <button
            key={i.id}
            type="button"
            className={`shop-item ${selected === i.id ? 'selected' : ''}`}
            aria-pressed={selected === i.id}
            onClick={() => {
              setSelected(i.id);
              setQty('1');
              setMsg(null);
            }}
          >
            <span style={{ fontSize: '1.3rem' }}>{i.emoji}</span>
            <span style={{ flex: 1, textAlign: 'left' }}>{i.name}</span>
            <span style={{ fontWeight: 800, color: '#00d67d' }}>₦{i.price.toLocaleString()}</span>
          </button>
        ))}
      </div>
      {item && (
        <div className="shop-buy">
          <div style={{ fontWeight: 700 }}>
            {item.emoji} {item.name} · ₦{item.price.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.74rem', color: '#cbd5e1' }}>{item.description}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <QuantityStepper
              value={qty}
              onChange={(v) => {
                setQty(v);
                setMsg(null);
              }}
            />
            <span style={{ marginLeft: 'auto', fontWeight: 800 }}>{qtyValid ? `₦${(item.price * n).toLocaleString()}` : '—'}</span>
          </div>
          {!qtyValid && <div style={{ fontSize: '0.7rem', color: '#f87171' }}>Choose a quantity from 1 to {MAX_QUANTITY}.</div>}
          <button type="button" className="btn-primary" onClick={add} disabled={!qtyValid} style={{ width: '100%', minHeight: 48 }}>
            Add to basket
          </button>
        </div>
      )}
      {msg && (
        <div role="status" className={msg.ok ? 'shop-receipt' : 'shop-error'}>
          {msg.text}
        </div>
      )}
      <div style={{ fontSize: '0.74rem', color: '#cbd5e1' }}>
        Basket: {basketCount(econ)} item(s) · ₦{basketTotal(econ).toLocaleString()} (unpaid)
      </div>
    </Sheet>
  );
};

/** Counter: review the basket, confirm payment once, or empty it without paying. */
export const CheckoutPanel: React.FC<{ playerX: number; playerZ: number; onClose: () => void }> = ({ onClose }) => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const lines = basketLines(econ);
  const total = basketTotal(econ);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pay = async () => {
    if (submitting) return;
    setSubmitting(true);
    if (!token) {
      setError('Sign in to pay from your server wallet.');
    } else {
      const r = await authoritativeGameClient.checkout(lines.map((line) => ({ itemId: line.item.id, quantity: line.quantity })));
      if (r.ok) {
        setReceipt(r.receipt);
        economy.clearBasket();
        setError(null);
      } else setError(r.message);
    }
    setConfirming(false);
    setSubmitting(false);
  };

  return (
    <Sheet title="🧾 Counter" subtitle={`${SHOP_NAME} · pay at the counter`} onClose={onClose}>
      {receipt ? (
        <div className="shop-receipt" role="status">
          <div style={{ fontWeight: 800, color: '#00d67d' }}>✓ Paid ₦{receipt.total.toLocaleString()}</div>
          {receipt.lines.map((l) => (
            <div key={l.itemId}>
              {l.quantity} × {l.itemName} @ ₦{l.unitPrice.toLocaleString()} = ₦{l.lineTotal.toLocaleString()}
            </div>
          ))}
          <div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>
            Receipt {receipt.receiptId} · balance ₦{receipt.balanceAfter.toLocaleString()} · items added to your Bag
          </div>
        </div>
      ) : lines.length === 0 ? (
        <div style={{ fontSize: '0.8rem', color: '#cbd5e1' }}>Your basket is empty. Browse the shelves, add items, then come back to pay.</div>
      ) : (
        <>
          <div className="shop-grid">
            {lines.map((l) => (
              <div key={l.item.id} className="shop-item" style={{ cursor: 'default' }}>
                <span style={{ fontSize: '1.2rem' }}>{l.item.emoji}</span>
                <span style={{ flex: 1 }}>
                  {l.item.name}
                  <br />
                  <small style={{ color: '#94a3b8' }}>₦{l.item.price.toLocaleString()} each</small>
                </span>
                <button type="button" className="btn-secondary qty-btn" aria-label={`Fewer ${l.item.name}`} onClick={() => economy.setBasketQuantity(l.item.id, l.quantity - 1)}>
                  −
                </button>
                <span style={{ minWidth: 20, textAlign: 'center', fontWeight: 800 }}>{l.quantity}</span>
                <button
                  type="button"
                  className="btn-secondary qty-btn"
                  aria-label={`More ${l.item.name}`}
                  disabled={l.quantity >= MAX_QUANTITY}
                  onClick={() => economy.setBasketQuantity(l.item.id, l.quantity + 1)}
                >
                  +
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', color: '#fff' }}>
            <span>Total</span>
            <b>₦{total.toLocaleString()}</b>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: total > econ.balance ? '#f87171' : '#94a3b8' }}>
            <span>Wallet</span>
            <span>₦{econ.balance.toLocaleString()}</span>
          </div>
          {error && (
            <div role="alert" className="shop-error">
              {error}
            </div>
          )}
          {confirming ? (
            <div className="shop-buy" role="alertdialog">
              <div>
                Pay <b>₦{total.toLocaleString()}</b> to {SHOP_NAME}?
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-secondary" style={{ flex: 1, minHeight: 48 }} onClick={() => setConfirming(false)}>
                  Back
                </button>
                <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 48 }} disabled={submitting} onClick={pay}>
                  {submitting ? 'Paying…' : 'Confirm & pay'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1, minHeight: 48 }}
                onClick={() => {
                  economy.clearBasket();
                  setError(null);
                }}
              >
                Empty basket
              </button>
              <button type="button" className="btn-primary" style={{ flex: 1.4, minHeight: 48 }} onClick={() => { setError(null); setConfirming(true); }}>
                Pay ₦{total.toLocaleString()}
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
};
