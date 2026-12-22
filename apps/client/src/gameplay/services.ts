import { placeById, type ServiceHandler, type ServiceKind, type ServiceMenu, type ServiceOutcome } from '@naija-life/shared';
import { SHOP_CATALOGUE, economy, findItem } from './demoEconomy';
import { SITE_SERVICES, modelSiteById, siteLabel } from '../world/wuse2/modelSites';

/**
 * Service handlers for places (interaction framework, packages/shared/src/services.ts). Every
 * handler uses the shared gameplay stores (wallet, inventory, travel): no duplicated state.
 * Level 2 today: shopping, food, banking. Others declare the interface only. Local transport (the
 * taxi rank) is coming soon: moving around Abuja is the phone's Locations app (free), interstate
 * travel the Travel app.
 */
/**
 * Abuja Estate's shops and clinics (fictional, world/buildings/estateAdditions.ts): their counters open this
 * same service menu. They are not in the shared places registry, which holds real-world and Wuse II places.
 */
const ESTATE_SERVICE_PLACES: Record<string, { name: string; services: ServiceKind[] }> = {
  'estate-supermarket': { name: 'Estate Supermarket', services: ['shopping'] },
  'estate-market': { name: 'Corner Market', services: ['shopping'] },
  'estate-store': { name: 'Estate Mini Mart', services: ['shopping'] },
  'estate-clinic': { name: 'Estate Clinic', services: ['healthcare'] },
  'estate-hospital': { name: 'Estate General Hospital', services: ['healthcare'] },
  // copies of the same buildings in Wuse II, on real OSM footprints (world/wuse2/wuse2CopyPlan.ts): generic, unnamed
  'w2-supermarket': { name: 'Supermarket', services: ['shopping'] },
  'w2-market': { name: 'Grocery market', services: ['shopping'] },
  'w2-clinic': { name: 'Clinic pharmacy', services: ['healthcare'] },
};
/** A place that offers services: the shared registry first, then the Estate's own. */
export function servicePlace(placeId: string): { name: string | null; services: readonly ServiceKind[] } | null {
  return placeById(placeId) ?? ESTATE_SERVICE_PLACES[placeId] ?? siteService(placeId);
}
/** Wuse II's banks, hotels, clubs, market and corner shops on real OSM buildings (world/wuse2/modelSites.ts). */
function siteService(placeId: string): { name: string; services: ServiceKind[] } | null {
  const s = modelSiteById(placeId);
  return s ? { name: siteLabel(s), services: SITE_SERVICES[s.kind] } : null;
}
const name = (placeId: string) => servicePlace(placeId)?.name ?? 'Place';
const priced = (ids: string[]) => ids.map((id) => findItem(id)).filter(Boolean).map((i) => ({ id: `buy:${i!.id}`, label: i!.name, price: i!.price, itemId: i!.id }));

/** What each generic vendor sells (existing catalogue items only). */
const STOCK: Record<string, string[]> = {
  'w2-kiosk': ['water', 'zobo', 'chapman', 'puff_puff', 'meat_pie'],
  'w2-suya': ['suya_wrap', 'water', 'zobo'],
  'estate-supermarket': ['bread', 'noodles', 'garri', 'biscuits', 'plantain_chips', 'malt', 'yoghurt', 'water', 'zobo', 'chapman'],
  'estate-market': ['garri', 'plantain_chips', 'puff_puff', 'meat_pie', 'water', 'zobo'],
  'estate-store': ['biscuits', 'noodles', 'malt', 'water', 'chapman'],
  'estate-clinic': ['paracetamol', 'ors', 'first_aid'],
  'estate-hospital': ['paracetamol', 'ors', 'first_aid', 'antimalarial'],
  'w2-supermarket': ['bread', 'noodles', 'garri', 'biscuits', 'plantain_chips', 'malt', 'yoghurt', 'water', 'zobo', 'chapman'],
  'w2-market': ['garri', 'plantain_chips', 'puff_puff', 'meat_pie', 'water', 'zobo'],
  'w2-clinic': ['paracetamol', 'ors', 'first_aid'],
};
/** A place's stock: its own list, or (Wuse II's corner shops and market, modelSites.ts) the list of the same kind of shop. */
const SITE_STOCK: Record<string, string | undefined> = { shop: 'estate-store', market: 'w2-market' };
const stockOf = (p: string): string[] => STOCK[p] ?? STOCK[SITE_STOCK[modelSiteById(p)?.kind ?? ''] ?? ''] ?? [];
const buy = (placeId: string, actionId: string): ServiceOutcome => {
  const itemId = actionId.replace(/^buy:/, '');
  const r = economy.servicePurchase(placeId, name(placeId), { [itemId]: 1 }, stockOf(placeId));
  return r.ok ? { ok: true, message: `Bought ${r.value.lines[0].itemName} for ₦${r.value.total.toLocaleString()}. Balance ₦${r.value.balanceAfter.toLocaleString()}.` } : { ok: false, message: r.message };
};

