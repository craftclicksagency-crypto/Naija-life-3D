/**
 * Nightlife companions, bedroom intimacy (fade-to-black, stats only), marriage, Owambe wedding and
 * Family Dynasty (pure, testable). The singleton in romance.ts wires the economy.
 */
export type CompanionId = 'chioma' | 'zainab' | 'amaka' | 'tomi';

export interface CompanionSpec {
  id: CompanionId;
  name: string;
  title: string;
  cloutRequired: number;
  dateCost: number;
  vibe: string;
  /** 0..1, how loudly the blogs talk about this pairing. */
  scandalRisk: number;
}

export const COMPANIONS: CompanionSpec[] = [
  { id: 'chioma', name: 'Ebele', title: 'Wuse II Influencer', cloutRequired: 0, dateCost: 3_000, vibe: 'Rooftop lounges, ring lights & small chops', scandalRisk: 0.35 },
  { id: 'amaka', name: 'Nneka', title: 'Club Hostess', cloutRequired: 60, dateCost: 4_000, vibe: 'VIP tables, live DJs & Amapiano till dawn', scandalRisk: 0.3 },
  { id: 'tomi', name: 'Tomi', title: 'Luxury Stylist', cloutRequired: 120, dateCost: 5_000, vibe: 'Designer fittings & Jabi Lake brunches', scandalRisk: 0.2 },
  { id: 'zainab', name: 'Hadiza', title: 'Maitama Model', cloutRequired: 180, dateCost: 6_500, vibe: 'Runway afterparties & Maitama mansions', scandalRisk: 0.45 },
];
export const companionById = (id: string) => COMPANIONS.find((c) => c.id === id);

export const MEET_CLOUT = 25;
export const INTIMACY_CLOUT = 40;
export const SCANDAL_CHANCE = 0.25;
export const SCANDAL_MIN_CLOUT = 150;
export const WEDDING_COST = 15_000;
export const WEDDING_CLOUT = 120;
export const HEIR_CLOUT = 40;

export interface RomanceState {
  activeCompanionId: CompanionId | null;
  datesCount: number;
  intimacyCount: number;
  stamina: number;
  confidence: number;
  spouseName: string | null;
  familyName: string | null;
  children: string[];
  milestones: string[];
}

type Fail = { ok: false; message: string };

export interface RomanceEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | Fail;
  addClout: (amount: number, reason?: string) => number;
  getClout: () => number;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
  random?: () => number;
}

/** Companions renamed so they no longer share names with street NPCs (ids kept). Saved log lines follow on load. */
const RETIRED_COMPANION_LINES: ReadonlyArray<readonly [string, string]> = [
  ['with Chioma (Wuse II Influencer)', 'with Ebele (Wuse II Influencer)'],
  ['with Amaka (Club Hostess)', 'with Nneka (Club Hostess)'],
  ['with Zainab (Maitama Model)', 'with Hadiza (Maitama Model)'],
];
const withCurrentCompanionNames = (line: string) => RETIRED_COMPANION_LINES.reduce((s, [o, n]) => s.split(o).join(n), line);

const initial = (): RomanceState => ({
  activeCompanionId: null,
  datesCount: 0,
  intimacyCount: 0,
  stamina: 70,
  confidence: 60,
  spouseName: null,
  familyName: null,
  children: [],
  milestones: [],
});

