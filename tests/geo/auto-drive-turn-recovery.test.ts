import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoDriver, resample } from '../../apps/client/src/gameplay/autoDrive.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';

// A sharp Wuse-style junction, without map or building dependencies. Measure
// against the outgoing road itself rather than the controller's chosen target.
test('after a sharp turn, both directions recover the lane at phone and desktop frame rates', () => {
  const sensors = { isFree: () => true, onRoad: () => true };
  const env = { drivable: () => true, resolve: () => false };
  for (const fps of [15, 30, 60]) for (const degrees of [-100, 100]) {
    const angle = degrees * Math.PI / 180;
    const dx = Math.sin(angle), dz = Math.cos(angle);
    const path = resample([[0, 0], [0, 50], [80 * dx, 50 + 80 * dz]]).p;
    const driver = new AutoDriver(path, SALOON);
    const car: CarState = { x: 0, z: 0, speed: 0, yaw: 0, steer: 0 };
    const dt = 1 / fps;
    let peak = 0;
    for (let frame = 0; frame < 50 * fps && driver.status === 'driving'; frame++) {
      stepCar(car, driver.update(car, dt, sensors), dt, SALOON, env);
      const along = car.x * dx + (car.z - 50) * dz;
      if (along >= 12) peak = Math.max(peak, Math.abs(car.x * dz - (car.z - 50) * dx));
    }
    assert.equal(driver.status, 'arrived');
    assert.ok(car.x * dx + (car.z - 50) * dz > 76, 'reached the outgoing straight');
    assert.ok(peak < 0.85, `${degrees}° at ${fps} fps: ${peak} m off centre`);
  }
});
