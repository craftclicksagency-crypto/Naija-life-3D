import React, { useRef, useState } from 'react';
import type { OutfitDefinition } from '@naija-life/shared';
import { CLOTHING_STORE_NAME, economy, useEconomy } from '../../gameplay/demoEconomy';
import { BODY_TYPES } from '../../character/bodyTypes';
import { OUTFIT_CATALOGUE, findOutfit, outfitsForSale, starterOutfits } from '../../wardrobe/catalogue';
import { OutfitCard } from '../../wardrobe/OutfitCard';

type Tab = 'starter' | 'owned' | 'shop';

/**
 * Wardrobe: free starter outfits, bought outfits and the clothing shop.
 * Buying grants ownership once (local demo wallet); wearing owned clothes is free.
 * Garment models are not supplied yet, so equipping records the choice only.
 */
export const WardrobeApp: React.FC = () => {
  const econ = useEconomy();
  const { wardrobe } = econ;
  const [tab, setTab] = useState<Tab>('starter');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Synchronous guard: a double tap fires twice before React re-renders.
  const inFlight = useRef(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const body = BODY_TYPES[wardrobe.bodyTypeId];
  const owned = new Set(wardrobe.owned);
  const bought = OUTFIT_CATALOGUE.filter((o) => !o.starter && owned.has(o.id) && o.bodyTypeId === wardrobe.bodyTypeId);
  const list: OutfitDefinition[] = tab === 'starter' ? starterOutfits(wardrobe.bodyTypeId) : tab === 'owned' ? bought : outfitsForSale(wardrobe.bodyTypeId);
  const equipped = wardrobe.equipped ? findOutfit(wardrobe.equipped.outfitId) : null;
  const detail = detailId ? findOutfit(detailId) : null;

  const openDetail = (id: string) => {
    setDetailId(id);
    setConfirming(false);
    setMessage(null);
  };

  const buy = () => {
    if (!detail || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    const r = economy.buyOutfit(detail.id);
    setSubmitting(false);
    // Released after this render so a queued second tap still sees the guard.
    setTimeout(() => {
      inFlight.current = false;
    }, 400);
    setConfirming(false);
    setMessage(r.ok ? { ok: true, text: `Bought ${r.value.outfitName} for ₦${r.value.price.toLocaleString()}. Receipt ${r.value.receiptId}.` } : { ok: false, text: r.message });
  };

  const equip = (options: Record<string, boolean> = {}) => {
    if (!detail) return;
    const r = economy.equipOutfit(detail.id, options);
    setMessage(r.ok ? { ok: true, text: `Wearing ${detail.name}.` } : { ok: false, text: r.message });
  };

  const tabLabel: Record<Tab, string> = { starter: 'Starter (free)', owned: `Owned (${bought.length})`, shop: 'Shop' };

  return (
    <div className="wardrobe-app">
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wardrobe</h3>
        <p className="wardrobe-note">
          Local demo · ₦ is fictional · {body.label} body. Garment models aren&apos;t supplied yet, so your character keeps the model&apos;s own clothes.
        </p>
      </div>

      <div className="wardrobe-wearing">
        <span>
          Wearing: <strong>{equipped ? equipped.name : 'Model default clothing'}</strong>
          {equipped && wardrobe.equipped && Object.entries(wardrobe.equipped.options).some(([, v]) => v) && (
            <> + {equipped.optionalPieces?.filter((p) => wardrobe.equipped!.options[p.id]).map((p) => p.name).join(', ')}</>
          )}
        </span>
        {equipped && (
          <button type="button" className="btn-secondary wardrobe-btn" onClick={() => economy.unequipOutfit()}>
            Unequip
          </button>
        )}
      </div>

      {!detail && (
        <>
          <div className="wardrobe-tabs" role="tablist">
            {(['starter', 'owned', 'shop'] as Tab[]).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                {tabLabel[t]}
              </button>
            ))}
          </div>
          <div className="wardrobe-list">
            {list.length === 0 && (
              <div className="wardrobe-note" style={{ padding: 8 }}>
                {tab === 'owned' ? 'You haven’t bought any clothes yet. Browse the Shop tab.' : 'Nothing here for this body type.'}
              </div>
            )}
            {list.map((o) => (
              <OutfitCard
                key={o.id}
                outfit={o}
                selected={wardrobe.equipped?.outfitId === o.id}
                tag={wardrobe.equipped?.outfitId === o.id ? 'Wearing' : owned.has(o.id) ? (o.starter ? 'Free' : 'Owned') : `₦${o.price.toLocaleString()}`}
                onSelect={() => openDetail(o.id)}
              />
            ))}
          </div>
        </>
      )}

      {detail && (
        <div className="wardrobe-detail">
          <button type="button" className="btn-secondary wardrobe-btn" onClick={() => setDetailId(null)}>
            ← Back
          </button>
          <OutfitCard outfit={detail} tag={owned.has(detail.id) ? (detail.starter ? 'Free starter' : 'Owned') : `₦${detail.price.toLocaleString()}`} />

          {owned.has(detail.id) ? (
            <div className="wardrobe-actions">
              {wardrobe.equipped?.outfitId === detail.id ? (
                <>
                  {detail.optionalPieces?.map((p) => (
                    <label key={p.id} className="wardrobe-toggle">
                      <input
                        type="checkbox"
                        checked={!!wardrobe.equipped?.options[p.id]}
                        onChange={(e) => equip({ ...wardrobe.equipped!.options, [p.id]: e.target.checked })}
                      />
                      Wear {p.name.toLowerCase()} (free)
                    </label>
                  ))}
                  <button type="button" className="btn-secondary wardrobe-btn" onClick={() => economy.unequipOutfit()}>
                    Unequip
                  </button>
                </>
              ) : (
                <button type="button" className="btn-primary wardrobe-btn" onClick={() => equip()}>
                  Wear (free)
                </button>
              )}
            </div>
          ) : !confirming ? (
            <div className="wardrobe-actions">
              <div className="wardrobe-note">Wallet: ₦{econ.balance.toLocaleString()}</div>
              <button type="button" className="btn-primary wardrobe-btn" onClick={() => setConfirming(true)} disabled={!detail.forSale}>
                Buy for ₦{detail.price.toLocaleString()}
              </button>
            </div>
          ) : (
            <div className="wardrobe-confirm">
              <div>
                Buy <strong>{detail.name}</strong> from {CLOTHING_STORE_NAME} for <strong>₦{detail.price.toLocaleString()}</strong>? You own it once; wearing it is free.
              </div>
              <div className="wardrobe-actions">
                <button type="button" className="btn-secondary wardrobe-btn" onClick={() => setConfirming(false)} disabled={submitting}>
                  Cancel
                </button>
                <button type="button" className="btn-primary wardrobe-btn" onClick={buy} disabled={submitting}>
                  {submitting ? 'Paying…' : 'Confirm & pay'}
                </button>
              </div>
            </div>
          )}
          {message && (
            <div className={message.ok ? 'wardrobe-ok' : 'wardrobe-err'} role="status">
              {message.text}
            </div>
          )}
          {owned.has(detail.id) && <div className="wardrobe-note">Changing clothes never changes your face, body or likeness.</div>}
        </div>
      )}
    </div>
  );
};
