import { useSyncExternalStore } from 'react';
import { economy } from './demoEconomy';
import { government } from './government';
import { audio } from '../engine/audio/audio';
import {
  FIREARM_LICENSE_COST,
  ROBBERY_LABELS,
  WEAPONS,
  WEAPON_IDS,
  createArmoryStore,
  type ArmoryState,
  type OwnedWeaponId,
  type RobberyKind,
  type ThreatKind,
  type WeaponId,
  type WeaponMode,
  type WeaponSpec,
} from './armoryCore';

export type { ArmoryState, OwnedWeaponId, RobberyKind, ThreatKind, WeaponId, WeaponMode, WeaponSpec };
export { FIREARM_LICENSE_COST, ROBBERY_LABELS, WEAPONS, WEAPON_IDS };

/** Synthesised gunshot: a sharp filtered noise crack over a low thump (rifles longer and deeper). */
export function playGunshot(weapon: OwnedWeaponId) {
  const a = audio();
  if (!a) return;
  try {
    const { ctx, out } = a;
    const now = ctx.currentTime;
    const rifle = WEAPONS[weapon].meshKind === 'rifle';
    const len = rifle ? 0.32 : 0.2;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, rifle ? 2.2 : 3);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = rifle ? 1400 : 2000;
    bp.Q.value = 0.7;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + len);
    noise.connect(bp).connect(ng).connect(out);
    noise.start(now);
    noise.stop(now + len);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(rifle ? 120 : 160, now);
    thump.frequency.exponentialRampToValueAtTime(40, now + 0.15);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.45, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(tg).connect(out);
    thump.start(now);
    thump.stop(now + 0.2);
  } catch {
    /* Web Audio unavailable */
  }
}

/** Late-bound link to the underworld store (avoids a circular import). */
let threatBridge: { get: () => ThreatKind; neutralize: (weapon: OwnedWeaponId) => void } = {
  get: () => 'none',
  neutralize: () => undefined,
};
export function bindArmoryThreatBridge(b: typeof threatBridge) {
  threatBridge = b;
}

export const armory = createArmoryStore({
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
  getHeat: () => economy.get().streetHeat,
  getPillar: () => economy.get().pillar,
  isPresident: () => government.get().isPresident,
  postGist: (input) => economy.postGist(input),
  playGunshot,
  getActiveThreat: () => threatBridge.get(),
  neutralizeThreat: (w) => threatBridge.neutralize(w),
});

export function useArmory(): ArmoryState {
  return useSyncExternalStore(armory.subscribe, armory.get, armory.get);
}

if (import.meta.env.DEV) {
  (window as unknown as { __armory: typeof armory }).__armory = armory;
}

