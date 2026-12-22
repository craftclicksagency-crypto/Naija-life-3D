import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGINS, ORIGIN_ORDER } from '../../packages/shared/src/origins.ts';
import { SATIETY } from '../../packages/shared/src/needs.ts';
import { taxiQuote } from '../../packages/shared/src/transport.ts';
import { HOMES } from '../../apps/client/src/gameplay/housing.ts';
// the meal prices and the wage as the server keeps them; tools/reconcile/game-authority.test.mjs checks they match the game
import { JOBS, MEALS } from '../../apps/server/game/catalogue.mjs';

/**
 * Starting-funds fairness check (ECO-11; MILESTONE_ACCEPTANCE_CHECKLIST "Starting funds checked against rent, deposit,
 * two meals, essential travel and a contingency"), 22 Dec 2026. A calculation from the game's own prices, not a play test.
 *
 * Every origin's starting money must cover a first week in New Dawn without the first wage:
 *  - rent: one week of Room 7 (the first week is free, so this pays the week after: on the safe side);
 *  - deposit: the game asks none (housing.ts takes rent only). Counted as 0 and printed, so a deposit rule shows up here;
 *  - two meals a day for 7 days, each the cheapest food the game sells that restores at least 25 hunger (shared/needs.ts);
 *  - essential travel: two return taxi rides a week of 3 km each way (New Dawn sits inside Wuse II's tiles; 3 km reaches
 *    across the district), priced by the game's own fare rule;
 *  - a contingency of 20% on top.
 * The meal rule, the trips and the 20% are ASSUMPTIONS for the owner to set; they are named here so they can be changed.
 */
const DEPOSIT = 0;
const MEALS_PER_DAY = 2;
const DAYS = 7;
const MEAL_MIN_SATIETY = 25;
const RIDES_PER_WEEK = 4; // two there-and-back trips
const RIDE_M = 3000;
const CONTINGENCY = 0.2;

const foods = (Object.values(MEALS) as { id: string; name: string; price: number }[]).filter((i) => (SATIETY[i.id] ?? 0) >= MEAL_MIN_SATIETY);
const cheapestMeal = foods.reduce((a, b) => (b.price < a.price ? b : a));
const rent = HOMES.slum_room.weeklyRent;
const food = cheapestMeal.price * MEALS_PER_DAY * DAYS;
const travel = taxiQuote(RIDE_M).fare * RIDES_PER_WEEK;
const needed = Math.ceil((rent + DEPOSIT + food + travel) * (1 + CONTINGENCY));

test('every origin covers a first week in New Dawn without the first wage', () => {
  console.log(`first week: rent ₦${rent}, deposit ₦${DEPOSIT}, food ₦${food} (${MEALS_PER_DAY * DAYS} × ${cheapestMeal.name} ₦${cheapestMeal.price}), travel ₦${travel} (${RIDES_PER_WEEK} × ₦${taxiQuote(RIDE_M).fare}), +${CONTINGENCY * 100}% = ₦${needed}`);
  for (const id of ORIGIN_ORDER) {
    const o = ORIGINS[id];
    console.log(`  ${o.name}: ₦${o.balance}, margin ₦${o.balance - needed}`);
    assert.ok(o.balance >= needed, `${o.name} starts with ₦${o.balance}, a first week costs ₦${needed}`);
  }
});

test('the first wage is extra, not needed to survive the week', () => {
  // the poorest start still has the week covered before Mama Chidi's ₦3,500 parcel run
  const poorest = Math.min(...ORIGIN_ORDER.map((id) => ORIGINS[id].balance));
  assert.ok(poorest >= needed);
  assert.equal(JOBS.job_parcel_01.wage, 3500);
});

test('the check uses real prices', () => {
  assert.ok(foods.length > 0, 'some food fills a meal');
  assert.ok(rent > 0 && travel > 0);
});
