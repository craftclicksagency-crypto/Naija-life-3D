import assert from 'node:assert/strict';
import test from 'node:test';
import { fixedStepPlan } from '../../apps/client/src/engine/physics/timestep.ts';
import { SALOON, stepCar } from '../../apps/client/src/gameplay/carPhysics.ts';

test('fixed-step plan clamps invalid and long frames without losing deterministic substeps', () => {
  assert.deepEqual(fixedStepPlan(Number.NaN), { frame: 0, steps: 1, step: 0 });
  const plan = fixedStepPlan(1, 0.05, 1 / 60);
  assert.equal(plan.frame, 0.05);
  assert.equal(plan.steps, 3);
  assert.ok(Math.abs(plan.step - 1 / 60) < 1e-12);
});

test('vehicle collision accumulates bounded damage and reduces severe impact speed', () => {
  const car = { x: 0, z: 0, yaw: 0, speed: 15, steer: 0 };
  const result = stepCar(car, { throttle: 0, steer: 0 }, 1 / 60, SALOON, {
    drivable: () => true,
    resolve: (p) => { p.z = -0.1; return true; },
  });
  assert.equal(result.collided, true);
  assert.ok((car.damage ?? 0) > 0 && (car.damage ?? 0) <= 100);
  assert.ok(car.speed < 15);
});
