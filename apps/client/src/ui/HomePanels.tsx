import React, { useRef, useState } from 'react';
import { ALL_ITEMS, MAX_STORAGE_MOVE, economy, storageCount, useEconomy } from '../gameplay/demoEconomy';
import { romance, useRomance } from '../gameplay/romance';
import { Sheet } from './ShopPanels';
import { authoritativeGameClient, useAuthoritativeSession } from '../gameplay/authoritativeGameClient';

type Side = 'bag' | 'storage';

const valid = (v: string, max: number) => {
  const n = Number(v);
  return v !== '' && Number.isInteger(n) && n >= 1 && n <= Math.min(max, MAX_STORAGE_MOVE);
};

/**
 * Home storage cupboard: move owned food and drink between the Bag and storage.
 * Each transfer moves both sides in one store update (no duplication or loss);
 * quantities are validated and buttons are guarded against double taps.
 */
export const StoragePanel: React.FC<{ playerX: number; playerZ: number; onClose: () => void }> = ({ onClose }) => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const [qty, setQty] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Short landscape screens show one list at a time (CSS hides the other); portrait and wide show both.
  const [view, setView] = useState<Side>('bag');
  // Per-row guard: a double tap on the same button moves once; other rows stay usable.
  const busy = useRef(new Set<string>());

  const bag = ALL_ITEMS.filter((i) => (econ.inventory[i.id] ?? 0) > 0).map((i) => ({ item: i, n: econ.inventory[i.id] }));
  const stored = ALL_ITEMS.filter((i) => (econ.home.storage[i.id] ?? 0) > 0).map((i) => ({ item: i, n: econ.home.storage[i.id] }));
  const used = storageCount(econ);
  const key = (side: Side, id: string) => `${side}:${id}`;

  const step = (k: string, d: number, max: number) =>
    setQty((q) => {
      const n = Number(q[k] ?? '1');
      const cur = Number.isInteger(n) && n >= 1 ? n : 1;
      return { ...q, [k]: String(Math.min(Math.min(max, MAX_STORAGE_MOVE), Math.max(1, cur + d))) };
    });

  const move = async (side: Side, itemId: string) => {
    const k = key(side, itemId);
    if (busy.current.has(k)) return; // one transfer per tap
    busy.current.add(k);
    const n = Number(qty[k] ?? '1');
    if (!token) { busy.current.delete(k); setMsg({ ok: false, text: 'Sign in to use server home storage.' }); return; }
    const r = await authoritativeGameClient.moveHomeStorage(side === 'bag' ? 'deposit' : 'withdraw', itemId, n);
    setTimeout(() => busy.current.delete(k), 300);
    if (r.ok) {
      economy.applyServerInventoryHome(r.inventory, r.storage);
      setMsg({ ok: true, text: side === 'bag' ? `Stored ${n} × ${itemId}. ${r.carried} left in your Bag.` : `Took ${n} × ${itemId}. ${r.stored} left in storage.` });
      setQty((q) => ({ ...q, [k]: '1' }));
    } else setMsg({ ok: false, text: r.message });
  };

  const rows = (side: Side, list: { item: (typeof ALL_ITEMS)[number]; n: number }[]) =>
    list.map(({ item, n }) => {
      const k = key(side, item.id);
      const raw = qty[k] ?? '1';
      const ok = valid(raw, n);
      return (
        <div key={k} className={`menu-row${ok ? '' : ' bad'}`}>
          <span className="menu-emoji" aria-hidden>
            {item.emoji}
          </span>
          <div className="menu-text">
            <strong>{item.name}</strong>
            <span>
              {side === 'bag' ? 'In Bag' : 'Stored'}: {n}
            </span>
            {!ok && <span className="menu-bad">Enter a whole number from 1 to {Math.min(n, MAX_STORAGE_MOVE)}.</span>}
          </div>
          <div className="menu-stepper">
            <button type="button" className="btn-secondary qty-btn" aria-label={`Fewer ${item.name} (${side})`} onClick={() => step(k, -1, n)}>
              −
            </button>
            <input
              className="form-input"
              inputMode="numeric"
              aria-label={`${item.name} quantity to ${side === 'bag' ? 'store' : 'take'}`}
              value={raw}
              onChange={(e) => setQty((q) => ({ ...q, [k]: e.target.value.replace(/[^0-9.-]/g, '').slice(0, 3) }))}
            />
            <button type="button" className="btn-secondary qty-btn" aria-label={`More ${item.name} (${side})`} onClick={() => step(k, 1, n)}>
              +
            </button>
          </div>
          <button type="button" className="btn-primary" style={{ minHeight: 44, minWidth: 64 }} disabled={!ok} onClick={() => move(side, item.id)}>
            {side === 'bag' ? 'Store' : 'Take'}
          </button>
        </div>
      );
    });

  return (
    <Sheet wide title="Home storage" subtitle="Kept in your home · saved with your game" onClose={onClose}>
      <div className="sheet-note">
        Cupboard: {used} / {econ.home.storageCapacity} items. Food and drink only; the delivery parcel stays with you.
      </div>
      {msg && (
        <div className={msg.ok ? 'shop-receipt' : 'shop-error'} role="status">
          {msg.text}
        </div>
      )}
      <div className="seg-toggle storage-toggle" role="tablist" aria-label="Show list">
        <button type="button" role="tab" aria-selected={view === 'bag'} className={view === 'bag' ? 'active' : ''} onClick={() => setView('bag')}>
          🎒 Bag ({bag.reduce((n, r) => n + r.n, 0)})
        </button>
        <button type="button" role="tab" aria-selected={view === 'storage'} className={view === 'storage' ? 'active' : ''} onClick={() => setView('storage')}>
          🗄️ Storage ({used})
        </button>
      </div>
      <div className="storage-cols" data-view={view}>
        <section>
          <h3 className="storage-head">🎒 Bag</h3>
          <div className="menu-list">{bag.length ? rows('bag', bag) : <div className="sheet-note">Your Bag has no food or drink.</div>}</div>
        </section>
        <section>
          <h3 className="storage-head">🗄️ Storage</h3>
          <div className="menu-list">{stored.length ? rows('storage', stored) : <div className="sheet-note">The cupboard is empty.</div>}</div>
        </section>
      </div>
      <button type="button" className="btn-secondary storage-close" style={{ minHeight: 44 }} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
};

