import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NEEDS_FLOOR, NEEDS_MAX_CATCH_UP_HOURS, NEEDS_RATE_PER_HOUR, NEEDS_START, SATIETY,
  afterEating, afterSleeping, freshNeeds, isNeedsState, needsAt,
} from '../../packages/shared/src/needs.ts';
// the server's rules (Crusher's M1, apps/server/game): the client must agree with them until the server is the authority
import * as server from '../../apps/server/game/needs.mjs';
import { MEALS } from '../../apps/server/game/catalogue.mjs';

const H = 3_600_000;

test('the client keeps the server rules for hunger and energy', () => {
  for (const k of ['hunger', 'energy'] as const) {
    assert.equal(NEEDS_START[k], server.START[k], `start ${k}`);
    assert.equal(NEEDS_RATE_PER_HOUR[k], server.RATE_PER_HOUR[k], `rate ${k}`);
  }
  assert.equal(NEEDS_FLOOR, server.FLOOR);
  assert.equal(NEEDS_MAX_CATCH_UP_HOURS, server.MAX_CATCH_UP_HOURS);
  for (const [id, meal] of Object.entries(MEALS as Record<string, { satiety: number }>)) assert.equal(SATIETY[id], meal.satiety, `satiety ${id}`);
  assert.equal(server.EFFECTS.sleep(3).energy, 36, 'sleep is +12 energy an hour on both sides');
});

test('decay, the floor and the catch-up cap give the same values as the server', () => {
  const start = freshNeeds(0);
  for (const hours of [0, 1, 2.5, 5, 8, 30, 72]) {
    const c = needsAt(start, hours * H);
    const s = server.catchUp({ ...server.START }, 0, hours * H);
    assert.equal(c.hunger, s.hunger, `hunger after ${hours} h`);
    assert.equal(c.energy, s.energy, `energy after ${hours} h`);
  }
  // three days away: capped at 8 hours, never below the floor
  const away = needsAt({ hunger: 30, energy: 26, asOf: 0 }, 72 * H);
  assert.deepEqual([away.hunger, away.energy], [NEEDS_FLOOR, NEEDS_FLOOR]);
  // a value already under the floor is not moved by decay
  assert.equal(needsAt({ hunger: 10, energy: 10, asOf: 0 }, 5 * H).hunger, 10);
  // a clock that went backwards changes nothing
  assert.deepEqual(needsAt({ hunger: 50, energy: 50, asOf: 10 * H }, 9 * H), { hunger: 50, energy: 50, asOf: 10 * H });
});

test('eating and sleeping', () => {
  const n = { hunger: 40, energy: 30, asOf: 0 };
  assert.equal(afterEating(n, SATIETY.jollof_pack, 0).hunger, 90);
  assert.equal(afterEating(n, SATIETY.jollof_pack, 0).energy, 30, 'eating leaves energy alone');
  assert.equal(afterEating({ ...n, hunger: 95 }, 25, 0).hunger, 100, 'capped at 100');
  assert.equal(afterSleeping(n, 9.5, 0).energy, 100, '06:30 after a night: full');
  assert.equal(afterSleeping(n, 2, 0).energy, 54);
  assert.equal(afterSleeping(n, 0.2, 0).energy, 42, 'at least one hour, as the server');
  assert.equal(afterSleeping(n, 30, 0).energy, 100, 'at most ten hours');
  // brought up to date first: two hours since the last change
  assert.equal(afterEating(n, 10, 2 * H).hunger, 38);
});

test('saved needs are read back only when whole', () => {
  assert.ok(isNeedsState({ hunger: 1, energy: 2, asOf: 3 }));
  assert.ok(!isNeedsState({ hunger: 1, energy: 'x', asOf: 3 }));
  assert.ok(!isNeedsState(undefined));
});
