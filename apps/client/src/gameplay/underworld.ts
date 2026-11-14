import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { government } from './government';
import { missions } from './missions';
import { armory, bindArmoryThreatBridge } from './armory';
import { romance } from './romance';
import {
  KIDNAP_BOUNTY,
  KIDNAP_RANSOM,
  SHAKEDOWN_FEE,
  THREAT_LABELS,
  createUnderworldStore,
  type KidnapChoice,
  type ShakedownChoice,
  type ThreatKind,
  type UnderworldState,
} from './underworldCore';

export type { KidnapChoice, ShakedownChoice, ThreatKind, UnderworldState };
export { KIDNAP_BOUNTY, KIDNAP_RANSOM, SHAKEDOWN_FEE, THREAT_LABELS };

/**
 * Street threats: Area Boy shakedowns and kidnap ambushes. Triggered on demand from the
 * Life & Armory app, or naturally (rarely) once Clout or Street Heat climbs high.
 */
export const underworld = createUnderworldStore({
  payFromWallet: (vendorId, vendorName, description, amount) => {
    const r = economy.payForService(vendorId, vendorName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  creditWallet: (sourceId, sourceName, description, amount) => {
    const r = economy.creditEarnings(sourceId, sourceName, description, amount);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  },
  addClout: (amount, reason) => economy.addClout(amount, reason),
  addHeat: (amount, reason) => economy.addHeat(amount, reason),
  getClout: () => economy.get().clout,
  getHeat: () => economy.get().streetHeat,
  getPillar: () => economy.get().pillar,
  isPresident: () => government.get().isPresident,
  hasWeaponEquipped: () => armory.get().equippedWeapon !== 'none',
  crewCount: () => missions.get().crew.members.length,
  ransomMultiplier: () => romance.familyProtectionMultiplier(),
  postGist: (input) => economy.postGist(input),
});

bindArmoryThreatBridge({
  get: () => underworld.get().activeThreat,
  neutralize: (w) => underworld.neutralize(w),
});

/** Natural encounters: one roll every 3 minutes (only past high Clout / Heat thresholds). */
const NATURAL_INTERVAL_MS = 180_000;
if (typeof window !== 'undefined') {
  window.setInterval(() => underworld.maybeTriggerNaturally(0.2), NATURAL_INTERVAL_MS);
}

export function useUnderworld(): UnderworldState {
  return useSyncExternalStore(underworld.subscribe, underworld.get, underworld.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __underworld: typeof underworld }).__underworld = underworld;
}

