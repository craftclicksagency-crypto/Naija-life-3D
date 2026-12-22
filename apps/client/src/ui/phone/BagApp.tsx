import React, { useRef, useState } from 'react';
import { economy, findItem, inventoryList, needsNow, useEconomy } from '../../gameplay/demoEconomy';

/** Basic inventory: food/drink (eat or drink one at a time) and the delivery parcel while carried. */
export const BagApp: React.FC = () => {
  const econ = useEconomy();
  const items = inventoryList(econ);
  const needs = needsNow(econ);
  const lastReceipt = econ.receipts[0];
  const lastOutfit = econ.outfitReceipts[0];
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Per-item guard: a double tap eats once; other items stay usable.
  const busy = useRef(new Set<string>());

  const consume = (itemId: string) => {
    if (busy.current.has(itemId)) return; // a double tap consumes one item only
    busy.current.add(itemId);
    const r = economy.consumeItem(itemId);
    setTimeout(() => busy.current.delete(itemId), 350);
    const category = findItem(itemId)?.category;
    const verb = category === 'drink' ? 'drank' : category === 'medicine' ? 'used' : 'ate';
    setMsg(r.ok ? { ok: true, text: `You ${verb} the ${r.value.itemName}. ${r.value.left} left.` } : { ok: false, text: r.message });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: 8 }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Bag</h3>
        <p style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Saved with your game</p>
        {/* hunger and energy (UIX-08), where food is eaten; out of 100 */}
        <p style={{ fontSize: '0.72rem', marginTop: 4 }} data-testid="bag-needs">🍲 Hunger {needs.hunger}/100 · 😴 Energy {needs.energy}/100</p>
      </div>
      {msg && (
        <div style={{ fontSize: '0.72rem', color: msg.ok ? '#00d67d' : '#fca5a5', marginBottom: 6 }} role="status">
          {msg.text}
        </div>
      )}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.length === 0 && (
          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.74rem', padding: '12px 4px' }}>
            Your bag is empty. Shop at Mama Chidi&apos;s, order takeaway at Iya Bisi&apos;s Kitchen, or collect a delivery parcel.
          </div>
        )}
        {items.map((it) => {
          const food = findItem(it.itemId);
          return (
            <div
              key={it.itemId}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.05)', minHeight: 44 }}
            >
              <span style={{ fontSize: '1.3rem' }}>{it.emoji}</span>
              <span style={{ flex: 1, minWidth: 0 }}>{it.name}</span>
              <span style={{ fontWeight: 800, color: '#00d67d' }}>× {it.quantity}</span>
              {food && (
                <button type="button" className="btn-secondary" style={{ minHeight: 44, minWidth: 64, fontSize: '0.72rem' }} data-testid={`bag-use-${it.itemId}`} onClick={() => consume(it.itemId)}>
                  {food.category === 'drink' ? 'Drink' : food.category === 'medicine' ? 'Use' : 'Eat'}
                </button>
              )}
            </div>
          );
        })}
        {lastReceipt && (
          <div style={{ marginTop: 8, fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
            Last purchase: {lastReceipt.lines.map((l) => `${l.quantity} × ${l.itemName}`).join(', ')} · ₦{lastReceipt.total.toLocaleString()} · receipt {lastReceipt.receiptId}
          </div>
        )}
        {lastOutfit && (
          <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>
            Last clothing purchase: {lastOutfit.outfitName} · ₦{lastOutfit.price.toLocaleString()} · receipt {lastOutfit.receiptId} (see Wardrobe)
          </div>
        )}
      </div>
    </div>
  );
};
