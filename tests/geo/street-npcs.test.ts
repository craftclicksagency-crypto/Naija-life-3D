import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNpcLod,
  createNpcRuntime,
  stepNpc,
  triggerNpcGreeting,
  wrapAngle,
  type NpcSpec,
  type StepNpcEnv,
} from '../../apps/client/src/gameplay/streetNpcsCore.ts';

function makeTestSpec(overrides: Partial<NpcSpec> = {}): NpcSpec {
  return {
    id: 'npc_test_amina',
    name: 'Amina',
    district: 'abuja-estate',
    assetId: 'woman_muslim',
    gender: 'female',
    walkSpeed: 1.85,
    startDelaySec: 1.0,
    greetingLine: 'Amina: "Good day!"',
    stops: [
      { id: 'stop_a', label: 'Left sidewalk', x: -8.2, z: 6.5, faceYaw: 0, activity: 'browse_shop', pauseSec: 2.0 },
      { id: 'stop_b', label: 'Right sidewalk', x: 4.9, z: 6.5, faceYaw: Math.PI, activity: 'greet_npc', pauseSec: 2.0 },
    ],
    legPaths: [
      [
        { x: -5.8, z: 6.5, crossingEntry: true },
        { x: 3.2, z: 6.5, isCrossing: true },
        { x: 4.9, z: 6.5 },
      ],
      [
        { x: 3.2, z: 6.5, crossingEntry: true },
        { x: -5.8, z: 6.5, isCrossing: true },
        { x: -8.2, z: 6.5 },
      ],
    ],
    ...overrides,
  };
}

function baseEnv(overrides: Partial<StepNpcEnv> = {}): StepNpcEnv {
  return {
    vehicles: [],
    groundY: () => 0.2,
    canStand: () => true,
    activeMissionPlaceId: null,
    isCarriageway: (x) => x > -5.2 && x < 2.5,
    ...overrides,
  };
}

test('NPC obeys staggered start delay, walks at stride-matched speed, pauses for activity, and loops', () => {
  const spec = makeTestSpec({ startDelaySec: 1.0 });
  const rt = createNpcRuntime(spec, () => 0.2);
  const env = baseEnv();

  assert.equal(rt.phase, 'initial_delay');
  // Step 0.5s in 0.1s ticks: still in initial delay
  for (let i = 0; i < 5; i++) stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.phase, 'initial_delay');
  assert.equal(rt.animation, 'idle');

  // Step another 0.6s past 1.0s: begins walking
  for (let i = 0; i < 6; i++) stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.phase, 'walking');

  // Step while walking and verify horizontal speed matches walkSpeed (prevents foot sliding)
  stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.animation, 'walk');
  const speed = Math.hypot(rt.vx, rt.vz);
  assert.ok(Math.abs(speed - spec.walkSpeed) < 0.05, `expected speed ~${spec.walkSpeed}, got ${speed}`);

  // Run until arrival at stop_b
  for (let i = 0; i < 120 && rt.phase !== 'activity'; i++) {
    stepNpc(rt, spec, 0.1, env);
  }
  assert.equal(rt.phase, 'activity');
  assert.equal(rt.stopIndex, 1);
  assert.equal(rt.animation, 'idle');
  assert.equal(Math.hypot(rt.vx, rt.vz), 0);

  // After activity pause finishes, resumes walking back toward stop_a
  for (let i = 0; i < 25; i++) stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.phase, 'walking');
});

test('NPC waits at designated crossing when a vehicle blocks or approaches, then continues when clear', () => {
  const spec = makeTestSpec({ startDelaySec: 0 });
  const rt = createNpcRuntime(spec, () => 0.2);

  // Move right up to the crossing entry
  const clearEnv = baseEnv();
  for (let i = 0; i < 12; i++) stepNpc(rt, spec, 0.1, clearEnv);

  // Place a vehicle blocking the crossing at x = -1.2, z = 6.5
  const blockedEnv = baseEnv({
    vehicles: [{ id: 'car1', x: -1.2, z: 6.5, yaw: 0, length: 4.5, width: 2.0, speed: 6.0 }],
  });

  for (let i = 0; i < 10; i++) stepNpc(rt, spec, 0.1, blockedEnv);
  assert.equal(rt.phase, 'waiting_vehicle');
  assert.equal(rt.animation, 'idle');
  assert.ok(rt.x <= -5.2, `pedestrian must wait on sidewalk/kerb before carriageway, got x=${rt.x}`);

  // Remove the blocking vehicle -> after hysteresis (~0.35s) pedestrian resumes crossing
  for (let i = 0; i < 6; i++) stepNpc(rt, spec, 0.1, clearEnv);
  assert.equal(rt.phase, 'walking');
  assert.equal(rt.animation, 'walk');
});

test('NPC never walks through blocked obstacle or parked car and stays off carriageway when sidestepping', () => {
  const spec = makeTestSpec({
    startDelaySec: 0,
    stops: [
      { id: 's0', label: 'Start', x: -8.2, z: 0, faceYaw: 0, activity: 'stroll_pause', pauseSec: 2 },
      { id: 's1', label: 'End', x: -8.2, z: -10, faceYaw: 0, activity: 'stroll_pause', pauseSec: 2 },
    ],
    legPaths: [[{ x: -8.2, z: -10 }], [{ x: -8.2, z: 0 }]],
  });
  const rt = createNpcRuntime(spec, () => 0.2);

  // Solid wall blocking z <= -2
  const wallEnv = baseEnv({
    canStand: (_id, _x, _y, z) => z > -2.0,
  });

  for (let i = 0; i < 40; i++) stepNpc(rt, spec, 0.1, wallEnv);
  assert.ok(rt.z > -2.0, `NPC should stop before wall at z=-2, got z=${rt.z}`);
  assert.equal(rt.animation, 'idle');
});

