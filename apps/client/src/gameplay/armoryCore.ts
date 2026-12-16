import type { CareerPillar } from '@naija-life/shared';

/**
 * Weapons & Armory (pure, testable): licensed protection firearms vs. black-market crime weapons.
 * No React / Three / Web Audio here; the singleton in armory.ts wires the economy, sound and the
 * underworld threat bridge.
 */
export type WeaponId = 'none' | 'licensed-pistol' | 'tactical-carbine' | 'blackmarket-glock' | 'street-ak';
export type OwnedWeaponId = Exclude<WeaponId, 'none'>;
export type WeaponMode = 'protection' | 'crime';
export type ThreatKind = 'none' | 'thug-shakedown' | 'kidnap-ambush';
export type RobberyKind = 'street-robbery' | 'atm-skim' | 'hijack';

export interface WeaponSpec {
  id: OwnedWeaponId;
  name: string;
  description: string;
  price: number;
  /** A firearm license is needed (the carbine also accepts the President or Security pillar). */
  requiresLicense: boolean;
  illicit: boolean;
  /** Street Heat when used in crime (defensive use is +0). */
  heatOnCrime: number;
  heatOnDefense: 0;
  /** 3D mesh used in the right hand. */
  meshKind: 'pistol' | 'rifle';
}

export const WEAPONS: Record<OwnedWeaponId, WeaponSpec> = {
  'licensed-pistol': {
    id: 'licensed-pistol',
    name: 'Licensed Security Sidearm',
    description: 'Licensed sidearm, legal for self-defense & VIP protection.',
    price: 12_000,
    requiresLicense: true,
    illicit: false,
    heatOnCrime: 20,
    heatOnDefense: 0,
    meshKind: 'pistol',
  },
  'tactical-carbine': {
    id: 'tactical-carbine',
    name: 'Tactical Escort Carbine',
    description: 'Escort carbine for licensed holders, the President and the Security pillar.',
    price: 28_000,
    requiresLicense: true,
    illicit: false,
    heatOnCrime: 20,
    heatOnDefense: 0,
    meshKind: 'rifle',
  },
  'blackmarket-glock': {
    id: 'blackmarket-glock',
    name: 'Unregistered Street Pistol',
    description: 'Unregistered black-market pistol. Carrying it draws Street Heat.',
    price: 8_500,
    requiresLicense: false,
    illicit: true,
    heatOnCrime: 15,
    heatOnDefense: 0,
    meshKind: 'pistol',
  },
  'street-ak': {
    id: 'street-ak',
    name: 'Unregistered Automatic Rifle',
    description: 'Unregistered rifle traced to the underworld. Carrying it draws Street Heat.',
    price: 24_000,
    requiresLicense: false,
    illicit: true,
    heatOnCrime: 25,
    heatOnDefense: 0,
    meshKind: 'rifle',
  },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as OwnedWeaponId[];

export const FIREARM_LICENSE_COST = 5_000;
export const LICENSE_MAX_HEAT = 40;
export const LICENSE_CLOUT = 15;
export const DEFENSE_CLOUT = 20;
export const ROBBERY_HEAT = 20;
/** A hold-up is a story event with consequences, never income: the victim raises the alarm, nothing is taken. */
export const HOLDUP_CLOUT_LOSS = 15;

export const ROBBERY_LABELS: Record<RobberyKind, string> = {
  'street-robbery': 'Attempted Hold-Up',
  'atm-skim': 'ATM Skim',
  hijack: 'Car Hijack',
};

export interface ArmoryState {
  hasFirearmLicense: boolean;
  ownedWeapons: OwnedWeaponId[];
  equippedWeapon: WeaponId;
  mode: WeaponMode;
  shotsFired: number;
  /** Increments on every shot (drives the muzzle flash). */
  lastShotSeq: number;
  robberies: number;
}

type Result = { ok: true } | { ok: false; message: string };

export interface ArmoryEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => Result;
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => Result;
  addClout: (amount: number, reason?: string) => number;
  addHeat: (amount: number, reason?: string) => number;
  getHeat: () => number;
  getPillar: () => CareerPillar;
  isPresident: () => boolean;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  playGunshot?: (weapon: OwnedWeaponId) => void;
  getActiveThreat: () => ThreatKind;
  neutralizeThreat: (weapon: OwnedWeaponId) => void;
  /** Unused since hold-ups stopped paying random takings; kept so existing callers still type-check. */
  random?: () => number;
}

export type FireOutcome = 'defended' | 'robbery' | 'warning-shot';

function initialArmoryState(): ArmoryState {
  return {
    hasFirearmLicense: false,
    ownedWeapons: [],
    equippedWeapon: 'none',
    mode: 'protection',
    shotsFired: 0,
    lastShotSeq: 0,
    robberies: 0,
  };
}

const isWeaponId = (v: unknown): v is OwnedWeaponId => typeof v === 'string' && v in WEAPONS;

