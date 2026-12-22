import test from 'node:test';
import assert from 'node:assert/strict';
import { inputManager } from '../../apps/client/src/engine/input/InputManager.ts';
import { SteeringWheel, WHEEL_LOCK } from '../../apps/client/src/engine/input/steeringWheel.ts';

const drive = () => { const i = inputManager.sampleInput(true); return { steer: i.moveX, throttle: i.moveZ }; };
const at = (a: number, r = 50): [number, number] => [r * Math.sin(a), -r * Math.cos(a)]; // from the top, clockwise
const turn = (w: SteeringWheel, id: number, from: number, to: number) => { for (let i = 1; i <= 24; i++) w.move(id, ...at(from + ((to - from) * i) / 24)); };
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${message ?? ''} ${a} ≈ ${b}`);

test('the wheel steers by how far it is turned, whichever part is gripped, and centres when let go', () => {
  const w = new SteeringWheel(inputManager);
  for (const grip of [0, Math.PI, -2]) {
    w.start(1, ...at(grip));
    near(drive().steer, 0, 'gripping it does not steer');
    turn(w, 1, grip, grip + WHEEL_LOCK / 2);
    near(drive().steer, 0.5, 'half right');
    turn(w, 1, grip + WHEEL_LOCK / 2, grip - WHEEL_LOCK / 2);
    near(drive().steer, -0.5, 'half left');
    w.end(1);
    near(drive().steer, 0, 'let go');
  }
});
test('past full lock it stops, and turning back responds at once; a second finger does not take it over', () => {
  const w = new SteeringWheel(inputManager);
  w.start(1, ...at(0));
  turn(w, 1, 0, WHEEL_LOCK * 1.5);
  near(drive().steer, 1);
  turn(w, 1, WHEEL_LOCK * 1.5, WHEEL_LOCK * 1.25);
  near(drive().steer, 0.75);
  assert.equal(w.start(2, ...at(0)), false);
  w.end(2);
  assert.ok(w.held);
  w.release();
});
test('pedals: gas, brake, the brake wins; a menu lets go of them and straightens the wheel', () => {
  const w = new SteeringWheel(inputManager);
  inputManager.wheel.gas = true;
  near(drive().throttle, 1);
  inputManager.wheel.brake = true;
  near(drive().throttle, -1);
  w.start(1, ...at(0)); turn(w, 1, 0, 1);
  inputManager.clearAllInputs();
  near(drive().steer, 0); near(drive().throttle, 0);
  w.move(1, ...at(1.1));
  near(drive().steer, 0, 'carries on from straight ahead');
  turn(w, 1, 1.1, 1.1 + WHEEL_LOCK / 4);
  near(drive().steer, 0.25);
  w.release();
});
test('wheel and pedals do nothing on foot', () => {
  inputManager.wheel.gas = true; inputManager.wheel.steer = 1;
  const i = inputManager.sampleInput();
  near(i.moveX, 0); near(i.moveZ, 0);
  inputManager.clearAllInputs();
});