test('Greeting pauses routine, turns NPC to face player, then resumes automatically', () => {
  const spec = makeTestSpec({ startDelaySec: 0 });
  const rt = createNpcRuntime(spec, () => 0.2);
  const env = baseEnv();

  stepNpc(rt, spec, 0.2, env);
  assert.equal(rt.phase, 'walking');

  // Player greets from the south (+z)
  const playerX = rt.x;
  const playerZ = rt.z + 2.0;
  triggerNpcGreeting(rt, playerX, playerZ, 2.0);
  assert.equal(rt.phase, 'greeting_player');

  for (let i = 0; i < 10; i++) stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.phase, 'greeting_player');
  assert.equal(rt.animation, 'idle');
  assert.equal(Math.hypot(rt.vx, rt.vz), 0);

  // Expected yaw toward +z is 0 rad
  const expectedYaw = Math.atan2(playerX - rt.x, playerZ - rt.z);
  assert.ok(Math.abs(wrapAngle(rt.yaw - expectedYaw)) < 0.08, `expected yaw ~${expectedYaw}, got ${rt.yaw}`);

  // After 2.0s total, routine resumes
  for (let i = 0; i < 12; i++) stepNpc(rt, spec, 0.1, env);
  assert.equal(rt.phase, 'walking');
});

test('Mission-critical NPC stays in predictable mission zone while mission targets that place', () => {
  const spec = makeTestSpec({
    startDelaySec: 0,
    missionZone: { placeIds: ['mama-chidi'], anchorX: -8.2, anchorZ: 6.5, maxRadius: 4.0 },
  });
  const rt = createNpcRuntime(spec, () => 0.2);
  rt.phase = 'activity';
  rt.timer = 0.2;

  const pinnedEnv = baseEnv({ activeMissionPlaceId: 'mama-chidi' });
  for (let i = 0; i < 30; i++) stepNpc(rt, spec, 0.1, pinnedEnv);

  // Should stay pinned at stop_a because stop_b is 13.1m away (> maxRadius 4.0)
  assert.equal(rt.phase, 'activity');
  assert.ok(Math.hypot(rt.x - (-8.2), rt.z - 6.5) <= 4.0);

  // Once mission clears, NPC resumes walking to stop_b
  const freeEnv = baseEnv({ activeMissionPlaceId: null });
  for (let i = 0; i < 30; i++) stepNpc(rt, spec, 0.1, freeEnv);
  assert.equal(rt.phase, 'walking');
});

test('Low preset caps active crowd at 4 and throttles distant NPCs', () => {
  assert.deepEqual(computeNpcLod(10, 'low', 0), { visible: true, animStride: 1, simInterval: 0 });
  assert.deepEqual(computeNpcLod(30, 'low', 2), { visible: true, animStride: 2, simInterval: 0.033 });
  assert.deepEqual(computeNpcLod(50, 'low', 3), { visible: true, animStride: 4, simInterval: 0.066 });
  // 5th NPC (rank 4) is capped on Low preset
  assert.deepEqual(computeNpcLod(12, 'low', 4), { visible: false, animStride: 0, simInterval: 0.5 });
  // 5th NPC is visible on Medium/High preset
  assert.deepEqual(computeNpcLod(12, 'medium', 4), { visible: true, animStride: 1, simInterval: 0 });
  // Beyond Low activeRadius (55m), hidden & paused
  assert.deepEqual(computeNpcLod(60, 'low', 0), { visible: false, animStride: 0, simInterval: 0.5 });
});

test('a resident clears a flat obstacle without walking in place or entering the road', () => {
  const spec = makeTestSpec({ startDelaySec: 0, legPaths: [[{x:4.9,z:6.5}],[]] });
  const rt = createNpcRuntime(spec, () => 0);
  const env = baseEnv({
    canStand: (_id,x,_y,z) => x < -7.5 || x > -7 || Math.abs(z-6.5) > 0.42,
    isCarriageway: (_x,z) => z < 6,
  });
  for (let i=0;i<70;i++) {
    stepNpc(rt,spec,0.05,env);
    assert.ok(rt.z >= 6);
    assert.ok(env.canStand(rt.id,rt.x,rt.y,rt.z));
  }
  assert.ok(rt.x > -5);
});

test('arrival does not snap a pedestrian into an occupied stop', () => {
  const spec = makeTestSpec({startDelaySec:0});
  const rt = createNpcRuntime(spec,()=> .2);
  const destination = spec.stops[1];
  rt.waypointIndex = spec.legPaths[0].length - 1;
  rt.x = destination.x - .2;
  rt.z = destination.z;
  stepNpc(rt,spec,.05,baseEnv({
    canStand: (_,x,_y,z)=>Math.hypot(x-destination.x,z-destination.z) > .1,
  }));
  assert.equal(rt.x, destination.x - .2);
  assert.equal(rt.phase,'activity');
});
