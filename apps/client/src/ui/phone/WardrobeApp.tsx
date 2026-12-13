import { useRef, useState } from 'react';
import { economy, useEconomy } from '../../gameplay/demoEconomy';
import { findOutfit, outfitsForSale, type ClothingSlot, type StoreGarment } from '../../wardrobe/catalogue';
import { OutfitCard } from '../../wardrobe/OutfitCard';

const money = (value: number) => '\u20a6' + value.toLocaleString('en-NG');

export function WardrobeApp({ startInShop = false }: {startInShop?: boolean}) {
  const { wardrobe, balance } = useEconomy();
  const [shop, setShop] = useState(startInShop);
  const [slot, setSlot] = useState<ClothingSlot>('top');
  const [confirm, setConfirm] = useState<string>();
  const [message, setMessage] = useState('');
  const buying = useRef(false);
  const item = confirm ? findOutfit(confirm) : undefined;
  const equipped = wardrobe.equipped[slot];
  const items = outfitsForSale(wardrobe.bodyTypeId)
    .filter(o => o.slot === slot && (shop ? !wardrobe.owned.includes(o.id) : wardrobe.owned.includes(o.id)))
    .sort((a,b) => Number(b.id === equipped) - Number(a.id === equipped));

  function select(garment: StoreGarment) {
    setMessage('');
    if (shop) {
      setConfirm(garment.id);
      return;
    }
    const result = economy.selectOutfit(garment.id);
    setMessage(result.ok ? 'Now wearing ' + garment.name : result.message);
  }

  function buy() {
    if (!item || buying.current) return;
    buying.current = true;
    try {
      const result = economy.buyOutfit(item.id);
      setMessage(result.ok ? item.name + ' added to My wardrobe.' : result.message);
      if (result.ok) setConfirm(undefined);
    } finally {
      buying.current = false;
    }
  }

  return <div className="wardrobe-app">
    <h3>{shop ? 'Wuse Threads' : 'My wardrobe'} &middot; {money(balance)}</h3>
    <div className="wardrobe-tabs">
      {['My clothes', 'Shop'].map((label, i) => <button key={label} aria-pressed={shop === !!i} className={shop === !!i ? 'active' : ''}
        onClick={() => { setShop(!!i); setConfirm(undefined); setMessage(''); }}>{label}</button>)}
    </div>
    {message && <p role="status">{message}</p>}
    {item ? <>
      <OutfitCard outfit={item} tag={money(item.price)} />
      <p>{item.price > balance ? 'You need ' + money(item.price - balance) + ' more.' : 'Balance after purchase ' + money(balance - item.price)}</p>
      <button className="btn-primary wardrobe-btn" disabled={balance < item.price} onClick={buy}>Buy garment</button>
      <button className="btn-secondary wardrobe-btn" onClick={() => setConfirm(undefined)}>Back to shop</button>
    </> : <>
      <div className="wardrobe-tabs" aria-label="Clothing type">
        {(['top','bottom'] as const).map(type => <button key={type} aria-pressed={slot===type} className={slot===type?'active':''}
          onClick={() => { setSlot(type); setMessage(''); }}>{type==='top'?'Tops':'Bottoms'}</button>)}
      </div>
      {!shop && <button className="btn-secondary wardrobe-btn" disabled={!equipped} onClick={() => {
        economy.removeGarment(slot);
        setMessage('Original ' + slot + ' restored.');
      }}>{equipped ? 'Restore original ' + slot : 'Wearing original ' + slot}</button>}
      {!items.length && <p>{shop ? 'You own all items in this category.' : 'Buy clothes in Shop and they’ll appear here.'}</p>}
      {items.map(garment => <OutfitCard key={garment.id} outfit={garment} selected={garment.id===equipped}
        tag={shop ? money(garment.price) : garment.id===equipped ? 'Wearing' : 'Wear'} onSelect={() => select(garment)} />)}
    </>}
  </div>;
}
