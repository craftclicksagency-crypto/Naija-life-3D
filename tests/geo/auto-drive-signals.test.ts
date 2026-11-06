/**
 * Auto Drive (and the ride car, which uses it) with traffic signals and traffic (apps/client/src/gameplay/autoDrive.ts):
 * it stops before the stop line at red, keeps waiting without handing back control, goes on green; behind
 * traffic (an obstacle that moves on by itself) it waits and never pulls out to pass it. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoDriver } from '../../apps/client/src/gameplay/autoDrive.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';

type XZ = [number, number];
const path: XZ[] = Array.from({ length: 151 }, (_, i) => [0, i * 2] as XZ);
const env = { drivable: () => true, resolve: () => false };

test('a red light: stops before the line, waits (no hand-back), goes on green', () => {
  const d = new AutoDriver(path, SALOON, { cruise: 8, junction: 3, lateralAccel: 1.4, stopGap: 2.5, sensorRange: 25, blockedTimeout: 12, maxDeviation: 4, passAfter: 3 });
  const car: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  const LINE = 120;
  let green = false, minToLine = Infinity, waited = 0;
  for (let t = 0; t < 90; t += 1 / 60) {
    if (t > 60) green = true;
    const sensors = {
      isFree: () => true, onRoad: () => true,
      stopLine: (front: XZ) => (green || front[1] > LINE + 0.5 ? null : LINE - front[1]),
    };
    stepCar(car, d.update(car, 1 / 60, sensors), 1 / 60, SALOON, env);
    const front = car.z + SALOON.length / 2;
    if (!green) { minToLine = Math.min(minToLine, LINE - front); if (Math.abs(car.speed) < 0.05 && LINE - front < 3) waited += 1 / 60; }
  }
  assert.ok(minToLine >= -0.05, `crossed the line on red by ${-minToLine} m`);
  assert.ok(waited > 30, `waited ${waited.toFixed(1)} s at the line`);
  assert.equal(d.status === 'blocked', false, 'never handed back for a red light');
  assert.ok(car.z > LINE + 10, 'went on green');
});

test('behind traffic: waits and never pulls out to pass it; goes on when it moves', () => {
  const d = new AutoDriver(path, SALOON, { cruise: 8, junction: 3, lateralAccel: 1.4, stopGap: 2.5, sensorRange: 25, blockedTimeout: 12, maxDeviation: 4, passAfter: 3 });
  const car: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  let ahead = 70; // the back of a stopped traffic car
  let maxSide = 0;
  for (let t = 0; t < 70; t += 1 / 60) {
    if (t > 40) ahead += 8 / 60; // it moves on
    const sensors = {
      isFree: (x: number, z: number) => !(Math.abs(x) < 1.6 && z > ahead && z < ahead + 4.5),
      onRoad: () => true,
      soft: () => true,
    };
    stepCar(car, d.update(car, 1 / 60, sensors), 1 / 60, SALOON, env);
    maxSide = Math.max(maxSide, Math.abs(car.x));
    assert.ok(car.z + SALOON.length / 2 < ahead + 0.01, 'never into it');
  }
  assert.ok(maxSide < 0.6, `pulled out ${maxSide.toFixed(2)} m`);
  assert.equal(d.status, 'driving', 'still driving: waiting in traffic is not being blocked');
  assert.ok(car.z > 100, 'went on behind it');
});
