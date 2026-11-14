import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';

import {
  COMPANIONS,
  WEDDING_COST,
  companionById,
  createRomanceStore,
  type CompanionId,
  type CompanionSpec,
  type RomanceState,
} from './romanceCore';

export type { CompanionId, CompanionSpec, RomanceState };
export { COMPANIONS, WEDDING_COST, companionById };

export const romance = createRomanceStore({
  payFromWallet: (vendorId, vendorName, description, amount) => {
    const r = economy.payForService(vendorId, vendorName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  addClout: (amount, reason) => economy.addClout(amount, reason),
  getClout: () => economy.get().clout,
  postGist: (input) => economy.postGist(input),
});

export function useRomance(): RomanceState {
  return useSyncExternalStore(romance.subscribe, romance.get, romance.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __romance: typeof romance }).__romance = romance;
}

