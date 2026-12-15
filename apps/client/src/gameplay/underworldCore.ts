import type { CareerPillar } from '@naija-life/shared';
import type { ThreatKind } from './armoryCore';

export type { ThreatKind };

/**
 * Underworld encounters (pure, testable): Scorpion's "Area Boy" shakedowns and the Chokehold Gang
 * kidnap ambush. The singleton in underworld.ts wires the economy, armory, crew, presidency and family.
 */
export type ShakedownChoice = 'pay' | 'intimidate' | 'call-security';
export type KidnapChoice = 'fight' | 'ransom' | 'crew-rescue';

export const SHAKEDOWN_FEE = 2_000;
export const KIDNAP_RANSOM = 10_000;
export const KIDNAP_BOUNTY = 5_000;
/** Natural triggers: only past these thresholds (kept high so normal play is calm). */
export const NATURAL_KIDNAP_CLOUT = 250;
export const NATURAL_THUG_HEAT = 50;

export const THREAT_LABELS: Record<Exclude<ThreatKind, 'none'>, { title: string; detail: string }> = {
  'thug-shakedown': {
    title: '⚠️ Area Boys Shakedown',
    detail: `Scorpion's boys surround your spot demanding ₦${SHAKEDOWN_FEE.toLocaleString()} "ground tax".`,
  },
  'kidnap-ambush': {
    title: '🚨 Kidnap Ambush — The Chokehold Gang',
    detail: 'A tinted minivan blocks your path. Masked men move in on a high-Clout target.',
  },
};

export interface UnderworldState {
  activeThreat: ThreatKind;
  encountersSurvived: number;
  totalPaid: number;
  log: string[];
}

type Result = { ok: true; message: string } | { ok: false; message: string };

export interface UnderworldEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  addHeat: (amount: number, reason?: string) => number;
  getClout: () => number;
  getHeat: () => number;
  getPillar: () => CareerPillar;
  isPresident: () => boolean;
  hasWeaponEquipped: () => boolean;
  crewCount: () => number;
  /** Family Dynasty protection: 0.5 with heirs, otherwise 1. */
  ransomMultiplier: () => number;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  random?: () => number;
}

const initial = (): UnderworldState => ({ activeThreat: 'none', encountersSurvived: 0, totalPaid: 0, log: [] });

