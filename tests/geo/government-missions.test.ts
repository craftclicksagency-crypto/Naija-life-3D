import test from 'node:test';
import assert from 'node:assert/strict';
import type { CareerPillar } from '../../packages/shared/src/character.ts';
import { createGovernmentStore, EFCC_SEIZURE_AMOUNT, PRESIDENT_TITLE, TREASURY_ALLOCATION } from '../../apps/client/src/gameplay/governmentCore.ts';
import { MISSION_DESTINATIONS, createMissionsStore, RECRUIT_COST } from '../../apps/client/src/gameplay/missionsCore.ts';

function makeHarness() {
  let wallet = 30_000;
  let clout = 100;
  let heat = 40;
  let pillar: CareerPillar = 'celebrity';
  const gists: Array<{ headline: string; body: string; tag: string; cloutDelta?: number }> = [];

  return {
    getWallet: () => wallet,
    getClout: () => clout,
    getHeat: () => heat,
    getPillar: () => pillar,
    gists,
    govEnv: {
      payFromWallet: (_id: string, _name: string, _desc: string, amount: number) => {
        if (amount > wallet) return { ok: false as const, message: 'Insufficient funds' };
        wallet -= amount;
        return { ok: true as const };
      },
      creditWallet: (_id: string, _name: string, _desc: string, amount: number) => {
        wallet += amount;
        return { ok: true as const };
      },
      addClout: (amount: number) => {
        clout = Math.max(0, clout + amount);
        return clout;
      },
      getClout: () => clout,
      getPillar: () => pillar,
      setPillar: (p: CareerPillar) => {
        pillar = p;
        return p;
      },
      setHeatZero: () => {
        heat = 0;
      },
      postGist: (g: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => {
        gists.push(g);
      },
    },
    missionEnv: {
      payFromWallet: (_id: string, _name: string, _desc: string, amount: number) => {
        if (amount > wallet) return { ok: false as const, message: 'Insufficient funds' };
        wallet -= amount;
        return { ok: true as const };
      },
      creditWallet: (_id: string, _name: string, _desc: string, amount: number) => {
        wallet += amount;
        return { ok: true as const };
      },
      addClout: (amount: number) => {
        clout = Math.max(0, clout + amount);
        return clout;
      },
      addHeat: (amount: number) => {
        heat = Math.max(0, Math.min(100, heat + amount));
        return heat;
      },
      postGist: (g: { headline: string; body: string; tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; cloutDelta?: number }) => {
        gists.push(g);
      },
    },
  };
}

test('Presidency engine: campaign rally, election, cabinet appointment, tax rate, treasury & EFCC', () => {
  const h = makeHarness();
  const gov = createGovernmentStore(h.govEnv);

  // Too low approval/clout initially
  const early = gov.contestPresidency('Chidi');
  assert.equal(early.ok, false);

  // Two campaign rallies: 24% -> 42% -> 60%
  const r1 = gov.runCampaignRally();
  assert.equal(r1.ok, true);
  const r2 = gov.runCampaignRally();
  assert.equal(r2.ok, true);
  assert.equal(gov.get().approval, 60);
  assert.equal(h.getWallet(), 24_000);

  // Win presidency
  const win = gov.contestPresidency('Chidi');
  assert.equal(win.ok, true);
  if (win.ok) assert.equal(win.roleTitle, PRESIDENT_TITLE);
  assert.equal(gov.get().isPresident, true);
  assert.equal(h.getPillar(), 'politician');

  // Appoint Cabinet member
  const app = gov.appointCabinetMember('efcc_chairman', 'Commander Musa');
  assert.equal(app.ok, true);
  assert.equal(
    gov.get().cabinet.find((c) => c.roleId === 'efcc_chairman')?.assigneeName,
    'Commander Musa',
  );

  // Change tax rate (clamped 5..25)
  const tax = gov.setNationalTaxRate(15);
  assert.equal(tax.ok, true);
  assert.equal(gov.get().taxRate, 15);

  // Claim treasury allocation once per key
  const claim = gov.claimTreasuryAllocation('cycle_test');
  assert.equal(claim.ok, true);
  assert.equal(h.getWallet(), 24_000 + TREASURY_ALLOCATION);
  const dup = gov.claimTreasuryAllocation('cycle_test');
  assert.equal(dup.ok, false);

  // EFCC crackdown clears streetHeat to 0
  assert.equal(h.getHeat(), 40);
  const efcc = gov.triggerEfccOperation('crackdown');
  assert.equal(efcc.ok, true);
  if (efcc.ok) assert.equal(efcc.seized, EFCC_SEIZURE_AMOUNT);
  assert.equal(h.getHeat(), 0);
  // Presidency news names no real agency
  assert.deepEqual(h.gists.filter((g) => /EFCC|DSS|Nigeria Police|Cartel/.test(g.headline + g.body)), []);
});

test('Crew builder, Faction missions & Universal Custom Mission Creator pay Wallet, Clout & Heat', () => {
  const h = makeHarness();
  const ms = createMissionsStore(h.missionEnv);

  // Recruit crew member
  const rec = ms.recruitTeamMember({ name: 'Chinedu Sniper', role: 'Enforcer' });
  assert.equal(rec.ok, true);
  assert.equal(h.getWallet(), 30_000 - RECRUIT_COST);
  assert.ok(ms.get().crew.members.some((m) => m.name === 'Chinedu Sniper'));

  // Complete the Underworld recovery mission (+₦16,000, +20 Clout, -10 Heat) via verified ordered objectives
  const startFac = ms.startMission('fac_cartel_drop');
  assert.equal(startFac.ok, true);
  // Legacy team-execute bypass must be rejected before objectives are finished
  const bypassFac = ms.completeActiveMission({ withTeamExecute: true });
  assert.equal(bypassFac.ok, false);

  const plaza = MISSION_DESTINATIONS['estate-plaza'];
  const aminuDrop = MISSION_DESTINATIONS['aminu-kano'];
  assert.equal(
    ms.recordEvent({
      type: 'interact',
      objectiveId: 'fac_cartel_drop_pickup',
      districtId: plaza.districtId,
      x: plaza.x,
      z: plaza.z,
      inVehicle: false,
    }).ok,
    true,
  );
  assert.equal(
    ms.recordEvent({ type: 'position', districtId: aminuDrop.districtId, x: aminuDrop.x, z: aminuDrop.z, inVehicle: false }).ok,
    true,
  );
  const doneFac = ms.recordEvent({
    type: 'interact',
    objectiveId: 'fac_cartel_drop_handoff',
    districtId: aminuDrop.districtId,
    x: aminuDrop.x,
    z: aminuDrop.z,
    inVehicle: false,
  });
  assert.equal(doneFac.ok, true);
  // Returning stolen goods: ordinary job pay, and it cools Heat (40 → 30).
  assert.equal(h.getWallet(), 30_000 - RECRUIT_COST + 16_000);
  assert.equal(h.getHeat(), 30);

  // Create & execute a custom mission (must also earn payout through verified objectives, not team-execute bypass)
  const cust = ms.createCustomMission({
    title: 'Plaza Supply Run',
    category: 'cartel',
    objectiveType: 'heist-kidnap',
    targetPlaceId: 'aminu-kano',
    assignedMemberName: 'Chinedu Sniper',
    autoStart: true,
  });
  assert.equal(cust.ok, true);
  if (!cust.ok) return;
  // Custom missions pay a fixed amount by type and are not crimes (no Heat).
  assert.equal(cust.mission.rewardNaira, 15_000);
  assert.equal(cust.mission.heatDelta, 0);
  assert.equal(ms.activeMission()?.id, cust.mission.id);

  // Premature team-execute bypass rejected on custom missions too
  const bypassCust = ms.completeActiveMission({ withTeamExecute: true });
  assert.equal(bypassCust.ok, false);

  const aminu = MISSION_DESTINATIONS['aminu-kano'];
  assert.equal(
    ms.recordEvent({ type: 'enter_vehicle', vehicleId: 'street-estate-1', districtId: 'abuja-estate', x: 0, z: 0 }).ok,
    true,
  );
  assert.equal(
    ms.recordEvent({ type: 'position', districtId: aminu.districtId, x: aminu.x, z: aminu.z, inVehicle: true }).ok,
    true,
  );
  const finalStep = ms.currentObjective()!.step;
  const doneCust = ms.recordEvent({
    type: 'interact',
    objectiveId: finalStep.id,
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
    inVehicle: false,
  });
  assert.equal(doneCust.ok, true);
  assert.equal(h.getWallet(), 30_000 - RECRUIT_COST + 16_000 + 15_000);
  assert.equal(h.getHeat(), 30);
});


// Real office holders must never appear as NPCs: the cabinet is a fictional cast, and saves made by earlier builds
// (which used real names) are given that cast when they load. A name the player chose is kept.
test('Cabinet: fictional office holders, also in saves from earlier builds', () => {
  const real = ['Shettima', 'Nyesom', 'Olukoyede', 'Egbetokun', 'Uzoka'];
  const gov = createGovernmentStore(makeHarness().govEnv);
  const names = () => gov.get().cabinet.map((c) => c.assigneeName);
  assert.equal(names().length, 5);
  assert.deepEqual(names().filter((n) => real.some((r) => n.includes(r))), []);

  const old = [
    { roleId: 'vice_president', title: 'Vice President', assigneeName: 'Sen. Kashim Shettima (NPC)' },
    { roleId: 'fct_minister', title: 'FCT Minister (Abuja Authority)', assigneeName: 'Chief Nyesom W. (NPC)' },
    { roleId: 'efcc_chairman', title: 'EFCC Chairman', assigneeName: 'Commander Musa' },
    { roleId: 'igp', title: 'Inspector General of Police (IGP)', assigneeName: 'IGP Kayode Egbetokun (NPC)' },
    { roleId: 'commerce_minister', title: 'Minister of Petroleum & Commerce', assigneeName: 'Dr. Doris Uzoka (NPC)' },
  ];
  gov.hydrate({ isPresident: true, cabinet: old });
  assert.deepEqual(names().filter((n) => real.some((r) => n.includes(r))), []);
  assert.equal(gov.get().cabinet.find((c) => c.roleId === 'efcc_chairman')?.assigneeName, 'Commander Musa');
  assert.deepEqual(gov.get().cabinet.map((c) => c.roleId), old.map((c) => c.roleId));
  // The old save's 'EFCC Chairman' title is replaced by the fictional agency's office (role id kept)
  assert.equal(gov.get().cabinet.find((c) => c.roleId === 'efcc_chairman')?.title, 'Capital Integrity Taskforce Chair');
  assert.deepEqual(gov.get().cabinet.filter((c) => /EFCC/.test(c.title)), []);
  assert.deepEqual(createGovernmentStore(makeHarness().govEnv).get().cabinet.filter((c) => /EFCC/.test(c.title)), []);
});


// Saves from earlier builds carry crime-glamour crew text and the Club Cubana label; they load with current names.
test('Crew and mission text from earlier builds is renamed on load; names the player typed are kept', () => {
  const ms = createMissionsStore(makeHarness().missionEnv);
  ms.hydrate({
    crew: {
      name: 'Abuja Apex Syndicate', motto: 'Power, Drip & Influence', archetype: 'drug-cartel',
      members: [
        { id: 'mem_seed_1', name: 'Tunde "Wheelman" Bello', role: 'Driver', skill: 84 },
        { id: 'mem_seed_2', name: 'Musa Tactical', role: 'Bodyguard', skill: 88 },
        { id: 'mem_x', name: 'Chinedu Sniper', role: 'Cartel Runner', skill: 80 },
      ],
    },
    customMissions: [{
      id: 'cust_old', title: 'My Op', category: 'celebrity', objectiveType: 'rally-show', targetPlaceId: 'kashim-way',
      assignedMemberName: 'Musa Tactical', rewardNaira: 15000, cloutDelta: 30, heatDelta: 0, isCustom: true, completedCount: 0,
      objectives: [
        { id: 'cust_old_arrive', kind: 'reach_location', label: 'Travel to Club Cubana · Wuse II VIP Stage', placeId: 'kashim-way', radius: 20, checkpoint: true },
        { id: 'cust_old_perform', kind: 'stage_perform', label: 'Perform live set at Club Cubana · Wuse II VIP Stage', actionLabel: 'Start Stage Set', placeId: 'kashim-way', radius: 18, checkpoint: true },
      ],
    }],
    activeMissionId: 'fac_cartel_drop',
    activeProgress: { missionId: 'fac_cartel_drop', runId: 'run_old', stepIndex: 1, checkpointStepIndex: 1, carriedItem: { id: 'cartel_package', label: 'Sealed Cartel Package' }, convoyArrived: false },
  });
  const crew = ms.get().crew;
  assert.equal(crew.name, 'Abuja Apex Crew');
  assert.deepEqual(crew.members.map((m) => [m.name, m.role]), [['Kelechi "Gears" Onwuka', 'Driver'], ['Aliyu "Shield" Bako', 'Bodyguard'], ['Chinedu Sniper', 'Lookout']]);
  const old = ms.get().missions.find((m) => m.id === 'cust_old')!;
  assert.equal(old.assignedMemberName, 'Aliyu "Shield" Bako');
  assert.deepEqual(old.objectives.map((o) => o.label), ['Travel to Wuse II VIP Lounge Stage', 'Perform live set at Wuse II VIP Lounge Stage']);
  assert.equal(ms.get().activeProgress?.stepIndex, 1);
  assert.equal(ms.get().activeProgress?.carriedItem?.id, 'cartel_package');
  assert.equal(ms.get().activeProgress?.carriedItem?.label, 'Recovered Stolen Goods');
  const text = JSON.stringify(ms.get());
  for (const retired of ['Syndicate', 'Wheelman', 'Musa Tactical', 'Cartel', 'Cubana']) assert.ok(!text.includes(retired), retired);
});
