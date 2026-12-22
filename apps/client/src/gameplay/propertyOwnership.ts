import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { buyProperty, EMPTY_PROPERTIES, isPropertyState, type PropertyResult, type PropertyState } from './propertyCore';
import { MODEL_SITES, modelSiteById, type ModelSite } from '../world/wuse2/modelSites';

/**
 * The player's property (saved with the game, SaveV1.properties) and the Estate app's listings: the owner's buildings on
 * real Wuse II plots (modelSites.ts, kind 'property'). Bought once with the wallet; an owned property can be entered.
 */
let state: PropertyState = EMPTY_PROPERTIES;
const listeners = new Set<() => void>();
const commit = (s: PropertyState) => { state = s; listeners.forEach((l) => l()); };

/** Listings: only those whose model the game can draw on this build. */
export const propertyListings = (): ModelSite[] => MODEL_SITES.filter((s) => s.kind === 'property' && s.property && s.model);

export const properties = {
  get: () => state,
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
  snapshot: (): PropertyState => JSON.parse(JSON.stringify(state)),
  /** Restore from a save; anything invalid leaves nothing owned (never a guessed deed). */
  hydrate(saved: unknown) { commit(isPropertyState(saved) ? JSON.parse(JSON.stringify(saved)) : EMPTY_PROPERTIES); },
  reset() { commit(EMPTY_PROPERTIES); },
  owns: (siteId: string) => state.owned.some((p) => p.id === siteId),
  buy(siteId: string): PropertyResult {
    const r = buyProperty({
      listing: (id) => { const s = modelSiteById(id); return s?.kind === 'property' && s.property ? { id, label: s.property.label, price: s.property.price } : null; },
      owned: () => state.owned,
      add: (p) => commit({ owned: [...state.owned.filter((x) => x.id !== p.id), p] }),
      chargeOnce: (key, amount, description) => { const c = economy.chargeOnce(key, 'estate_agent', 'Estate agent', description, amount); return c.ok ? { ok: true } : { ok: false, message: c.message }; },
      now: () => Date.now(),
    }, siteId);
    if (r.ok && !r.repeated) economy.addClout(80, `Bought property: ${modelSiteById(siteId)?.property?.label ?? siteId}`);
    return r;
  },
};
/** The listing the Estate app opens on (set by a property's "For sale" door; read once). */
let focus: string | null = null;
export const estateFocus = { set: (id: string) => { focus = id; }, take: () => { const f = focus; focus = null; return f; } };

export const useProperties = () => useSyncExternalStore(properties.subscribe, properties.get, properties.get);

if (import.meta.env?.DEV) (window as unknown as { __properties: unknown }).__properties = properties;
