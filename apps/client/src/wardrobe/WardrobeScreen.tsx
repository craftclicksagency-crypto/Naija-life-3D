import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Shadow } from '@react-three/drei';
import type { CharacterAppearance as Appearance } from '@naija-life/shared';
import { CharacterAppearanceContext } from '../character/CharacterAppearance';
import { GltfCharacter } from '../character/GltfCharacter';
import type { CharacterAssetId } from '../character/config/characterAssets';
import { economy, useEconomy } from '../gameplay/demoEconomy';
import { fullscreenOverlay } from '../ui/fullscreenOverlay';
import { findOutfit, outfitsForSale, type ClothingSlot, type EquippedClothes, type StoreGarment } from './catalogue';
import './wardrobeScreen.css';

/**
 * Wardrobe and clothes shop (roadmap §10.2): the player's own character on the left with a column of
 * slots beside it, an item grid with category tabs on the right, and the action for the chosen item in
 * the footer. Tapping an item only previews it on the model; Wear / Buy / Put on confirm it through the
 * existing economy calls (which own prices, ownership and saving).
 */

type Accessory = 'fila' | 'shades' | 'chain';
type Category = 'all' | 'top' | 'bottom' | 'acc';
type Selection = { kind: 'garment'; id: string } | { kind: 'acc'; id: Accessory };

const ACCESSORIES: { id: Accessory; name: string; slot: string; icon: string }[] = [
  { id: 'fila', name: 'Fila cap', slot: 'Head', icon: '\u{1f9e2}' },
  { id: 'shades', name: 'Shades', slot: 'Eyes', icon: '\u{1f576}️' },
  { id: 'chain', name: 'Gold chain', slot: 'Neck', icon: '\u{1f4ff}' },
];
const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'top', label: 'Tops' },
  { id: 'bottom', label: 'Bottoms' },
  { id: 'acc', label: 'Extras' },
];

const money = (value: number) => '₦' + value.toLocaleString('en-NG');

export interface Wearer {
  assetId: CharacterAssetId;
  gender: 'male' | 'female';
  appearance: Appearance;
  name: string;
  /** Child characters keep their own clothes (garments are fitted to adult bodies). */
  child?: boolean;
}

