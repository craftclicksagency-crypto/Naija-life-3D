import { WardrobeScreen, type Wearer } from '../../wardrobe/WardrobeScreen';

/**
 * Phone apps "Wardrobe" and "Clothes Shop": both open the full-screen wardrobe (roadmap §10.2),
 * in the wardrobe or the shop. Closing it returns to the phone's home screen.
 */
export function WardrobeApp({ startInShop = false, wearer, onClose }: { startInShop?: boolean; wearer?: Wearer; onClose: () => void }) {
  if (!wearer) return <p>Your character is still loading. Try again in a moment.</p>;
  return <WardrobeScreen wearer={wearer} startInShop={startInShop} onClose={onClose} />;
}