const notYet = (kind: ServiceKind, title: string): ServiceHandler => ({
  kind,
  menu: () => ({ kind, title, available: false, actions: [], note: 'Opening soon.' }),
  run: () => ({ ok: false, message: 'Not available yet.' }),
});

export const SERVICE_HANDLERS: Record<ServiceKind, ServiceHandler> = {
  shopping: { kind: 'shopping', menu: (p) => ({ kind: 'shopping', title: 'Buy', available: true, actions: priced(stockOf(p)) }), run: buy },
  food: { kind: 'food', menu: (p) => ({ kind: 'food', title: 'Order', available: true, actions: priced(stockOf(p)) }), run: buy },
  banking: {
    kind: 'banking',
    menu: () => ({ kind: 'banking', title: 'ATM', available: true, actions: [{ id: 'balance', label: 'Check balance' }, { id: 'statement', label: 'Mini statement' }] }),
    run: (_p, a) => {
      const s = economy.get();
      if (a === 'balance') return { ok: true, message: `Balance: ₦${s.balance.toLocaleString()}` };
      const last = s.transactions.slice(0, 3).map((t) => `${t.senderId === 'self' ? '−' : '+'}₦${t.amount.toLocaleString()} ${t.description}`);
      return { ok: true, message: last.length ? last.join(' · ') : 'No transactions yet.' };
    },
  },
  transport: {
    kind: 'transport',
    menu: () => ({ kind: 'transport', title: 'Local transport', available: false, actions: [], note: 'Taxis, buses and keke are coming soon. To get around Abuja, use 📍 Locations on your phone.' }),
    run: () => ({ ok: false, message: 'Local transport is coming soon.' }),
  },
  // Places with medicine in STOCK sell it (the Estate clinic and hospital); the rest open later.
  healthcare: {
    kind: 'healthcare',
    menu: (p) => (STOCK[p]?.length ? { kind: 'healthcare', title: 'Pharmacy', available: true, actions: priced(STOCK[p]) } : notYet('healthcare', 'Pharmacy').menu(p)),
    run: (p, a) => (STOCK[p]?.length ? buy(p, a) : { ok: false, message: 'Not available yet.' }),
  },
  hotel: notYet('hotel', 'Hotel'),
  recreation: notYet('recreation', 'Recreation'),
  employment: notYet('employment', 'Jobs'),
  industrial: notYet('industrial', 'Industrial work'),
};

export function placeMenus(placeId: string): ServiceMenu[] {
  return (servicePlace(placeId)?.services ?? []).map((k) => SERVICE_HANDLERS[k].menu(placeId));
}
export function runService(placeId: string, kind: ServiceKind, actionId: string): ServiceOutcome {
  const p = servicePlace(placeId);
  if (!p || !p.services.includes(kind)) return { ok: false, message: 'Not offered here.' };
  return SERVICE_HANDLERS[kind].run(placeId, actionId);
}
export const SHOP_ITEMS = SHOP_CATALOGUE;