export function WardrobeScreen({ wearer, startInShop = false, onClose }: { wearer: Wearer; startInShop?: boolean; onClose: () => void }) {
  const econ = useEconomy();
  const { wardrobe, balance } = econ;
  const [shop, setShop] = useState(startInShop);
  const [cat, setCat] = useState<Category>('all');
  const [sel, setSel] = useState<Selection | null>(null);
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = useRef(false);

  // Pause the world canvas behind this screen while it is open.
  useEffect(() => fullscreenOverlay.enter(), []);

  const accOn: Record<Accessory, boolean> = { fila: wardrobe.filaEquipped, shades: wardrobe.shadesEquipped, chain: wardrobe.chainEquipped };
  const garments = outfitsForSale(wardrobe.bodyTypeId).filter((g) => (shop ? !wardrobe.owned.includes(g.id) : wardrobe.owned.includes(g.id)));
  const shownGarments = garments.filter((g) => cat === 'all' || cat === g.slot);
  const shownAcc = !shop && !wearer.child && (cat === 'all' || cat === 'acc') ? ACCESSORIES : [];
  const garment = sel?.kind === 'garment' ? findOutfit(sel.id) : undefined;
  const acc = sel?.kind === 'acc' ? ACCESSORIES.find((a) => a.id === sel.id) : undefined;

  // What the model wears: the saved outfit with the chosen item tried on.
  const preview: EquippedClothes = useMemo(
    () => (garment ? { ...wardrobe.equipped, [garment.slot]: garment.id } : wardrobe.equipped),
    [garment, wardrobe.equipped],
  );
  const previewAcc = (a: Accessory) => (acc?.id === a ? true : accOn[a]);

  const pick = (next: Selection) => {
    setMessage(null);
    setPaying(false);
    setSel((cur) => (cur && cur.kind === next.kind && cur.id === next.id ? null : next));
  };
  const switchMode = (toShop: boolean) => {
    setShop(toShop);
    setSel(null);
    setPaying(false);
    setMessage(null);
  };

  const wear = (g: StoreGarment) => {
    const r = economy.selectOutfit(g.id);
    setMessage({ ok: r.ok, text: r.ok ? 'Now wearing ' + g.name + '.' : r.message });
    if (r.ok) setSel(null);
  };
  const takeOff = (slot: ClothingSlot) => {
    economy.removeGarment(slot);
    setMessage({ ok: true, text: 'Original ' + (slot === 'top' ? 'top' : 'bottom') + ' back on.' });
    setSel(null);
  };
  const toggleAcc = (a: (typeof ACCESSORIES)[number]) => {
    const on = economy.toggleAccessory(a.id);
    setMessage({ ok: true, text: (on ? 'Put on ' : 'Took off ') + a.name + '.' });
    setSel(null);
  };
  const buy = (g: StoreGarment) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = economy.buyOutfit(g.id);
      setPaying(false);
      if (r.ok) {
        setMessage({ ok: true, text: g.name + ' is in My clothes now.' });
        setShop(false);
        setCat(g.slot);
        setSel({ kind: 'garment', id: g.id });
      } else setMessage({ ok: false, text: r.message });
    } finally {
      busy.current = false;
    }
  };

  const slots: { key: string; label: string; content: React.ReactNode; on: boolean; onTap: () => void }[] = [
    ...(['top', 'bottom'] as const).map((slot) => {
      const id = preview[slot];
      const item = id ? findOutfit(id) : undefined;
      return {
        key: slot,
        label: slot === 'top' ? 'Top' : 'Bottom',
        on: !!item,
        content: item ? <img src={item.thumbnail} alt="" draggable={false} /> : <span aria-hidden>{slot === 'top' ? '\u{1f455}' : '\u{1f456}'}</span>,
        onTap: () => setCat(slot),
      };
    }),
    ...(wearer.child ? [] : ACCESSORIES.map((a) => ({
      key: a.id,
      label: a.slot,
      on: previewAcc(a.id),
      content: <span aria-hidden>{a.icon}</span>,
      onTap: () => { setCat('acc'); },
    }))),
  ];

  let footer: React.ReactNode;
  if (garment && shop) {
    const after = balance - garment.price;
    footer = paying ? (
      <>
        <div className="wd-sel"><strong>{garment.name}</strong><span>{after < 0 ? 'You need ' + money(-after) + ' more' : 'Balance after: ' + money(after)}</span></div>
        <button type="button" className="wd-btn ghost" onClick={() => setPaying(false)}>Cancel</button>
        <button type="button" className="wd-btn go" disabled={after < 0} onClick={() => buy(garment)}>Confirm &amp; pay</button>
      </>
    ) : (
      <>
        <div className="wd-sel"><strong>{garment.name}</strong><span>Trying on &middot; {garment.slot === 'top' ? 'Top' : 'Bottom'}</span></div>
        <button type="button" className="wd-btn go" disabled={balance < garment.price} onClick={() => setPaying(true)}>Buy for {money(garment.price)}</button>
      </>
    );
  } else if (garment) {
    const on = wardrobe.equipped[garment.slot] === garment.id;
    footer = (
      <>
        <div className="wd-sel"><strong>{garment.name}</strong><span>{on ? 'Wearing now' : 'Trying on'}</span></div>
        {on
          ? <button type="button" className="wd-btn ghost" onClick={() => takeOff(garment.slot)}>Take off</button>
          : <button type="button" className="wd-btn go" onClick={() => wear(garment)}>Wear</button>}
      </>
    );
  } else if (acc) {
    footer = (
      <>
        <div className="wd-sel"><strong>{acc.name}</strong><span>{accOn[acc.id] ? 'Wearing now' : 'Trying on'}</span></div>
        <button type="button" className={'wd-btn ' + (accOn[acc.id] ? 'ghost' : 'go')} onClick={() => toggleAcc(acc)}>{accOn[acc.id] ? 'Take off' : 'Put on'}</button>
      </>
    );
  } else {
    footer = <div className="wd-sel"><span>{message ? '' : shop ? 'Tap an item to try it on before you buy.' : 'Tap an item to try it on.'}</span></div>;
  }

  const empty = !shownGarments.length && !shownAcc.length;

  return createPortal(
    <div className="wd-screen" role="dialog" aria-modal="true" aria-label={shop ? 'Clothes shop' : 'Wardrobe'}>
      <section className="wd-stage">
        <div className="wd-model" role="group" aria-label={wearer.name + ' wearing the chosen clothes'}>
          <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.03, 3.08], fov: 40 }} gl={{ antialias: true, alpha: true }}>
            <ambientLight intensity={0.75} />
            <hemisphereLight args={['#fff8ed', '#745c46', 0.85]} />
            <directionalLight position={[4, 7, 5]} intensity={1.45} color="#fff6e8" />
            <directionalLight position={[-4, 3.5, 2.5]} intensity={0.52} color="#dce8f8" />
            <directionalLight position={[-4, 4, -5]} intensity={0.55} color="#ffdcb8" />
            <Shadow position={[0, 0.006, 0]} scale={[1.1, 0.56, 1]} opacity={0.72} color="#261b11" />
            <CharacterAppearanceContext.Provider value={wearer.appearance}>
              <Suspense fallback={null}>
                <GltfCharacter
                  position={{ x: 0, y: 0, z: 0 }}
                  rotationY={0}
                  velocity={{ x: 0, y: 0, z: 0 }}
                  animation="idle"
                  displayName={wearer.name}
                  isLocalPlayer
                  clothingEnabled={!wearer.child}
                  previewEquipped={preview}
                  assetId={wearer.assetId}
                  gender={wearer.gender}
                  skinTone={wearer.appearance.skinTone}
                  shirtColor={wearer.appearance.clothingColorTop}
                  filaEquipped={!wearer.child && previewAcc('fila')}
                  shadesEquipped={!wearer.child && previewAcc('shades')}
                  chainEquipped={!wearer.child && previewAcc('chain')}
                />
              </Suspense>
            </CharacterAppearanceContext.Provider>
            <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={Math.PI / 2.2} maxPolarAngle={Math.PI / 1.9} target={[0, 0.91, 0]} />
          </Canvas>
        </div>
        <header className="wd-top">
          <button type="button" className="wd-back" aria-label="Close wardrobe" onClick={onClose}><span aria-hidden>&#x2039;</span></button>
          <div>
            <div className="wd-mark"><i /> NAIJA LIFE</div>
            <h1 className="wd-title">{shop ? 'Clothes shop' : 'Wardrobe'}</h1>
          </div>
          <span className="wd-balance" aria-label={'Balance ' + money(balance)}>{money(balance)}</span>
        </header>
        <nav className="wd-slots" aria-label="What you are wearing">
          {slots.map((s) => (
            <button key={s.key} type="button" className={'wd-slot' + (s.on ? ' on' : '')} onClick={s.onTap} aria-label={s.label + (s.on ? ', on' : ', empty')} title={s.label}>
              <span className="wd-slot-ring">{s.content}</span>
            </button>
          ))}
        </nav>
        <span className="wd-hint">Drag to turn</span>
      </section>

      <section className="wd-panel">
        <div className="wd-modes" role="tablist" aria-label="Wardrobe or shop">
          <button type="button" role="tab" aria-selected={!shop} onClick={() => switchMode(false)}>My clothes</button>
          <button type="button" role="tab" aria-selected={shop} onClick={() => switchMode(true)}>Shop</button>
        </div>
        <div className="wd-body">
          <div className="wd-grid" aria-label={shop ? 'Clothes for sale' : 'Your clothes'}>
            {wearer.child && <p className="wd-empty">Clothes in the shop are made for adult bodies. Your outfit stays as it is.</p>}
            {!wearer.child && empty && <p className="wd-empty">{shop ? 'You own everything here.' : 'Nothing here yet. Clothes you buy in the Shop appear here.'}</p>}
            {!wearer.child && shownGarments.map((g) => {
              const picked = sel?.kind === 'garment' && sel.id === g.id;
              const on = wardrobe.equipped[g.slot] === g.id;
              return (
                <button key={g.id} type="button" className={'wd-tile' + (picked ? ' picked' : '')} aria-pressed={picked} onClick={() => pick({ kind: 'garment', id: g.id })}>
                  <img src={g.thumbnail} alt="" draggable={false} loading="lazy" />
                  <strong>{g.name}</strong>
                  {shop ? <em>{money(g.price)}</em> : on && <em className="on">On</em>}
                </button>
              );
            })}
            {shownAcc.map((a) => {
              const picked = sel?.kind === 'acc' && sel.id === a.id;
              return (
                <button key={a.id} type="button" className={'wd-tile acc' + (picked ? ' picked' : '')} aria-pressed={picked} onClick={() => pick({ kind: 'acc', id: a.id })}>
                  <span className="wd-icon" aria-hidden>{a.icon}</span>
                  <strong>{a.name}</strong>
                  {accOn[a.id] && <em className="on">On</em>}
                </button>
              );
            })}
          </div>
          <div className="wd-cats" role="tablist" aria-orientation="vertical" aria-label="Category">
            {CATEGORIES.filter((c) => !(shop && c.id === 'acc')).map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} onClick={() => { setCat(c.id); setSel(null); setPaying(false); }}>{c.label}</button>
            ))}
          </div>
        </div>
        {message && <p className={'wd-msg ' + (message.ok ? 'ok' : 'err')} role="status">{message.text}</p>}
        <footer className="wd-foot">{footer}</footer>
      </section>
    </div>,
    document.body,
  );
}
