/**
 * Arcade car model (apps/client/src/gameplay/carPhysics.ts): accelerates to a city speed limit,
 * brakes without flipping direction, reverses slowly, steers right with positive input, stops at
 * the road boundary and is pushed out of obstacles. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SALOON, stepCar, type CarState } from '../../apps/client/src/gameplay/carPhysics.ts';

const open = { drivable: () => true, resolve: () => false };
const run = (c: CarState, throttle: number, steer: number, seconds: number, env = open) => { for (let t = 0; t < seconds; t += 1 / 60) stepCar(c, { throttle, steer }, 1 / 60, SALOON, env); };

test('throttle, speed limit, braking and reverse', () => {
  const c: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  run(c, 1, 0, 10);
  assert.ok(c.speed <= SALOON.maxSpeed + 1e-9 && c.speed > SALOON.maxSpeed * 0.9, `${c.speed}`);
  assert.ok(c.z > 50 && Math.abs(c.x) < 1e-6, 'drives along +z (yaw 0)');
  run(c, -1, 0, 0.5);
  assert.ok(c.speed >= 0, 'braking does not flip direction');
  run(c, -1, 0, 3);
  assert.ok(c.speed < 0 && c.speed >= -SALOON.maxReverse - 1e-9, `reverse ${c.speed}`);
  run(c, 0, 0, 5);
  assert.ok(Math.abs(c.speed) < 0.05, 'rolls to a stop');
});

test('positive steer turns right (clockwise from above: +z heading turns toward -x)', () => {
  const c: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  run(c, 1, 1, 2);
  assert.ok(c.x < -0.5, `x ${c.x}`);
});

test('road boundary stops the car; obstacles push it back and slow it', () => {
  const c: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  run(c, 1, 0, 5, { drivable: (_x, z) => z < 20, resolve: () => false });
  assert.ok(c.z < 20 && c.speed === 0, `${c.z} ${c.speed}`);
  const d: CarState = { x: 0, z: 0, yaw: 0, speed: 10, steer: 0 };
  const wall = { drivable: () => true, resolve: (p: { x: number; z: number }, r: number) => { if (p.z + r > 5) { p.z = 5 - r; return true; } return false; } };
  run(d, 1, 0, 3, wall);
  assert.ok(d.z < 5, `stays before the wall ${d.z}`);
});

test('frame-rate stable: the same drive at 15 fps and 60 fps covers the same ground', () => {
  const drive = (fps: number) => {
    const c: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
    for (let i = 0; i < 4 * fps; i++) stepCar(c, { throttle: 1, steer: i >= 2 * fps ? 0.4 : 0 }, 1 / fps, SALOON, open); // the input changes at the same moment
    return c;
  };
  const a = drive(60), b = drive(15);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.6, `${a.x.toFixed(2)},${a.z.toFixed(2)} vs ${b.x.toFixed(2)},${b.z.toFixed(2)}`);
  assert.ok(Math.abs(a.speed - b.speed) < 0.2);
  // a long frame (a hitch) is simulated in steps: a fast car does not pass through a thin wall
  const c: CarState = { x: 0, z: 0, yaw: 0, speed: 15, steer: 0 };
  const thin = { drivable: () => true, resolve: (p: { x: number; z: number }, r: number) => { if (p.z + r > 10 && p.z - r < 10.3) { p.z = 10 - r; return true; } return false; } };
  stepCar(c, { throttle: 1, steer: 0 }, 0.25, SALOON, thin);
  stepCar(c, { throttle: 1, steer: 0 }, 0.25, SALOON, thin);
  assert.ok(c.z < 10, `stopped at the wall, z ${c.z}`);
});

test('pedals ease in: a tap creeps (parking), holding pulls; acceleration is strongest from rest', () => {
  const c: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  stepCar(c, { throttle: 1, steer: 0 }, 0.1, SALOON, open);
  assert.ok(c.speed > 0 && c.speed < 0.35, `tap ${c.speed}`);
  run(c, 1, 0, 1.5);
  const early = c.speed;
  run(c, 1, 0, 1.5);
  const gainLow = early, gainHigh = c.speed - early;
  assert.ok(gainLow > gainHigh, `first 1.6 s +${gainLow.toFixed(2)}, next 1.5 s +${gainHigh.toFixed(2)}`);
});

test('collisions: a glancing scrape keeps most of the speed, a head-on hit stops the car', () => {
  const wallX = { drivable: () => true, resolve: (p: { x: number; z: number }, r: number) => { if (p.x + r > 3) { p.x = 3 - r; return true; } return false; } };
  const glance: CarState = { x: 1.9, z: 0, yaw: 0.12, speed: 10, steer: 0 }; // nearly parallel to the wall at x = 3
  run(glance, 1, 0, 0.5, wallX);
  assert.ok(glance.speed > 6, `glancing ${glance.speed}`);
  const head: CarState = { x: 0, z: 0, yaw: Math.PI / 2, speed: 10, steer: 0 }; // straight at it
  run(head, 0, 0, 0.5, wallX);
  assert.ok(Math.abs(head.speed) < 2 && head.x < 3, `head-on ${head.speed}`);
});

test('road edge: the car slides along a kerb it meets at a shallow angle, and is never stuck off the road', () => {
  const road = { drivable: (x: number) => Math.abs(x) < 4, resolve: () => false };
  const c: CarState = { x: 1.5, z: 0, yaw: -0.2, speed: 8, steer: 0 }; // drifting toward the kerb at x = −4
  run(c, 1, 0, 3, road);
  assert.ok(c.z > 15, `kept going along the road (z ${c.z.toFixed(1)})`);
  assert.ok(Math.abs(c.x) < 4);
  // a car placed off the road may crawl back on
  const off: CarState = { x: 5, z: 0, yaw: -Math.PI / 2, speed: 0, steer: 0 };
  run(off, 1, 0, 4, road);
  assert.ok(Math.abs(off.x) < 4, `back on the road (x ${off.x.toFixed(2)})`);
  // stopped head-on at the edge: reversing gets it away
  const stuck: CarState = { x: 0, z: 0, yaw: Math.PI / 2, speed: 0, steer: 0 };
  run(stuck, 1, 0, 3, road);
  const xAtEdge = stuck.x;
  run(stuck, -1, 0, 2, road);
  assert.ok(stuck.x < xAtEdge - 0.5, 'reverses away');
});

test('a narrow post beside the doors blocks lateral movement between the axles', () => {
  const car: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
  const result = stepCar(car, { throttle: 0, steer: 0 }, 1 / 60, SALOON, {
    ...open,
    resolve(p, radius) {
      const dx = p.x - 0.65, dz = p.z;
      const distance = Math.hypot(dx, dz);
      const overlap = radius + 0.16 - distance;
      if (overlap <= 0) return false;
      p.x += dx * overlap / distance;
      p.z += dz * overlap / distance;
      return true;
    },
  });
  assert.ok(result.collided);
  assert.ok(car.x < -0.15);
});

test('a slow frame covers the same road as six 60 Hz steps', () => {
  const drive = (fps: number) => {
    const car: CarState = { x: 0, z: 0, yaw: 0, speed: 0, steer: 0 };
    for (let i = 0; i < fps * 3; i++) stepCar(car, { throttle: 1, steer: 0.1 }, 1 / fps, SALOON, open);
    return car;
  };
  assert.deepEqual(drive(10), drive(60));
});

test('road edge: sliding along a kerb never turns the leading end off the road; a car parked with its nose over the edge can drive back on', () => {
  const road = { drivable: (x: number) => Math.abs(x) < 3, resolve: () => false };
  const nose = (c: CarState) => c.x + Math.sin(c.yaw) * SALOON.length * 0.45;
  for (const yaw of [0.1, 0.2, 0.3, 0.5, 0.8]) for (const steer of [0, -0.5, -1]) {
    const c: CarState = { x: 0, z: 0, yaw, speed: 8, steer: 0 };
    for (let t = 0; t < 4; t += 1 / 60) { stepCar(c, { throttle: 0.6, steer }, 1 / 60, SALOON, road); assert.ok(Math.abs(nose(c)) < 3, `yaw ${yaw}, steer ${steer}: nose at ${nose(c).toFixed(3)}`); }
  }
  // nose 10 cm over the edge, pointing a little outward: it steers back onto the road at a crawl
  const c: CarState = { x: 3.1 - Math.sin(0.5) * SALOON.length * 0.45, z: 0, yaw: 0.5, speed: 0, steer: 0 };
  assert.ok(nose(c) > 3);
  let top = 0;
  for (let t = 0; t < 4; t += 1 / 60) { const over = nose(c) > 3; stepCar(c, { throttle: 1, steer: 1 }, 1 / 60, SALOON, road); if (over) top = Math.max(top, c.speed); assert.ok(Math.abs(c.x) < 3, 'its centre stays on the road'); if (nose(c) < 2.9) break; }
  assert.ok(nose(c) < 2.9, `back on the road (nose at ${nose(c).toFixed(2)})`);
  assert.ok(top <= 2.6, `at a crawl (${top.toFixed(1)} m/s)`);
});
