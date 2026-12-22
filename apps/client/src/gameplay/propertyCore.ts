/**
 * Buying property in the Estate app (pure; tests/geo/property.test.ts). Each listing is one real Wuse II building
 * (world/wuse2/modelSites.ts, kind 'property') and can be bought once. The wallet charge key is the listing's own
 * (`property:<listing id>`), so a repeated confirm, a retry or a second purchase id can never charge twice; if the
 * charge is already on record (a save made between the payment and the deed), the deed is written without paying again.
 */
export interface OwnedProperty {
  /** The listing (model site) id. */
  id: string;
  price: number;
  boughtAt: number;
}
export interface PropertyState {
  owned: OwnedProperty[];
}
export const EMPTY_PROPERTIES: PropertyState = { owned: [] };

export function isPropertyState(x: unknown): x is PropertyState {
  const s = x as PropertyState | null;
  return !!s && typeof s === 'object' && Array.isArray(s.owned)
    && s.owned.every((p) => !!p && typeof p.id === 'string' && Number.isFinite(p.price) && Number.isFinite(p.boughtAt));
}

export interface PropertyListing {
  id: string;
  label: string;
  price: number;
}

export interface PropertyEnv {
  listing(id: string): PropertyListing | null;
  owned(): OwnedProperty[];
  add(p: OwnedProperty): void;
  /** Charge once per key. */
  chargeOnce(key: string, amount: number, description: string): { ok: true } | { ok: false; message: string };
  now(): number;
}

export type PropertyResult = { ok: true; property: OwnedProperty; message: string; repeated: boolean } | { ok: false; message: string };

export const propertyChargeKey = (listingId: string) => `property:${listingId}`;

export function buyProperty(env: PropertyEnv, listingId: string): PropertyResult {
  const existing = env.owned().find((p) => p.id === listingId);
  const l = env.listing(listingId);
  if (existing) return { ok: true, property: existing, message: `${l?.label ?? 'This property'} is already yours.`, repeated: true };
  if (!l || !Number.isInteger(l.price) || l.price <= 0) return { ok: false, message: 'This property is not for sale.' };
  const r = env.chargeOnce(propertyChargeKey(listingId), l.price, `Property purchase: ${l.label}`);
  if (!r.ok) return { ok: false, message: r.message };
  const property: OwnedProperty = { id: listingId, price: l.price, boughtAt: env.now() };
  env.add(property);
  return { ok: true, property, message: `You bought the ${l.label} for ₦${l.price.toLocaleString()}. It is yours: walk to its door to go in.`, repeated: false };
}