export function createUnderworldStore(env: UnderworldEnv) {
  let state: UnderworldState = initial();
  const listeners = new Set<() => void>();
  const commit = (next: UnderworldState) => {
    state = next;
    listeners.forEach((l) => l());
  };
  const logged = (line: string) => [line, ...state.log].slice(0, 8);
  const survive = (line: string, paid = 0) =>
    commit({ activeThreat: 'none', encountersSurvived: state.encountersSurvived + 1, totalPaid: state.totalPaid + paid, log: logged(line) });

  const store = {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },

    triggerThreat(kind: Exclude<ThreatKind, 'none'>): Result {
      if (state.activeThreat !== 'none') return { ok: false, message: 'Resolve the current encounter first.' };
      commit({ ...state, activeThreat: kind, log: logged(THREAT_LABELS[kind].title) });
      return { ok: true, message: THREAT_LABELS[kind].detail };
    },

    /** Natural trigger roll (high Clout draws kidnappers; high Heat draws area boys). */
    maybeTriggerNaturally(chance = 0.2): ThreatKind {
      if (state.activeThreat !== 'none') return state.activeThreat;
      const roll = (env.random ?? Math.random)();
      if (roll >= chance) return 'none';
      if (env.getClout() >= NATURAL_KIDNAP_CLOUT) {
        store.triggerThreat('kidnap-ambush');
        return 'kidnap-ambush';
      }
      if (env.getHeat() >= NATURAL_THUG_HEAT) {
        store.triggerThreat('thug-shakedown');
        return 'thug-shakedown';
      }
      return 'none';
    },

    /** Cleared by a defensive shot (armory). */
    neutralize(by: string) {
      if (state.activeThreat === 'none') return;
      survive(`🔫 Threat neutralized (${by}).`);
    },

    resolveShakedown(choice: ShakedownChoice): Result {
      if (state.activeThreat !== 'thug-shakedown') return { ok: false, message: 'No shakedown in progress.' };
      if (choice === 'pay') {
        const pay = env.payFromWallet('area_boys', "Scorpion's Area Boys", 'Ground tax settlement', SHAKEDOWN_FEE);
        if (!pay.ok) return pay;
        env.addClout(10, 'Settled area boys');
        survive(`💵 Paid ₦${SHAKEDOWN_FEE.toLocaleString()} settlement (+10 ⭐).`, SHAKEDOWN_FEE);
        return { ok: true, message: 'You settled the ground tax. The boys hail you as "Chairman" (+10 ⭐).' };
      }
      if (choice === 'intimidate') {
        if (!env.hasWeaponEquipped()) return { ok: false, message: 'Equip a weapon to intimidate them.' };
        env.addClout(25, 'Intimidated area boys');
        env.addHeat(10, 'Brandished a weapon');
        survive('🔫 Drew weapon & intimidated the boys (+25 ⭐, +10 🔥).');
        return { ok: true, message: 'They scatter. Respect earned (+25 ⭐, +10 🔥).' };
      }
      if (!env.isPresident() && env.getPillar() !== 'security') {
        return { ok: false, message: 'Security / Cabinet escort is free only for the President or Security pillar.' };
      }
      survive('🚓 Security escort cleared the area.');
      return { ok: true, message: 'Your escort rolls in. The boys vanish.' };
    },

    resolveKidnap(choice: KidnapChoice): Result {
      if (state.activeThreat !== 'kidnap-ambush') return { ok: false, message: 'No kidnap ambush in progress.' };
      if (choice === 'fight') {
        if (!env.hasWeaponEquipped()) return { ok: false, message: 'You need an equipped weapon to fight off the ambush.' };
        const c = env.creditWallet('kidnap_bounty', 'DSS Bounty Desk', 'Chokehold Gang bounty', KIDNAP_BOUNTY);
        if (!c.ok) return c;
        env.addClout(50, 'Fought off kidnappers');
        env.postGist({
          tag: 'CRIME',
          headline: '💥 Kidnap Attempt FOILED in Abuja!',
          body: `The Chokehold Gang picked the wrong target. ₦${KIDNAP_BOUNTY.toLocaleString()} DSS bounty paid (+50 ⭐).`,
          cloutDelta: 50,
        });
        survive(`💥 Fought off the ambush (+50 ⭐, +₦${KIDNAP_BOUNTY.toLocaleString()}).`);
        return { ok: true, message: `Ambush repelled! +₦${KIDNAP_BOUNTY.toLocaleString()} bounty, +50 ⭐.` };
      }
      if (choice === 'ransom') {
        const amount = Math.round(KIDNAP_RANSOM * env.ransomMultiplier());
        const pay = env.payFromWallet('kidnap_ransom', 'The Chokehold Gang', 'Ransom transfer', amount);
        if (!pay.ok) return pay;
        survive(`💸 Paid ₦${amount.toLocaleString()} ransom.`, amount);
        return { ok: true, message: `Ransom of ₦${amount.toLocaleString()} sent. You were released safely.` };
      }
      if (env.crewCount() < 1) return { ok: false, message: 'Recruit a Crew member first (Jobs → My Crew).' };
      env.addClout(30, 'Crew rescue');
      survive('🤝 Crew rescue extraction (+30 ⭐).');
      return { ok: true, message: 'Your crew stormed in and extracted you (+30 ⭐).' };
    },

    snapshot(): UnderworldState {
      return JSON.parse(JSON.stringify(state)) as UnderworldState;
    },

    hydrate(saved: unknown) {
      const s = saved as Partial<UnderworldState> | null | undefined;
      if (!s || typeof s !== 'object') return;
      const t = s.activeThreat;
      commit({
        activeThreat: t === 'thug-shakedown' || t === 'kidnap-ambush' ? t : 'none',
        encountersSurvived: Number.isFinite(s.encountersSurvived) ? Number(s.encountersSurvived) : 0,
        totalPaid: Number.isFinite(s.totalPaid) ? Number(s.totalPaid) : 0,
        log: Array.isArray(s.log) ? s.log.filter((l) => typeof l === 'string').slice(0, 8) : [],
      });
    },

    reset() {
      commit(initial());
    },
  };
  return store;
}
