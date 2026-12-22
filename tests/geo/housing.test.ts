import test from 'node:test';
import assert from 'node:assert/strict';
import { GRACE_DAYS, HOMES, newTenancy, stepRent } from '../../apps/client/src/gameplay/housing.ts';

test('owner prices (22 Dec 2026): slum rent is the cheapest, No. 12 the cheapest to buy', () => {
  assert.equal(HOMES.slum_room.weeklyRent, 3000);
  assert.equal(HOMES.no12.weeklyRent, 12000);
  assert.equal(HOMES.no12.price, 750_000);
});

test('rent is taken once a week when it falls due', () => {
  const paid: number[] = [];
  const t = newTenancy('slum_room', 'rent', 1); // paid through day 7
  assert.deepEqual(stepRent(t, 7, () => true).events, []);
  const r = stepRent(t, 8, (amount, due) => (paid.push(due), amount === 3000));
  assert.deepEqual(paid, [8]);
  assert.equal(r.tenancy?.paidThrough, 14);
  assert.equal(r.events[0].kind, 'paid');
});

test('unpaid rent: a warning, grace days, then the player is moved out', () => {
  const t = newTenancy('no12', 'rent', 1);
  const broke = () => false;
  const warn = stepRent(t, 8, broke);
  assert.equal(warn.events[0].kind, 'overdue');
  assert.equal(warn.tenancy?.overdueSince, 8);
  const later = stepRent(warn.tenancy!, 8 + GRACE_DAYS - 1, broke);
  assert.equal(later.tenancy?.overdueSince, 8, 'the grace period does not restart');
  const out = stepRent(later.tenancy!, 8 + GRACE_DAYS, broke);
  assert.equal(out.tenancy, null);
  assert.equal(out.events.at(-1)?.kind, 'moved_out');
});

test('paying late clears the warning; owned homes pay no rent', () => {
  const late = stepRent(stepRent(newTenancy('slum_room', 'rent', 1), 8, () => false).tenancy!, 9, () => true);
  assert.equal(late.tenancy?.overdueSince, null);
  assert.equal(late.tenancy?.paidThrough, 14);
  assert.deepEqual(stepRent(newTenancy('no12', 'own', 1), 100, () => { throw new Error('charged'); }).events, []);
});
