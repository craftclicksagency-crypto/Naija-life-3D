import test from 'node:test';
import assert from 'node:assert/strict';
import { inputManager } from '../../apps/client/src/engine/input/InputManager.ts';
import { TouchStick } from '../../apps/client/src/engine/input/touchStick.ts';

const centre = { x: 100, y: 100 };
const drive = () => { const i = inputManager.sampleInput(true); return { steer: i.moveX, throttle: i.moveZ }; };

test('thumb held on the stick while getting into a car: the car waits, then the same thumb drives it', () => {
  const s = new TouchStick(inputManager);
  s.start(1, 100, 60, centre, [1]);
  assert.ok(inputManager.sampleInput().moveZ > 0.9, 'walking forward');
  inputManager.clearAllInputs(); // what vehicleOccupancy.enter() does
  assert.ok(Math.abs(drive().throttle) < 1e-9, 'the walking push is dropped');
  s.move(1, 100, 59);
  assert.ok(Math.abs(drive().throttle) < 1e-9, 'a small thumb movement does not drive off');
  s.move(1, 100, 19);
  assert.ok(drive().throttle > 0.7, 'pushing on drives, without lifting the thumb');
  s.move(1, 140, 59);
  assert.ok(drive().steer > 0.7, 'and steers');
  s.end(1);
  assert.equal(inputManager.isTouchActive, false);
});
test('a finger that vanished without a touch end does not block the stick; a second finger does not take it over', () => {
  const s = new TouchStick(inputManager);
  s.start(1, 100, 60, centre, [1]);
  assert.equal(s.start(2, 100, 140, centre, [1, 2]), null);
  assert.ok(s.start(3, 100, 60, centre, [3]));
  s.release();
});
test('steering hard with the thumb 10 degrees low does not brake; pulling back still does', () => {
  const s = new TouchStick(inputManager), a = (10 * Math.PI) / 180;
  s.start(1, 100 + 46 * Math.cos(a), 100 + 46 * Math.sin(a), centre, [1]);
  assert.ok(Math.abs(drive().throttle) < 1e-9); assert.ok(drive().steer > 0.9);
  s.move(1, 100, 146); assert.equal(drive().throttle, -1);
  s.move(1, 100, 54); assert.equal(drive().throttle, 1);
  s.release();
});