export const BedroomPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const rom = useRomance();
  const partner = romance.partnerName();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <Sheet title="Bedroom & Lifestyle" subtitle="No. 12, Estate Close · Private Suite" onClose={onClose}>
      <div className="sheet-note">
        Stamina: <strong>{rom.stamina}%</strong> · Confidence: <strong>{rom.confidence}%</strong>
        {partner ? ` · Partner: ${partner}` : ' · No active companion/spouse'}
      </div>
      {msg && (
        <div className={msg.ok ? 'shop-receipt' : 'shop-error'} role="status">
          {msg.text}
        </div>
      )}
      <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
        <button
          type="button"
          className="btn-secondary"
          data-testid="bedroom-rest-btn"
          style={{ minHeight: 44 }}
          onClick={() => {
            romance.restAndSleep();
            setMsg({ ok: true, text: '😴 Rested and recharged (Stamina 100%).' });
          }}
        >
          😴 Rest / Sleep (100% Stamina)
        </button>
        <button
          type="button"
          className="btn-primary"
          data-testid="bedroom-intimacy-btn"
          style={{ minHeight: 44 }}
          onClick={() => {
            const r = romance.triggerBedroomIntimacy();
            setMsg(
              r.ok
                ? {
                    ok: true,
                    text: `💞 Private evening with ${r.partner}! +40 ⭐ Clout${r.scandal ? ' · 👀 @NaijaGistLive spotted a rumor!' : ''}`,
                  }
                : { ok: false, text: r.message },
            );
          }}
        >
          💞 Spend Intimate Time with {partner ?? 'Companion / Spouse'}
        </button>
        <button type="button" className="btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
          Close
        </button>
      </div>
    </Sheet>
  );
};
