/**
 * Multi-point turn (apps/client/src/gameplay/turnManeuver.ts): planned by simulating the real car
 * physics; a turn is only accepted when it ends facing the other way within the leg limit and the car's
 * outline never leaves the road or touches an obstacle. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outline, planTurn, TurnDriver } from '../../apps/client/src/gameplay/turnManeuver.ts';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** A straight street along z, `w` metres between kerbs, with optional blocked boxes. */
const street = (w: number, blocked: [number, number, number, number][] = []) => ({
  onRoad: (x: number, z: number) => Math.abs(x) < w / 2 && Math.abs(z) < 200,
  isFree: (x: number, z: number) => !blocked.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1),
});
const lane = (w: number): CarState => ({ x: -w / 4, z: 0, yaw: 0, speed: 0, steer: 0 }); // right-hand lane heading +z (right of travel is −x)

/** Drive a planned turn with the controller, checking the outline every step. */
function drive(c: CarState, env: ReturnType<typeof street>, side: 1 | -1) {
  const d = new TurnDriver(SALOON, wrap(c.yaw + Math.PI), side, env);
  for (let t = 0; t < 60 && d.status === 'turning'; t += 1 / 30) {
    stepCar(c, d.update(c, 1 / 30), 1 / 30, SALOON, { drivable: env.onRoad, resolve: (p) => !env.isFree(p.x, p.z) });
    for (const [x, z] of outline(SALOON, c.x, c.z, c.yaw)) { assert.ok(env.onRoad(x, z), `outline on the road (${x.toFixed(2)}, ${z.toFixed(2)})`); assert.ok(env.isFree(x, z), 'outline clear of obstacles'); }
  }
  return d;
}

test('a wide street: a turn in few legs that ends facing the other way, never over the kerb', () => {
  for (const w of [14, 10, 8]) {
    const c = lane(w);
    const plan = planTurn(c, SALOON, Math.PI, street(w));
    assert.ok(plan.ok, `${w} m street: ${plan.reason}`);
    assert.ok(plan.legs <= 5, `${w} m street: ${plan.legs} legs`);
    assert.ok(Math.abs(wrap(plan.end.yaw - Math.PI)) < 0.3);
    const d = drive(c, street(w), plan.side);
    assert.equal(d.status, 'done');
    assert.ok(Math.abs(wrap(c.yaw - Math.PI)) < 0.3);
  }
  // wider streets need no more legs than narrow ones
  const legs = [14, 8].map((w) => planTurn(lane(w), SALOON, Math.PI, street(w)).legs);
  assert.ok(legs[0] <= legs[1], `${legs}`);
});

test('a street narrower than the car is long: refused (never turned through the kerb)', () => {
  const plan = planTurn(lane(4.4), SALOON, Math.PI, street(4.4));
  assert.equal(plan.ok, false);
});

test('a parked car in the way: the turn stays clear of it or is refused', () => {
  const env = street(8, [[1.2, 2, 4, 6.5]]); // a car-sized box on the far side, just ahead
  const c = lane(8);
  const plan = planTurn(c, SALOON, Math.PI, env);
  if (plan.ok) assert.equal(drive(c, env, plan.side).status, 'done');
  // boxed in on both sides of a narrow street: refused
  const boxed = street(6.2, [[-3.1, 2.4, 3.1, 4], [-3.1, -4, 3.1, -2.4]]);
  assert.equal(planTurn(lane(6.2), SALOON, Math.PI, boxed).ok, false);
});

test('a car not clear of the kerb is not turned automatically; planning is deterministic', () => {
  assert.equal(planTurn({ x: 3.6, z: 0, yaw: 0, speed: 0, steer: 0 }, SALOON, Math.PI, street(8)).ok, false);
  assert.deepEqual(planTurn(lane(9), SALOON, Math.PI, street(9)), planTurn(lane(9), SALOON, Math.PI, street(9)));
});
