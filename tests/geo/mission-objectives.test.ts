import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MISSION_DESTINATIONS,
  createMissionsStore,
  seededFactionMissions,
  type MissionDestination,
} from '../../apps/client/src/gameplay/missionsCore.ts';
import { convoy, CONVOY_CRUISE_SPEED, CONVOY_SLOW_SPEED } from '../../apps/client/src/gameplay/convoy.ts';

function makeEnv() {
  let wallet = 25_000;
  let clout = 100;
  let heat = 20;
  const credits: Array<{ sourceId: string; description: string; amount: number }> = [];
  const navLog: Array<{ dest: MissionDestination | null; label?: string; mode?: string }> = [];

  return {
    getWallet: () => wallet,
    getClout: () => clout,
    getHeat: () => heat,
    credits,
    navLog,
    env: {
      payFromWallet: (_id: string, _name: string, _desc: string, amount: number) => {
        if (amount > wallet) return { ok: false as const, message: 'Insufficient funds' };
        wallet -= amount;
        return { ok: true as const };
      },
      creditWallet: (sourceId: string, _name: string, description: string, amount: number) => {
        wallet += amount;
        credits.push({ sourceId, description, amount });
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
      postGist: () => undefined,
      onStartMissionNav: (dest: MissionDestination, label: string, mode?: 'walk' | 'drive') => {
        navLog.push({ dest, label, mode });
      },
      onClearMissionNav: () => {
        navLog.push({ dest: null });
      },
    },
  };
}

test('Presidential Candidate Escort (fac_pol_escort): staging, formation, convoy arrival, park-in-bay stop check, reload checkpoint, single payout', () => {
  const h = makeEnv();
  const ms = createMissionsStore(h.env);

  const started = ms.startMission('fac_pol_escort');
  assert.equal(started.ok, true);
  assert.equal(ms.currentObjective()?.index, 0);
  assert.equal(ms.currentObjective()?.step.kind, 'enter_vehicle');

  const staging = MISSION_DESTINATIONS['estate-staging'];
  const aminu = MISSION_DESTINATIONS['aminu-kano'];

  // Skip attempt 1: driving straight to Aminu Kano bay before staging earns nothing
  const skipBay = ms.recordEvent({
    type: 'park_in_bay',
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
    inVehicle: true,
    speed: 0,
  });
  assert.equal(skipBay.ok, false);
  assert.equal(h.credits.length, 0);

  // Skip attempt 2: completeActiveMission (even with withTeamExecute) fails
  const skipComplete = ms.completeActiveMission({
    x: aminu.x,
    z: aminu.z,
    districtId: aminu.districtId,
    withTeamExecute: true,
  });
  assert.equal(skipComplete.ok, false);
  assert.equal(h.credits.length, 0);

  // Step 0: board escort vehicle -> advances to Step 1 (formation at staging)
  const boarded = ms.recordEvent({
    type: 'enter_vehicle',
    vehicleId: 'street-estate-1',
    districtId: 'abuja-estate',
    x: 10.6,
    z: -12,
  });
  assert.equal(boarded.ok, true);
  assert.equal(ms.currentObjective()?.step.kind, 'formation');
  assert.equal(h.navLog.at(-1)?.dest?.id, 'estate-staging');

  // Step 1: formation on foot is rejected
  const formOnFoot = ms.recordEvent({
    type: 'formation_ready',
    districtId: staging.districtId,
    x: staging.x,
    z: staging.z,
    inVehicle: false,
  });
  assert.equal(formOnFoot.ok, false);
  if (!formOnFoot.ok) assert.equal(formOnFoot.reason, 'vehicle_required');

  // Step 1: pull into formation in vehicle -> advances to Step 2 (escort_convoy)
  const formOk = ms.recordEvent({
    type: 'formation_ready',
    districtId: staging.districtId,
    x: staging.x,
    z: staging.z,
    inVehicle: true,
  });
  assert.equal(formOk.ok, true);
  assert.equal(ms.currentObjective()?.step.kind, 'escort_convoy');

  // Mid-convoy reload (Step 2 is non-checkpoint) -> restores at safe checkpoint (Step 0)
  const snapMidConvoy = ms.snapshot();
  const msReloaded = createMissionsStore(h.env);
  msReloaded.hydrate(snapMidConvoy);
  assert.equal(msReloaded.activeMission()?.id, 'fac_pol_escort');
  assert.equal(msReloaded.currentObjective()?.index, 0, 'Mid-convoy reload restores safe checkpoint Step 0');

  // Complete Steps 0 -> 1 -> 2 (convoy_arrived)
  msReloaded.recordEvent({ type: 'enter_vehicle', vehicleId: 'street-estate-1', districtId: 'abuja-estate', x: 10.6, z: -12 });
  msReloaded.recordEvent({ type: 'formation_ready', districtId: staging.districtId, x: staging.x, z: staging.z, inVehicle: true });
  const arrived = msReloaded.recordEvent({
    type: 'convoy_arrived',
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
  });
  assert.equal(arrived.ok, true);
  assert.equal(msReloaded.currentObjective()?.step.kind, 'park_in_bay');
  assert.equal(msReloaded.get().activeProgress?.convoyArrived, true);

  // Reload at safe checkpoint (Step 3: park_in_bay) -> resumes directly at Step 3 with convoyArrived preserved!
  const snapAtBay = msReloaded.snapshot();
  const msResumed = createMissionsStore(h.env);
  msResumed.hydrate(snapAtBay);
  assert.equal(msResumed.currentObjective()?.index, 3);
  assert.equal(msResumed.get().activeProgress?.convoyArrived, true);

  // Step 3: driving past the bay too fast (speed > 0.8) is rejected
  const tooFast = msResumed.recordEvent({
    type: 'park_in_bay',
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
    inVehicle: true,
    speed: 4.5,
  });
  assert.equal(tooFast.ok, false);
  assert.equal(h.credits.length, 0);

  // Step 3: stopping inside the bay (speed <= 0.8) pays exactly once (+₦18,000)
  const parked = msResumed.recordEvent({
    type: 'park_in_bay',
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
    inVehicle: true,
    speed: 0.1,
  });
  assert.equal(parked.ok, true);
  if (parked.ok) {
    assert.equal(parked.completed, true);
    assert.equal(parked.payout, 18_000);
  }
  assert.equal(h.credits.length, 1);
  assert.equal(h.getWallet(), 25_000 + 18_000);

  // Repeat completion attempt -> rejected, zero duplicate payout
  const dup = msResumed.recordEvent({
    type: 'park_in_bay',
    districtId: aminu.districtId,
    x: aminu.x,
    z: aminu.z,
    inVehicle: true,
    speed: 0,
  });
  assert.equal(dup.ok, false);
  assert.equal(h.credits.length, 1);
});

test('Convoy store: staging, depart, cruise, slow, hold on fall-behind or exit, regroup, and single arrival', () => {
  convoy.clear();
  convoy.stage('fac_pol_escort');
  assert.equal(convoy.get().phase, 'staging');
  assert.equal(convoy.get().distAlong, 0);

  convoy.depart();
  assert.equal(convoy.get().phase, 'moving');

  // Player close & in vehicle -> cruises at full speed (step clamps dt to 0.1s -> ~1.05m per call)
  const startX = convoy.get().X;
  const startZ = convoy.get().Z;
  convoy.step(0.1, startX, startZ, true);
  assert.equal(convoy.get().phase, 'moving');
  assert.equal(convoy.get().speed, CONVOY_CRUISE_SPEED);
  assert.ok(convoy.get().distAlong > 1.0);

  // Player falls 35m behind -> convoy slows
  const c1 = convoy.get();
  convoy.step(0.5, c1.X + 35, c1.Z, true);
  assert.equal(convoy.get().phase, 'slowing');
  assert.equal(convoy.get().speed, CONVOY_SLOW_SPEED);

  // Player falls 60m behind -> convoy holds at 0 speed
  const c2 = convoy.get();
  const distBeforeHold = c2.distAlong;
  convoy.step(0.5, c2.X + 60, c2.Z, true);
  assert.equal(convoy.get().phase, 'holding');
  assert.equal(convoy.get().speed, 0);
  assert.equal(convoy.get().distAlong, distBeforeHold);

  // Player close but exits car -> convoy still holds
  convoy.step(0.5, c2.X, c2.Z, false);
  assert.equal(convoy.get().phase, 'holding');
  assert.equal(convoy.get().speed, 0);

  // Player regroups in vehicle -> resumes cruising until arrival
  let arrivedCount = 0;
  // (a step is at most 0.1 s; the way now follows the real streets, so the limit comes from its length)
  const steps = Math.ceil(convoy.get().totalLength / (CONVOY_CRUISE_SPEED * 0.1)) + 5;
  for (let i = 0; i < steps; i++) {
    const cur = convoy.get();
    const res = convoy.step(0.25, cur.X, cur.Z, true);
    if (res.justArrived) arrivedCount++;
    if (cur.phase === 'arrived') break;
  }
  assert.equal(convoy.get().phase, 'arrived');
  assert.equal(arrivedCount, 1);
  convoy.clear();
});

test('Delivery custody (fac_mogul_supply): cannot deliver without collecting item, carriedItem survives reload', () => {
  const h = makeEnv();
  const ms = createMissionsStore(h.env);
  ms.startMission('fac_mogul_supply');

  const mama = MISSION_DESTINATIONS['mama-chidi'];
  const plaza = MISSION_DESTINATIONS['estate-plaza'];

  // Skip attempt: trying to deliver at Estate Plaza without collecting manifest
  const skipDeliver = ms.recordEvent({
    type: 'interact',
    objectiveId: 'fac_mogul_supply_signoff',
    districtId: plaza.districtId,
    x: plaza.x,
    z: plaza.z,
    inVehicle: false,
  });
  assert.equal(skipDeliver.ok, false);

  // Collect manifest at Mama Chidi's
  const collected = ms.recordEvent({
    type: 'interact',
    objectiveId: 'fac_mogul_supply_shop',
    districtId: mama.districtId,
    x: mama.x,
    z: mama.z,
    inVehicle: false,
  });
  assert.equal(collected.ok, true);
  assert.equal(ms.get().activeProgress?.carriedItem?.id, 'wholesale_manifest');

  // Reload mid-delivery -> carriedItem and step 1 persist
  const snap = ms.snapshot();
  const msReloaded = createMissionsStore(h.env);
  msReloaded.hydrate(snap);
  assert.equal(msReloaded.get().activeProgress?.carriedItem?.id, 'wholesale_manifest');
  assert.equal(msReloaded.currentObjective()?.index, 1);

  // Reach Estate Plaza -> Deliver manifest
  assert.equal(
    msReloaded.recordEvent({ type: 'position', districtId: plaza.districtId, x: plaza.x, z: plaza.z, inVehicle: false }).ok,
    true,
  );
  const delivered = msReloaded.recordEvent({
    type: 'interact',
    objectiveId: 'fac_mogul_supply_signoff',
    districtId: plaza.districtId,
    x: plaza.x,
    z: plaza.z,
    inVehicle: false,
  });
  assert.equal(delivered.ok, true);
  assert.equal(msReloaded.get().activeProgress, null);
  assert.equal(h.credits.length, 1);
  assert.equal(h.getWallet(), 25_000 + 16_000);
});

test('All 8 seeded career missions complete end-to-end through ordered objectives with skip guard, reload resume, and single payout', () => {
  for (const seed of seededFactionMissions()) {
    const h = makeEnv();
    const ms = createMissionsStore(h.env);

    const started = ms.startMission(seed.id);
    assert.equal(started.ok, true, `start ${seed.id}`);
    assert.ok(seed.objectives.length >= 2, `${seed.id} has >= 2 ordered objectives`);

    // Attempt to skip straight to the final objective from Step 0 -> must fail
    const finalStep = seed.objectives[seed.objectives.length - 1];
    const finalDest = MISSION_DESTINATIONS[finalStep.placeId];
    const skipAttempt = ms.completeActiveMission({
      districtId: finalDest.districtId,
      x: finalDest.x,
      z: finalDest.z,
      withTeamExecute: true,
    });
    assert.equal(skipAttempt.ok, false, `${seed.id} blocks skipping to final step`);
    assert.equal(h.credits.length, 0, `${seed.id} pays nothing on skip`);

    // Walk/drive through every objective in order, testing reload mid-mission
    let activeStore = ms;
    let reloadedOnce = false;
    while (activeStore.activeMission()) {
      const cur = activeStore.currentObjective()!;
      const d = cur.dest;

      if (!reloadedOnce && cur.index === 1) {
        reloadedOnce = true;
        const snap = activeStore.snapshot();
        const nextStore = createMissionsStore(h.env);
        nextStore.hydrate(snap);
        assert.equal(nextStore.activeMission()?.id, seed.id, `${seed.id} restored active after reload`);
        activeStore = nextStore;
        continue;
      }

      if (cur.step.kind === 'enter_vehicle') {
        const r = activeStore.recordEvent({
          type: 'enter_vehicle',
          vehicleId: 'street-estate-1',
          districtId: d.districtId,
          x: d.x,
          z: d.z,
        });
        assert.equal(r.ok, true, `${seed.id} enter_vehicle`);
      } else if (cur.step.kind === 'formation') {
        const r = activeStore.recordEvent({
          type: 'formation_ready',
          districtId: d.districtId,
          x: d.x,
          z: d.z,
          inVehicle: true,
        });
        assert.equal(r.ok, true, `${seed.id} formation`);
      } else if (cur.step.kind === 'escort_convoy') {
        const r = activeStore.recordEvent({
          type: 'convoy_arrived',
          districtId: d.districtId,
          x: d.x,
          z: d.z,
        });
        assert.equal(r.ok, true, `${seed.id} escort_convoy`);
      } else if (cur.step.kind === 'park_in_bay') {
        const r = activeStore.recordEvent({
          type: 'park_in_bay',
          districtId: d.districtId,
          x: d.x,
          z: d.z,
          inVehicle: true,
          speed: 0,
        });
        assert.equal(r.ok, true, `${seed.id} park_in_bay`);
      } else if (cur.step.kind === 'reach_location') {
        const r = activeStore.recordEvent({
          type: 'position',
          districtId: d.districtId,
          x: d.x,
          z: d.z,
          inVehicle: Boolean(cur.step.requireInVehicle),
        });
        assert.equal(r.ok, true, `${seed.id} reach_location`);
      } else if (cur.step.kind === 'stage_perform') {
        const r = activeStore.recordEvent({
          type: 'stage_complete',
          objectiveId: cur.step.id,
          districtId: d.districtId,
          x: d.x,
          z: d.z,
        });
        assert.equal(r.ok, true, `${seed.id} stage_perform`);
      } else {
        const r = activeStore.recordEvent({
          type: 'interact',
          objectiveId: cur.step.id,
          districtId: d.districtId,
          x: d.x,
          z: d.z,
          inVehicle: false,
        });
        assert.equal(r.ok, true, `${seed.id} ${cur.step.kind}`);
      }
    }

    assert.equal(h.credits.length, 1, `${seed.id} paid exactly once`);
    assert.equal(h.getWallet(), 25_000 + seed.rewardNaira, `${seed.id} exact reward credited`);

    // Repeated completion attempt after finishing -> rejected, no duplicate payout
    const repeat = activeStore.completeActiveMission({
      x: finalDest.x,
      z: finalDest.z,
      districtId: finalDest.districtId,
    });
    assert.equal(repeat.ok, false, `${seed.id} blocks repeat completion`);
    assert.equal(h.credits.length, 1, `${seed.id} still exactly one credit`);
  }
});
