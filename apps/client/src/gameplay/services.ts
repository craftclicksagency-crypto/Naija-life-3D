import { placeById, type ServiceHandler, type ServiceKind, type ServiceMenu, type ServiceOutcome } from '@naija-life/shared';
import { SHOP_CATALOGUE, economy, findItem } from './demoEconomy';

/**
 * Service handlers for places (interaction framework, packages/shared/src/services.ts). Every
 * handler uses the shared gameplay stores (wallet, inventory, travel): no duplicated state.
 * Level 2 today: shopping, food, banking. Others declare the interface only. Local transport (the
 * taxi rank) is coming soon: moving around Abuja is the phone's Locations app (free), interstate
 * travel the Travel app.
 */
const name = (placeId: string) => placeById(placeId)?.name ?? 'Place';
const priced = (ids: string[]) => ids.map((id) => findItem(id)).filter(Boolean).map((i) => ({ id: `buy:${i!.id}`, label: i!.name, price: i!.price, itemId: i!.id }));

/** What each generic vendor sells (existing catalogue items only). */
const STOCK: Record<string, string[]> = {
  'w2-kiosk': ['water', 'zobo', 'chapman', 'puff_puff', 'meat_pie'],
  'w2-suya': ['suya_wrap', 'water', 'zobo'],
};
const buy = (placeId: string, actionId: string): ServiceOutcome => {
  const itemId = actionId.replace(/^buy:/, '');
  const r = economy.servicePurchase(placeId, name(placeId), { [itemId]: 1 }, STOCK[placeId] ?? []);
  return r.ok ? { ok: true, message: `Bought ${r.value.lines[0].itemName} for ₦${r.value.total.toLocaleString()}. Balance ₦${r.value.balanceAfter.toLocaleString()}.` } : { ok: false, message: r.message };
};

const notYet = (kind: ServiceKind, title: string): ServiceHandler => ({
  kind,
  menu: () => ({ kind, title, available: false, actions: [], note: 'Opening soon.' }),
  run: () => ({ ok: false, message: 'Not available yet.' }),
});

export const SERVICE_HANDLERS: Record<ServiceKind, ServiceHandler> = {
  shopping: { kind: 'shopping', menu: (p) => ({ kind: 'shopping', title: 'Buy', available: true, actions: priced(STOCK[p] ?? []) }), run: buy },
  food: { kind: 'food', menu: (p) => ({ kind: 'food', title: 'Order', available: true, actions: priced(STOCK[p] ?? []) }), run: buy },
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
  healthcare: notYet('healthcare', 'Pharmacy'),
  hotel: notYet('hotel', 'Hotel'),
  recreation: notYet('recreation', 'Recreation'),
  employment: notYet('employment', 'Jobs'),
  industrial: notYet('industrial', 'Industrial work'),
};

export function placeMenus(placeId: string): ServiceMenu[] {
  return (placeById(placeId)?.services ?? []).map((k) => SERVICE_HANDLERS[k].menu(placeId));
}
export function runService(placeId: string, kind: ServiceKind, actionId: string): ServiceOutcome {
  const p = placeById(placeId);
  if (!p || !p.services.includes(kind)) return { ok: false, message: 'Not offered here.' };
  return SERVICE_HANDLERS[kind].run(placeId, actionId);
}
export const SHOP_ITEMS = SHOP_CATALOGUE;
