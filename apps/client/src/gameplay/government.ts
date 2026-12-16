import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import {
  EFCC_SEIZURE_AMOUNT,
  PRESIDENT_TITLE,
  RALLY_COST,
  TREASURY_ALLOCATION,
  createGovernmentStore,
  type CabinetMember,
  type CabinetRoleId,
  type GovernmentState,
} from './governmentCore';

export type { CabinetMember, CabinetRoleId, GovernmentState };
export { EFCC_SEIZURE_AMOUNT, PRESIDENT_TITLE, RALLY_COST, TREASURY_ALLOCATION };

export const government = createGovernmentStore({
  payFromWallet: (vendorId, vendorName, description, amount) => {
    const r = economy.payForService(vendorId, vendorName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  creditWallet: (sourceId, sourceName, description, amount) => {
    const r = economy.creditEarnings(sourceId, sourceName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  addClout: (amount, reason) => economy.addClout(amount, reason),
  getClout: () => economy.get().clout,
  getPillar: () => economy.get().pillar,
  setPillar: (pillar) => economy.setPillar(pillar),
  setHeatZero: () => {
    const cur = economy.get().streetHeat;
    if (cur > 0) economy.addHeat(-cur, 'Presidential / Capital Integrity Taskforce order');
  },
  postGist: (input) => economy.postGist(input),
});

export function useGovernment(): GovernmentState {
  return useSyncExternalStore(government.subscribe, government.get, government.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __government: typeof government }).__government = government;
}