export function createRomanceStore(env: RomanceEnv) {
  let state: RomanceState = initial();
  const listeners = new Set<() => void>();
  const commit = (next: RomanceState) => {
    state = next;
    listeners.forEach((l) => l());
  };
  const note = (m: string) => [m, ...state.milestones].slice(0, 10);

  const store = {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },

    partnerName(): string | null {
      if (state.spouseName) return state.spouseName;
      return state.activeCompanionId ? companionById(state.activeCompanionId)?.name ?? null : null;
    },

    /** Family Dynasty protection: heirs halve kidnap ransom losses. */
    familyProtectionMultiplier(): number {
      return state.children.length > 0 ? 0.5 : 1;
    },

    meetCompanion(id: CompanionId): { ok: true } | Fail {
      const c = companionById(id);
      if (!c) return { ok: false, message: 'Unknown companion.' };
      if (env.getClout() < c.cloutRequired) return { ok: false, message: `${c.name} only links up with ${c.cloutRequired}+ ⭐ Clout.` };
      const pay = env.payFromWallet(`date_${c.id}`, 'Wuse II VIP Lounge', `Champagne & VIP table with ${c.name}`, c.dateCost);
      if (!pay.ok) return pay;
      env.addClout(MEET_CLOUT, `VIP date with ${c.name}`);
      commit({ ...state, activeCompanionId: c.id, datesCount: state.datesCount + 1, confidence: Math.min(100, state.confidence + 10), milestones: note(`🥂 VIP night out with ${c.name} (${c.title}).`) });
      return { ok: true };
    },

    triggerBedroomIntimacy(): { ok: true; scandal: boolean; partner: string } | Fail {
      const partner = store.partnerName();
      if (!partner) return { ok: false, message: 'Invite a companion or get married first.' };
      env.addClout(INTIMACY_CLOUT, 'Private time');
      const married = Boolean(state.spouseName);
      const scandal = !married && env.getClout() >= SCANDAL_MIN_CLOUT && (env.random ?? Math.random)() < SCANDAL_CHANCE;
      if (scandal) {
        env.postGist({
          tag: 'SCANDAL',
          headline: `👀 Who Was That Leaving Estate Close at 3AM? ${partner} Spotted!`,
          body: 'Blog sources claim a certain high-Clout Abuja big name had company last night. Gist is spreading fast!',
        });
      }
      commit({
        ...state,
        intimacyCount: state.intimacyCount + 1,
        stamina: 100,
        confidence: 100,
        milestones: note(`💞 Private evening with ${partner}${scandal ? ' (the blogs found out!)' : ''}.`),
      });
      return { ok: true, scandal, partner };
    },

    restAndSleep(): { ok: true } {
      commit({ ...state, stamina: 100, milestones: note('😴 Rested at home.') });
      return { ok: true };
    },

    proposeAndMarry(partnerName: string, familyLastName: string): { ok: true; familyName: string } | Fail {
      if (state.spouseName) return { ok: false, message: `You are already married to ${state.spouseName}.` };
      const p = partnerName.trim();
      const last = familyLastName.trim();
      if (!p) return { ok: false, message: "Enter your partner's name." };
      if (!last) return { ok: false, message: 'Enter your family name.' };
      const pay = env.payFromWallet('owambe_wedding', 'Wuse II Owambe Planners', `Bride Price & Owambe Wedding (${p})`, WEDDING_COST);
      if (!pay.ok) return pay;
      const familyName = `The ${last} Dynasty`;
      env.addClout(WEDDING_CLOUT, 'Owambe Wedding');
      env.postGist({
        tag: 'CLOUT',
        headline: `💍 Owambe of the Year! ${p} Weds into ${familyName}`,
        body: `Aso-ebi everywhere, gifts piled high at the couple's table — Wuse II stood still (+${WEDDING_CLOUT} ⭐).`,
        cloutDelta: WEDDING_CLOUT,
      });
      commit({ ...state, spouseName: p, familyName, activeCompanionId: null, milestones: note(`💍 Married ${p} — ${familyName} founded.`) });
      return { ok: true, familyName };
    },

    buildFamilyMember(childName: string): { ok: true; children: string[] } | Fail {
      if (!state.spouseName) return { ok: false, message: 'Get married first to grow your Family Dynasty.' };
      const n = childName.trim();
      if (!n) return { ok: false, message: 'Enter a name for your heir.' };
      if (state.children.length >= 8) return { ok: false, message: 'Your dynasty roster is full.' };
      env.addClout(HEIR_CLOUT, 'New heir');
      const children = [...state.children, n];
      commit({ ...state, children, milestones: note(`👶 Welcomed ${n} into ${state.familyName}.`) });
      return { ok: true, children };
    },

    snapshot(): RomanceState {
      return JSON.parse(JSON.stringify(state)) as RomanceState;
    },

    hydrate(saved: unknown) {
      const s = saved as Partial<RomanceState> | null | undefined;
      if (!s || typeof s !== 'object') return;
      const num = (v: unknown, d: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Number(v))) : d);
      commit({
        activeCompanionId: s.activeCompanionId && companionById(s.activeCompanionId) ? s.activeCompanionId : null,
        datesCount: Number.isFinite(s.datesCount) ? Number(s.datesCount) : 0,
        intimacyCount: Number.isFinite(s.intimacyCount) ? Number(s.intimacyCount) : 0,
        stamina: num(s.stamina, 70),
        confidence: num(s.confidence, 60),
        spouseName: typeof s.spouseName === 'string' ? s.spouseName : null,
        familyName: typeof s.familyName === 'string' ? s.familyName : null,
        children: Array.isArray(s.children) ? s.children.filter((c) => typeof c === 'string').slice(0, 8) : [],
        milestones: Array.isArray(s.milestones) ? s.milestones.filter((c) => typeof c === 'string').slice(0, 10).map(withCurrentCompanionNames) : [],
      });
    },

    reset() {
      commit(initial());
    },
  };
  return store;
}
