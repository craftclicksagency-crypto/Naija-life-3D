import React from 'react';
import { inventoryList, useEconomy } from '../../gameplay/demoEconomy';

/** Basic inventory: purchased food/drink and the delivery parcel while carried. */
export const BagApp: React.FC = () => {
  const econ = useEconomy();
  const items = inventoryList(econ);
  const lastReceipt = econ.receipts[0];
  const lastOutfit = econ.outfitReceipts[0];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: 8 }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Bag</h3>
        <p style={{ fontSize: '0.68rem', color: '#f5a623' }}>Local demo inventory · resets when the page reloads</p>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.length === 0 && (
          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.74rem', padding: '12px 4px' }}>
            Your bag is empty. Walk into Mama Chidi&apos;s shop, browse the shelves and pay at the counter, or collect a delivery parcel.
          </div>
        )}
        {items.map((it) => (
          <div
            key={it.itemId}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.05)', minHeight: 44 }}
          >
            <span style={{ fontSize: '1.3rem' }}>{it.emoji}</span>
            <span style={{ flex: 1 }}>{it.name}</span>
            <span style={{ fontWeight: 800, color: '#00d67d' }}>× {it.quantity}</span>
          </div>
        ))}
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