export function createArmoryStore(env: ArmoryEnv) {
  let state: ArmoryState = initialArmoryState();
  const listeners = new Set<() => void>();
  const commit = (next: ArmoryState) => {
    state = next;
    listeners.forEach((l) => l());
  };

  const canCarry = (spec: WeaponSpec): boolean => {
    if (!spec.requiresLicense) return true;
    if (state.hasFirearmLicense) return true;
    return spec.id === 'tactical-carbine' && (env.isPresident() || env.getPillar() === 'security');
  };

  const store = {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },

    buyFirearmLicense(): Result {
      if (state.hasFirearmLicense) return { ok: false, message: 'You already hold a Federal Firearm License.' };
      if (env.getHeat() >= LICENSE_MAX_HEAT && !env.isPresident()) {
        return { ok: false, message: `Street Heat too high (${env.getHeat()}%). Must be under ${LICENSE_MAX_HEAT}% to pass the police background check.` };
      }
      const pay = env.payFromWallet('firearm_license', 'Firearms Licensing Office', 'Federal Firearm License', FIREARM_LICENSE_COST);
      if (!pay.ok) return pay;
      env.addClout(LICENSE_CLOUT, 'Firearm License');
      commit({ ...state, hasFirearmLicense: true });
      return { ok: true };
    },

    buyWeapon(id: OwnedWeaponId): Result {
      const spec = WEAPONS[id];
      if (!spec) return { ok: false, message: 'Unknown weapon.' };
      if (state.ownedWeapons.includes(id)) {
        commit({ ...state, equippedWeapon: id });
        return { ok: true };
      }
      if (!canCarry(spec)) {
        return {
          ok: false,
          message: id === 'tactical-carbine'
            ? 'The Tactical Carbine needs a Firearm License, the Presidency or the Security pillar.'
            : `${spec.name} requires a Firearm License (₦${FIREARM_LICENSE_COST.toLocaleString()}).`,
        };
      }
      const pay = env.payFromWallet(
        spec.illicit ? 'black_market' : 'licensed_armory',
        spec.illicit ? 'Black-Market Dealer' : 'Licensed Armory (Garki)',
        spec.name,
        spec.price,
      );
      if (!pay.ok) return pay;
      commit({ ...state, ownedWeapons: [...state.ownedWeapons, id], equippedWeapon: id });
      return { ok: true };
    },

    equipWeapon(id: WeaponId): Result {
      if (id !== 'none' && !state.ownedWeapons.includes(id)) return { ok: false, message: 'You do not own that weapon.' };
      commit({ ...state, equippedWeapon: id });
      return { ok: true };
    },

    setMode(mode: WeaponMode) {
      commit({ ...state, mode });
    },

    /** Consequences only: no money changes hands. Heat rises, Clout falls, and the news reports it. */
    executeRobberyAction(kind: RobberyKind = 'street-robbery'): { ok: true; amount: 0; heat: number; cloutLost: number } | { ok: false; message: string } {
      const id = state.equippedWeapon;
      if (id === 'none') return { ok: false, message: 'Equip a weapon first.' };
      const spec = WEAPONS[id];
      const heatGain = Math.max(ROBBERY_HEAT, spec.heatOnCrime);
      const heat = env.addHeat(heatGain, ROBBERY_LABELS[kind]);
      env.addClout(-HOLDUP_CLOUT_LOSS, ROBBERY_LABELS[kind]);
      env.postGist({
        tag: 'CRIME',
        headline: `🚨 ${ROBBERY_LABELS[kind]} foiled in Abuja`,
        body: `The victim raised the alarm and the attacker fled empty-handed. Neighbours are watching for anyone carrying a ${spec.illicit ? 'unregistered' : 'registered'} weapon (+${heatGain} 🔥 Heat).`,
      });
      commit({ ...state, robberies: state.robberies + 1 });
      return { ok: true, amount: 0, heat, cloutLost: HOLDUP_CLOUT_LOSS };
    },

    fireEquippedWeapon(): { ok: true; outcome: FireOutcome; amount?: number } | { ok: false; message: string } {
      const id = state.equippedWeapon;
      if (id === 'none') return { ok: false, message: 'No weapon equipped.' };
      const spec = WEAPONS[id];
      env.playGunshot?.(id);
      commit({ ...state, shotsFired: state.shotsFired + 1, lastShotSeq: state.lastShotSeq + 1 });

      const threat = env.getActiveThreat();
      if (threat !== 'none' && (state.mode === 'protection' || !spec.illicit)) {
        env.neutralizeThreat(id);
        env.addClout(DEFENSE_CLOUT, 'Defended against street threat');
        return { ok: true, outcome: 'defended' };
      }
      if (spec.illicit || state.mode === 'crime') {
        const r = store.executeRobberyAction('street-robbery');
        if (!r.ok) return r;
        return { ok: true, outcome: 'robbery', amount: 0 };
      }
      return { ok: true, outcome: 'warning-shot' };
    },

    snapshot(): ArmoryState {
      return JSON.parse(JSON.stringify(state)) as ArmoryState;
    },

    hydrate(saved: unknown) {
      const s = saved as Partial<ArmoryState> | null | undefined;
      if (!s || typeof s !== 'object') return;
      const owned = Array.isArray(s.ownedWeapons) ? s.ownedWeapons.filter(isWeaponId) : [];
      const eq = s.equippedWeapon && s.equippedWeapon !== 'none' && owned.includes(s.equippedWeapon as OwnedWeaponId) ? s.equippedWeapon : 'none';
      commit({
        hasFirearmLicense: Boolean(s.hasFirearmLicense),
        ownedWeapons: owned,
        equippedWeapon: eq,
        mode: s.mode === 'crime' ? 'crime' : 'protection',
        shotsFired: Number.isFinite(s.shotsFired) ? Number(s.shotsFired) : 0,
        lastShotSeq: 0,
        robberies: Number.isFinite(s.robberies) ? Number(s.robberies) : 0,
      });
    },

    reset() {
      commit(initialArmoryState());
    },
  };
  return store;
}

