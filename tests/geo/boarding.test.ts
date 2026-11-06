/**
 * Boarding and leaving a car (apps/client/src/gameplay/boarding.ts): the standing and seated characters
 * cross-fade (no door opens: the models have none), never both fully hidden for long, and the transition ends.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boarding, BOARD_MS, EXIT_MS } from '../../apps/client/src/gameplay/boarding.ts';

test('entering: the standing character fades out at the door as the seated one fades in; then seated', () => {
  boarding.start('enter', 'taxi', 'rear_left', { x: 0, y: 0, z: 0, yaw: 0 }, 1000);
  assert.equal(boarding.standingOpacity(1000), 1);
  assert.equal(boarding.seatedOpacity('taxi', 1000), 0);
  assert.equal(boarding.seatedOpacity('other-car', 1000), 1, 'other cars unaffected');
  let gap = 0;
  for (let ms = 0; ms <= BOARD_MS; ms += 10) {
    const a = boarding.standingOpacity(1000 + ms), b = boarding.seatedOpacity('taxi', 1000 + ms);
    if (a < 0.05 && b < 0.05) gap += 10;
  }
  assert.ok(gap <= 120, `no one visible for ${gap} ms`);
  assert.equal(boarding.entering(1000 + BOARD_MS - 1), true);
  assert.equal(boarding.entering(1000 + BOARD_MS), false);
  assert.equal(boarding.seatedOpacity('taxi', 1000 + BOARD_MS), 1);
  assert.equal(boarding.standingOpacity(1000 + BOARD_MS), 0);
});

test('leaving: the seated character fades out as the standing one fades in beside the car', () => {
  boarding.start('exit', 'car-1', 'driver', undefined, 5000);
  assert.equal(boarding.seatedOpacity('car-1', 5000), 1);
  assert.equal(boarding.standingOpacity(5000), 0);
  assert.equal(boarding.exiting(5000 + EXIT_MS / 2), true);
  assert.equal(boarding.seatedOpacity('car-1', 5000 + EXIT_MS), 0);
  assert.equal(boarding.standingOpacity(5000 + EXIT_MS), 1);
  boarding.clear();
  assert.equal(boarding.standingOpacity(), 1);
  assert.equal(boarding.active(), false);
});
