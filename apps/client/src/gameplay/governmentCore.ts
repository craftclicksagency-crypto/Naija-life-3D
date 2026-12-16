import type { CareerPillar } from '@naija-life/shared';

export type CabinetRoleId =
  | 'vice_president'
  | 'fct_minister'
  | 'efcc_chairman'
  | 'igp'
  | 'commerce_minister';

export interface CabinetMember {
  roleId: CabinetRoleId;
  title: string;
  assigneeName: string;
}

export interface GovernmentState {
  presidentName: string;
  isPresident: boolean;
  approval: number;
  taxRate: number;
  treasuryBalance: number;
  cabinet: CabinetMember[];
  claimedAllocationKeys: string[];
}

export interface GovernmentEnv {
  payFromWallet: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditWallet: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  getClout: () => number;
  getPillar: () => CareerPillar;
  setPillar: (pillar: CareerPillar) => string;
  setHeatZero: () => void;
  postGist: (input: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => void;
}

export const RALLY_COST = 3000;
export const TREASURY_ALLOCATION = 15000;
export const EFCC_SEIZURE_AMOUNT = 12000;
export const PRESIDENT_TITLE = 'President of the Federal Republic (GCFR)';

/** The cabinet is a fictional cast: real offices, invented office holders. Never use a real person's name here. */
export function defaultCabinet(): CabinetMember[] {
  return [
    { roleId: 'vice_president', title: 'Vice President', assigneeName: 'Sen. Haliru Maikano (NPC)' },
    { roleId: 'fct_minister', title: 'FCT Minister (Abuja Authority)', assigneeName: 'Chief Ebiye Tamuno (NPC)' },
    { roleId: 'efcc_chairman', title: 'Capital Integrity Taskforce Chair', assigneeName: 'Barr. Folake Adeniran (NPC)' },
    { roleId: 'igp', title: 'Inspector General of Police (IGP)', assigneeName: 'IGP Bitrus Danladi (NPC)' },
    { roleId: 'commerce_minister', title: 'Minister of Petroleum & Commerce', assigneeName: 'Dr. Chinwe Nwosu (NPC)' },
  ];
}

/** Earlier builds named the cabinet after real office holders and a real agency. Saves made then get the fictional cast and current office titles on load. */
const RETIRED_REAL_NAMES = new Set([
  'Sen. Kashim Shettima (NPC)', 'Chief Nyesom W. (NPC)', 'Ola Olukoyede (NPC)', 'IGP Kayode Egbetokun (NPC)', 'Dr. Doris Uzoka (NPC)',
]);
function withFictionalCast(saved: CabinetMember[]): CabinetMember[] {
  const cast = defaultCabinet();
  return saved.map((m) => {
    if (!m) return m;
    const seat = cast.find((c) => c.roleId === m.roleId);
    // Office titles are not player-editable, so a save always shows the current title ('EFCC Chairman' was retired).
    const title = seat?.title ?? m.title;
    return RETIRED_REAL_NAMES.has(m.assigneeName)
      ? { ...m, title, assigneeName: seat?.assigneeName ?? 'Vacant (NPC)' }
      : { ...m, title };
  });
}

function initialGovernmentState(): GovernmentState {
  return {
    presidentName: 'Incumbent Administration',
    isPresident: false,
    approval: 24,
    taxRate: 10,
    treasuryBalance: 500_000_000,
    cabinet: defaultCabinet(),
    claimedAllocationKeys: [],
  };
}

export function createGovernmentStore(env: GovernmentEnv) {
  let state: GovernmentState = initialGovernmentState();
  const listeners = new Set<() => void>();

  const commit = (next: GovernmentState) => {
    state = next;
    listeners.forEach((l) => l());
  };

  return {
    get: () => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },

    runCampaignRally(cost = RALLY_COST): { ok: true; approval: number } | { ok: false; message: string } {
      const pay = env.payFromWallet(
        'aso_rock_campaign',
        'Abuja Campaign HQ',
        'Presidential Campaign Rally (Eagle Square)',
        cost,
      );
      if (!pay.ok) return pay;

      const approval = Math.min(100, state.approval + 18);
      env.addClout(30, 'Presidential Campaign Rally');
      env.postGist({
        tag: 'POLITICS',
        headline: `📢 Massive Campaign Rally at Eagle Square! (${approval}% Votes)`,
        body: `Supporters flooded Abuja streets as campaign momentum surged +18% (+30 ⭐ Clout).`,
        cloutDelta: 30,
      });
      commit({ ...state, approval });
      return { ok: true, approval };
    },

    boostApproval(delta: number): number {
      const approval = Math.max(0, Math.min(100, Math.round(state.approval + delta)));
      commit({ ...state, approval });
      return approval;
    },

    contestPresidency(playerName = 'You'): { ok: true; roleTitle: string } | { ok: false; message: string } {
      if (state.isPresident) {
        return { ok: true, roleTitle: PRESIDENT_TITLE };
      }
      const clout = env.getClout();
      if (state.approval < 50 && clout < 180) {
        return {
          ok: false,
          message: `Need at least 50% approval (currently ${state.approval}%) or 180 ⭐ Clout (currently ${clout}) to win Aso Rock.`,
        };
      }
      env.setPillar('politician');
      env.addClout(200, 'Elected President of Nigeria');
      env.postGist({
        tag: 'POLITICS',
        headline: `🏛️ BREAKING: ${playerName} Sworn In as President of the Federal Republic (GCFR)!`,
        body: `Aso Rock Villa welcomes a new Commander-in-Chief (+200 ⭐ Clout). Federal Treasury & Cabinet unlocked!`,
        cloutDelta: 200,
      });
      commit({
        ...state,
        isPresident: true,
        presidentName: `${playerName} (GCFR)`,
        approval: Math.max(state.approval, 65),
      });
      return { ok: true, roleTitle: PRESIDENT_TITLE };
    },

    appointCabinetMember(
      roleId: CabinetRoleId,
      memberName: string,
    ): { ok: true; cabinet: CabinetMember[] } | { ok: false; message: string } {
      if (!state.isPresident) {
        return { ok: false, message: 'Win the Presidency first to appoint Cabinet Ministers.' };
      }
      const trimmed = memberName.trim();
      if (!trimmed) {
        return { ok: false, message: 'Enter a name for the Cabinet appointee.' };
      }
      const cabinet = state.cabinet.map((c) =>
        c.roleId === roleId ? { ...c, assigneeName: trimmed } : c,
      );
      commit({ ...state, cabinet });
      return { ok: true, cabinet };
    },

    setNationalTaxRate(percent: number): { ok: true; taxRate: number } | { ok: false; message: string } {
      if (!state.isPresident && env.getPillar() !== 'politician') {
        return { ok: false, message: 'Only the President or Federal Government officials can adjust the National Tax Rate.' };
      }
      const clamped = Math.max(5, Math.min(25, Math.round(percent)));
      const treasuryDelta = clamped * 1_000_000;
      env.postGist({
        tag: 'POLITICS',
        headline: `🏛️ Federal Policy: National Tax Rate Set to ${clamped}%`,
        body: `Aso Rock updated the federal tax band to ${clamped}%. Treasury reserves updated.`,
      });
      commit({
        ...state,
        taxRate: clamped,
        treasuryBalance: state.treasuryBalance + treasuryDelta,
      });
      return { ok: true, taxRate: clamped };
    },

    claimTreasuryAllocation(cycleKey = `alloc_${state.claimedAllocationKeys.length + 1}`): { ok: true; amount: number } | { ok: false; message: string } {
      if (!state.isPresident && env.getPillar() !== 'politician') {
        return { ok: false, message: 'Win Aso Rock or switch to the Politician pillar to claim Federal Allocation.' };
      }
      if (state.claimedAllocationKeys.includes(cycleKey)) {
        return { ok: false, message: 'This Federal Treasury allocation cycle has already been claimed.' };
      }
      const credit = env.creditWallet(
        'aso_rock_treasury',
        'Federal Treasury (Aso Rock)',
        'Federal Allocation & Security Allowance',
        TREASURY_ALLOCATION,
      );
      if (!credit.ok) return credit;
      commit({
        ...state,
        treasuryBalance: Math.max(0, state.treasuryBalance - TREASURY_ALLOCATION),
        claimedAllocationKeys: [...state.claimedAllocationKeys, cycleKey],
      });
      return { ok: true, amount: TREASURY_ALLOCATION };
    },

    triggerEfccOperation(mode: 'crackdown' | 'amnesty'): { ok: true; seized: number } | { ok: false; message: string } {
      if (!state.isPresident && env.getPillar() !== 'politician') {
        return { ok: false, message: 'Only the President or Government track can order Capital Integrity Taskforce operations.' };
      }
      env.setHeatZero();
      if (mode === 'crackdown') {
        env.postGist({
          tag: 'POLITICS',
          headline: `🚨 Capital Integrity Taskforce Crackdown: ₦${EFCC_SEIZURE_AMOUNT.toLocaleString()} Seized in Abuja!`,
          body: `Taskforce investigators raided underworld hideouts. Street Heat cleared to 0% and recovered assets returned to the Treasury.`,
        });
        commit({
          ...state,
          treasuryBalance: state.treasuryBalance + EFCC_SEIZURE_AMOUNT,
        });
        return { ok: true, seized: EFCC_SEIZURE_AMOUNT };
      }
      env.postGist({
        tag: 'POLITICS',
        headline: '🕊️ Presidential Pardon & Amnesty Granted in FCT',
        body: 'Aso Rock issued an executive amnesty order — all Street Heat cleared to 0%.',
      });
      commit({ ...state });
      return { ok: true, seized: 0 };
    },

    snapshot(): GovernmentState {
      return JSON.parse(JSON.stringify(state)) as GovernmentState;
    },

    hydrate(saved: unknown) {
      const s = saved as Partial<GovernmentState> | null | undefined;
      if (!s || typeof s !== 'object') return;
      commit({
        presidentName: typeof s.presidentName === 'string' ? s.presidentName : 'Incumbent Administration',
        isPresident: Boolean(s.isPresident),
        approval: Number.isFinite(s.approval) ? Math.max(0, Math.min(100, Number(s.approval))) : 24,
        taxRate: Number.isFinite(s.taxRate) ? Math.max(5, Math.min(25, Number(s.taxRate))) : 10,
        treasuryBalance: Number.isFinite(s.treasuryBalance) ? Math.max(0, Number(s.treasuryBalance)) : 500_000_000,
        cabinet: Array.isArray(s.cabinet) && s.cabinet.length === 5 ? withFictionalCast(s.cabinet) : defaultCabinet(),
        claimedAllocationKeys: Array.isArray(s.claimedAllocationKeys) ? s.claimedAllocationKeys : [],
      });
    },

    reset() {
      commit(initialGovernmentState());
    },
  };
}

