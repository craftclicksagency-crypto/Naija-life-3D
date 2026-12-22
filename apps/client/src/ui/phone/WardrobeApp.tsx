import React, { useRef, useState } from 'react';
import type { OutfitDefinition } from '@naija-life/shared';
import { CLOTHING_STORE_NAME, economy, useEconomy } from '../../gameplay/demoEconomy';
import { BODY_TYPES } from '../../character/bodyTypes';
import {
  CLOTH_COLOR_SWATCHES,
  MELANIN_SWATCHES,
  OUTFIT_CATALOGUE,
  findOutfit,
  isComingSoon,
  outfitsForSale,
  starterOutfits,
  visibleOutfit,
} from '../../wardrobe/catalogue';
import { OutfitCard } from '../../wardrobe/OutfitCard';
import { authoritativeGameClient, useAuthoritativeSession } from '../../gameplay/authoritativeGameClient';

type Tab = 'starter' | 'owned' | 'shop';

/**
 * Wardrobe: free starter outfits, bought outfits and the clothing shop.
 * "Selected" (the player's choice) is kept apart from "visibly worn" (what the 3D model
 * shows). Outfits whose garment model is missing are "Coming soon" and can't be bought
 * in normal play; a dev-only switch allows testing catalogue transactions.
 */
export const WardrobeApp: React.FC = () => {
  const econ = useEconomy();
  const token = useAuthoritativeSession();
  const { wardrobe } = econ;
  const [tab, setTab] = useState<Tab>('starter');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Synchronous guard: a double tap fires twice before React re-renders.
  const inFlight = useRef(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const testing = import.meta.env.DEV && economy.isCatalogueTesting();
  const body = BODY_TYPES[wardrobe.bodyTypeId];
  const owned = new Set(wardrobe.owned);
  const bought = OUTFIT_CATALOGUE.filter((o) => !o.starter && owned.has(o.id) && o.bodyTypeId === wardrobe.bodyTypeId);
  const list: OutfitDefinition[] = tab === 'starter' ? starterOutfits(wardrobe.bodyTypeId) : tab === 'owned' ? bought : outfitsForSale(wardrobe.bodyTypeId);
  const selected = wardrobe.selected ? findOutfit(wardrobe.selected.outfitId) : null;
  const visible = visibleOutfit(wardrobe.selected?.outfitId);
  const detail = detailId ? findOutfit(detailId) : null;
  const purchasable = (o: OutfitDefinition) => o.forSale && (!isComingSoon(o) || testing);

  const openDetail = (id: string) => {
    setDetailId(id);
    setConfirming(false);
    setMessage(null);
  };

  const buy = async () => {
    if (!detail || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    const r = token ? await authoritativeGameClient.buyOutfit(detail.id) : { ok: false as const, message: 'Sign in to buy server-owned clothing.' };
    setSubmitting(false);
    // Released after this render so a queued second tap still sees the guard.
    setTimeout(() => {
      inFlight.current = false;
    }, 400);
    setConfirming(false);
    if (r.ok) { economy.applyServerWardrobe(r.wardrobe.owned, r.wardrobe.selected); setMessage({ ok: true, text: `Bought ${detail.name} for ₦${r.price.toLocaleString()}.` }); }
    else setMessage({ ok: false, text: r.message });
  };

  const select = async (options: Record<string, boolean> = {}) => {
    if (!detail) return;
    void options;
    const r = token ? await authoritativeGameClient.selectOutfit(detail.id) : { ok: false as const, message: 'Sign in to equip server-owned clothing.' };
    if (r.ok) { economy.applyServerWardrobe(r.wardrobe.owned, r.wardrobe.selected); setMessage({ ok: true, text: `${detail.name} equipped on your 3D character.` }); }
    else setMessage({ ok: false, text: r.message });
  };

  const optionNames = selected && wardrobe.selected ? (selected.optionalPieces ?? []).filter((p) => wardrobe.selected!.options[p.id]).map((p) => p.name) : [];
  const tabLabel: Record<Tab, string> = { starter: 'Starter (free)', owned: `Owned (${bought.length})`, shop: 'Shop' };
  const priceTag = (o: OutfitDefinition) => (isComingSoon(o) && !testing ? `Coming soon · ₦${o.price.toLocaleString()}` : `₦${o.price.toLocaleString()}`);

  const appearance = async (skinTone: string | null | undefined, clothColor: string | null | undefined) => {
    if (!token) return;
    const r = await authoritativeGameClient.setAppearance(skinTone, clothColor);
    if (r.ok && r.profile) economy.applyServerProfile(r.profile);
  };
  const accessory = async (kind: 'fila' | 'shades' | 'chain', equipped: boolean) => {
    if (!token) return;
    const r = await authoritativeGameClient.setAccessory(kind, equipped);
    if (r.ok && r.profile) economy.applyServerProfile(r.profile);
  };

  return (
    <div className="wardrobe-app">
      <div>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Wardrobe</h3>
        <p className="wardrobe-note">{body.label} body.</p>
      </div>

      <div className="wardrobe-wearing">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <span>
            Equipped: <strong>{selected ? selected.name : 'None'}</strong>
            {optionNames.length > 0 && <> + {optionNames.join(', ')}</>}
          </span>
          <span className="wardrobe-visible">
            3D Drip: <strong>{visible ? visible.name : body.builtInClothing}</strong>
          </span>
        </div>
        {selected && (
          <button type="button" className="btn-secondary wardrobe-btn" style={{ flex: '0 0 auto' }} onClick={() => economy.clearOutfitSelection()}>
            Clear
          </button>
        )}
      </div>

      {/* Live Skin Tone & Cloth Color Customization */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
        <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700 }}>Skin Tone</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            title="Original skin tone"
            aria-pressed={wardrobe.skinTone === null}
            onClick={() => void appearance(null, wardrobe.clothColor)}
            style={{
              minWidth: 34,
              minHeight: 34,
              padding: '0 6px',
              borderRadius: 8,
              background: 'rgba(255,255,255,0.08)',
              color: '#fff',
              fontSize: '0.62rem',
              fontWeight: 700,
              border: wardrobe.skinTone === null ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
              cursor: 'pointer',
            }}
          >
            Auto
          </button>
          {MELANIN_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              title={sw.label}
              aria-label={`Skin tone: ${sw.label}`}
              aria-pressed={wardrobe.skinTone === sw.hex}
              onClick={() => void appearance(sw.hex, wardrobe.clothColor)}
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: sw.hex,
                border: wardrobe.skinTone === sw.hex ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
        <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 700, marginTop: 2 }}>Cloth Color</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {CLOTH_COLOR_SWATCHES.map((sw) => (
            <button
              key={sw.id}
              type="button"
              title={sw.label}
              aria-label={`Cloth color: ${sw.label}`}
              aria-pressed={wardrobe.clothColor === sw.hex}
              onClick={() => void appearance(wardrobe.skinTone, sw.hex)}
              style={{
                minWidth: 34,
                height: 34,
                padding: sw.hex ? 0 : '0 6px',
                borderRadius: 8,
                background: sw.hex ?? 'rgba(255,255,255,0.08)',
                color: '#fff',
                fontSize: '0.62rem',
                fontWeight: 700,
                border: wardrobe.clothColor === sw.hex ? '2px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
                cursor: 'pointer',
              }}
            >
              {sw.hex ? '' : 'Orig'}
            </button>
          ))}
        </div>
      </div>

      {/* 3D Bone Accessories */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button
          type="button"
          className={wardrobe.filaEquipped ? 'btn-primary wardrobe-btn' : 'btn-secondary wardrobe-btn'}
          style={{ flex: '1 1 90px', minHeight: 44, fontSize: '0.78rem', padding: '6px 8px' }}
          onClick={() => void accessory('fila', !wardrobe.filaEquipped)}
        >
          🎩 Fila Cap {wardrobe.filaEquipped ? '✓' : ''}
        </button>
        <button
          type="button"
          className={wardrobe.shadesEquipped ? 'btn-primary wardrobe-btn' : 'btn-secondary wardrobe-btn'}
          style={{ flex: '1 1 90px', minHeight: 44, fontSize: '0.78rem', padding: '6px 8px' }}
          onClick={() => void accessory('shades', !wardrobe.shadesEquipped)}
        >
          🕶️ Shades {wardrobe.shadesEquipped ? '✓' : ''}
        </button>
        <button
          type="button"
          className={wardrobe.chainEquipped ? 'btn-primary wardrobe-btn' : 'btn-secondary wardrobe-btn'}
          style={{ flex: '1 1 90px', minHeight: 44, fontSize: '0.78rem', padding: '6px 8px' }}
          onClick={() => void accessory('chain', !wardrobe.chainEquipped)}
        >
          ⛓️ Gold Chain {wardrobe.chainEquipped ? '✓' : ''}
        </button>
      </div>

      {import.meta.env.DEV && (
        <label className="wardrobe-toggle wardrobe-dev">
          <input type="checkbox" checked={testing} onChange={(e) => economy.setCatalogueTesting(e.target.checked)} />
          DEV: allow test purchases of “coming soon” outfits (not in production builds)
        </label>
      )}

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
                {tab === 'owned' ? 'You haven’t bought any clothes yet.' : 'Nothing here for this body type.'}
              </div>
            )}
            {list.map((o) => (
              <OutfitCard
                key={o.id}
                outfit={o}
                selected={wardrobe.selected?.outfitId === o.id}
                tag={wardrobe.selected?.outfitId === o.id ? 'Selected' : owned.has(o.id) ? (o.starter ? 'Free' : 'Owned') : priceTag(o)}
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
          <OutfitCard outfit={detail} tag={owned.has(detail.id) ? (detail.starter ? 'Free starter' : 'Owned') : priceTag(detail)} />

          {owned.has(detail.id) ? (
            <div className="wardrobe-actions">
              {wardrobe.selected?.outfitId === detail.id ? (
                <>
                  {detail.optionalPieces?.map((p) => (
                    <label key={p.id} className="wardrobe-toggle">
                      <input
                        type="checkbox"
                        checked={!!wardrobe.selected?.options[p.id]}
                        onChange={(e) => select({ ...wardrobe.selected!.options, [p.id]: e.target.checked })}
                      />
                      Include {p.name.toLowerCase()} (free)
                    </label>
                  ))}
                  <button type="button" className="btn-secondary wardrobe-btn" onClick={() => economy.clearOutfitSelection()}>
                    Clear selection
                  </button>
                </>
              ) : (
                <button type="button" className="btn-primary wardrobe-btn" onClick={() => select()}>
                  Select (free)
                </button>
              )}
            </div>
          ) : !purchasable(detail) ? (
            <div className="wardrobe-actions">
              <button type="button" className="btn-secondary wardrobe-btn" disabled>
                Coming soon
              </button>
              <div className="wardrobe-note">Not on sale until its garment model is ready. No money is taken.</div>
            </div>
          ) : !confirming ? (
            <div className="wardrobe-actions">
              <div className="wardrobe-note">
                Wallet: ₦{econ.balance.toLocaleString()}
                {isComingSoon(detail) && ' · DEV test purchase: the outfit has no garment model'}
              </div>
              <button type="button" className="btn-primary wardrobe-btn" onClick={() => setConfirming(true)}>
                Buy for ₦{detail.price.toLocaleString()}
              </button>
            </div>
          ) : (
            <div className="wardrobe-confirm">
              <div>
                Buy <strong>{detail.name}</strong> from {CLOTHING_STORE_NAME} for <strong>₦{detail.price.toLocaleString()}</strong>? You own it once; selecting it is free.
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
