import test from 'node:test';
import assert from 'node:assert/strict';
import { CAREER_PILLARS, roleTitleForPillar, type CareerPillar } from '../../packages/shared/src/character.ts';

test('CAREER_PILLARS defines all 5 power pillars and roleTitleForPillar scales with clout', () => {
  const keys = Object.keys(CAREER_PILLARS) as CareerPillar[];
  assert.deepEqual(keys.sort(), ['cartel', 'celebrity', 'mogul', 'politician', 'security']);
  assert.equal(roleTitleForPillar('celebrity', 100), 'Rising Starboy');
  assert.equal(roleTitleForPillar('celebrity', 250), 'Chart-Topping Act');
  assert.equal(roleTitleForPillar('celebrity', 800), 'Afrobeats Megastar');
  assert.equal(roleTitleForPillar('politician', 50), 'Ward Councillor');
  assert.equal(roleTitleForPillar('politician', 900), 'Federal Minister');
  assert.equal(roleTitleForPillar('mogul', 50), 'Street Trader');
  assert.equal(roleTitleForPillar('mogul', 900), 'Abuja Conglomerate Mogul');
  assert.equal(roleTitleForPillar('cartel', 50), 'Street Runner');
  assert.equal(roleTitleForPillar('cartel', 900), 'Cartel Kingpin');
  assert.equal(roleTitleForPillar('security', 50), 'Estate Guard');
  assert.equal(roleTitleForPillar('security', 900), 'Tactical Commander');
});

test('every CareerPillar has sorted ascending clout tiers and non-empty metadata', () => {
  for (const spec of Object.values(CAREER_PILLARS)) {
    assert.ok(spec.label.length > 0);
    assert.ok(spec.badge.length > 0);
    assert.ok(spec.tiers.length >= 2);
    for (let i = 1; i < spec.tiers.length; i++) {
      assert.ok(spec.tiers[i].minClout > spec.tiers[i - 1].minClout);
    }
    assert.equal(roleTitleForPillar(spec.id, 0), spec.defaultRoleTitle);
    assert.equal(roleTitleForPillar(spec.id, 10_000), spec.topRoleTitle);
  }
});
