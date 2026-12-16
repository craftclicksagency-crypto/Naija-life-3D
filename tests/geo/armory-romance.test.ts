import test from 'node:test';
import assert from 'node:assert/strict';
import type { CareerPillar } from '../../packages/shared/src/character.ts';
import {
  DEFENSE_CLOUT,
  FIREARM_LICENSE_COST,
  HOLDUP_CLOUT_LOSS,
  LICENSE_CLOUT,
  WEAPONS,
  createArmoryStore,
} from '../../apps/client/src/gameplay/armoryCore.ts';
import {
  AMBUSH_CLOUT,
  KIDNAP_RANSOM,
  SHAKEDOWN_FEE,
  createUnderworldStore,
} from '../../apps/client/src/gameplay/underworldCore.ts';
import {
  HEIR_CLOUT,
  INTIMACY_CLOUT,
  MEET_CLOUT,
  WEDDING_CLOUT,
  WEDDING_COST,
  createRomanceStore,
} from '../../apps/client/src/gameplay/romanceCore.ts';

function makeHarness() {
  let wallet = 60_000;
  let clout = 100;
  let heat = 0;
  const pillar: CareerPillar = 'celebrity';
  const gists: Array<{ headline: string; tag: string }> = [];

  const payFromWallet = (_id: string, _name: string, _desc: string, amount: number) => {
    if (amount > wallet) return { ok: false as const, message: 'Insufficient funds' };
    wallet -= amount;
    return { ok: true as const };
  };
  const creditWallet = (_id: string, _name: string, _desc: string, amount: number) => {
    wallet += amount;
    return { ok: true as const };
  };
  const addClout = (delta: number) => {
    clout = Math.max(0, clout + delta);
    return clout;
  };
  const addHeat = (delta: number) => {
    heat = Math.max(0, Math.min(100, heat + delta));
    return heat;
  };
  const postGist = (g: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => {
    gists.push({ headline: g.headline, tag: g.tag });
  };

  return {
    getWallet: () => wallet,
    getClout: () => clout,
    getHeat: () => heat,
    gists,
    payFromWallet,
    creditWallet,
    addClout,
    addHeat,
    getPillar: () => pillar,
    postGist,
  };
}

test('Armory: license gate, black-market weapons, protection vs robbery Heat/Clout', () => {
  const h = makeHarness();
  let threat: 'none' | 'thug-shakedown' | 'kidnap-ambush' = 'none';

  const arm = createArmoryStore({
    payFromWallet: h.payFromWallet,
    creditWallet: h.creditWallet,
    addClout: h.addClout,
    addHeat: h.addHeat,
    getHeat: h.getHeat,
    getPillar: h.getPillar,
    isPresident: () => false,
    postGist: h.postGist,
    getActiveThreat: () => threat,
    neutralizeThreat: () => {
      threat = 'none';
    },
    random: () => 0.5,
  });

  // Licensed pistol requires license
  const blocked = arm.buyWeapon('licensed-pistol');
  assert.equal(blocked.ok, false);

  // Buy license (+15 Clout, -₦5,000)
  const lic = arm.buyFirearmLicense();
  assert.equal(lic.ok, true);
  assert.equal(h.getWallet(), 60_000 - FIREARM_LICENSE_COST);
  assert.equal(h.getClout(), 100 + LICENSE_CLOUT);

  // Buy licensed pistol (-₦12,000) and defend against thug (+0 Heat, +20 Clout)
  const buyPistol = arm.buyWeapon('licensed-pistol');
  assert.equal(buyPistol.ok, true);
  assert.equal(arm.get().equippedWeapon, 'licensed-pistol');
  threat = 'thug-shakedown';
  const def = arm.fireEquippedWeapon();
  assert.equal(def.ok, true);
  if (def.ok) assert.equal(def.outcome, 'defended');
  assert.equal(threat, 'none');
  assert.equal(h.getHeat(), 0);
  assert.equal(h.getClout(), 100 + LICENSE_CLOUT + DEFENSE_CLOUT);

  // Black-market Glock needs no license. A hold-up pays nothing: Heat rises, Clout falls, CRIME gist
  const buyGlock = arm.buyWeapon('blackmarket-glock');
  assert.equal(buyGlock.ok, true);
  assert.equal(arm.get().equippedWeapon, 'blackmarket-glock');
  const cloutBefore = h.getClout();
  const rob = arm.executeRobberyAction('street-robbery');
  assert.equal(rob.ok, true);
  assert.ok(h.getHeat() >= 20);
  assert.equal(h.getClout(), cloutBefore - HOLDUP_CLOUT_LOSS);
  assert.ok(h.gists.some((g) => g.tag === 'CRIME'));
  assert.equal(
    h.getWallet(),
    60_000 - FIREARM_LICENSE_COST - WEAPONS['licensed-pistol'].price - WEAPONS['blackmarket-glock'].price,
    'no money from a hold-up',
  );
});

test('Underworld: Area Boy shakedown & Kidnapper ambush resolution paths', () => {
  const h = makeHarness();
  let equipped = true;
  let ransomMult = 1;

  const uw = createUnderworldStore({
    payFromWallet: h.payFromWallet,
    creditWallet: h.creditWallet,
    addClout: h.addClout,
    addHeat: h.addHeat,
    getClout: h.getClout,
    getHeat: h.getHeat,
    getPillar: h.getPillar,
    isPresident: () => false,
    hasWeaponEquipped: () => equipped,
    crewCount: () => 1,
    ransomMultiplier: () => ransomMult,
    postGist: h.postGist,
  });

  // Shakedown -> pay settlement
  assert.equal(uw.triggerThreat('thug-shakedown').ok, true);
  const payShake = uw.resolveShakedown('pay');
  assert.equal(payShake.ok, true);
  assert.equal(h.getWallet(), 60_000 - SHAKEDOWN_FEE);
  assert.equal(h.getClout(), 100, 'paying extortion earns no Clout');

  // Shakedown -> intimidate with weapon
  assert.equal(uw.triggerThreat('thug-shakedown').ok, true);
  const intim = uw.resolveShakedown('intimidate');
  assert.equal(intim.ok, true);
  assert.equal(h.getClout(), 100, 'brandishing a weapon earns no Clout');
  assert.equal(h.getHeat(), 10);

  // Kidnap ambush -> fight off with weapon (+₦5,000 bounty, +50 Clout)
  assert.equal(uw.triggerThreat('kidnap-ambush').ok, true);
  const fight = uw.resolveKidnap('fight');
  assert.equal(fight.ok, true);
  assert.equal(h.getWallet(), 60_000 - SHAKEDOWN_FEE, 'no cash from a gunfight');
  assert.equal(h.getClout(), 100 + AMBUSH_CLOUT);

  // Kidnap ambush -> ransom with 50% family dynasty shield
  equipped = false;
  ransomMult = 0.5;
  assert.equal(uw.triggerThreat('kidnap-ambush').ok, true);
  const ransom = uw.resolveKidnap('ransom');
  assert.equal(ransom.ok, true);
  assert.equal(h.getWallet(), 60_000 - SHAKEDOWN_FEE - KIDNAP_RANSOM * 0.5);
});

test('Romance & Family Dynasty: VIP Companion, Bedroom Intimacy, Owambe Marriage & Heir', () => {
  const h = makeHarness();
  const rom = createRomanceStore({
    payFromWallet: h.payFromWallet,
    addClout: h.addClout,
    getClout: h.getClout,
    postGist: h.postGist,
    random: () => 0.1, // triggers scandal if unmarried & clout >= 150
  });

  // Intimacy blocked with no partner
  assert.equal(rom.triggerBedroomIntimacy().ok, false);

  // Meet Ebele (id chioma) (-₦3,000, +25 Clout -> 125)
  const meet = rom.meetCompanion('chioma');
  assert.equal(meet.ok, true);
  assert.equal(rom.partnerName(), 'Ebele');
  assert.equal(h.getWallet(), 60_000 - 3_000);
  assert.equal(h.getClout(), 100 + MEET_CLOUT);

  // Trigger bedroom intimacy (+40 Clout -> 165, Stamina 100)
  const int1 = rom.triggerBedroomIntimacy();
  assert.equal(int1.ok, true);
  assert.equal(h.getClout(), 100 + MEET_CLOUT + INTIMACY_CLOUT);
  assert.equal(rom.get().stamina, 100);

  // Propose & Marry (-₦15,000, +120 Clout)
  const wed = rom.proposeAndMarry('Adaeze', 'Okafor');
  assert.equal(wed.ok, true);
  if (wed.ok) assert.equal(wed.familyName, 'The Okafor Dynasty');
  assert.equal(h.getWallet(), 60_000 - 3_000 - WEDDING_COST);
  assert.equal(h.getClout(), 100 + MEET_CLOUT + INTIMACY_CLOUT + WEDDING_CLOUT);

  // Add Family Heir (+40 Clout, halves ransom multiplier)
  assert.equal(rom.familyProtectionMultiplier(), 1);
  const heir = rom.buildFamilyMember('Chidi Jr.');
  assert.equal(heir.ok, true);
  assert.equal(rom.familyProtectionMultiplier(), 0.5);
  assert.equal(h.getClout(), 100 + MEET_CLOUT + INTIMACY_CLOUT + WEDDING_CLOUT + HEIR_CLOUT);
});

