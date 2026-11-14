/**
 * How a car sits on the ground (apps/client/src/world/vehicles/carPose.ts): the plane through its four tyre
 * contacts (height, pitch, roll), eased like a suspension; a placement snaps. Measured before the fix in the
 * running game (tests/perf/vehicle-diag.spec.ts): one sample under the car's centre left wheels up to 26 cm in
 * the air or 18 cm in the ground on slopes and made the body jump 13 cm in one frame at kerbs.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { groundPose, settle, SNAP_M, type CarPose } from '../../apps/client/src/world/vehicles/carPose.ts';

const W = [{ x: 0.72, z: 1.46 }, { x: -0.72, z: 1.46 }, { x: 0.71, z: -1.17 }, { x: -0.71, z: -1.17 }]; // FL FR RL RR (W201)
const R = 0.3;

/** Bottom of each tyre in the world for a pose (as FleetCar draws it: yaw, then pitch, then roll). */
function tyreBottoms(x: number, z: number, yaw: number, p: CarPose) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, p.y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.pitch, yaw, p.roll, 'YXZ')), new THREE.Vector3(1, 1, 1));
  return W.map((w) => new THREE.Vector3(w.x, R, w.z).applyMatrix4(m).add(new THREE.Vector3(0, -R, 0)));
}

test('on a slope, every tyre touches the ground (no axle floats or sinks)', () => {
  // 8 % up the slope in z, 3 % across in x, at several headings
  const ground = (x: number, z: number) => 0.08 * z + 0.03 * x + 2;
  for (const yaw of [0, 0.7, Math.PI / 2, 2.4, Math.PI, -1.2]) {
    const p = groundPose(10, 20, yaw, W, ground, 0);
    // within 2 cm (a single body plane through four contacts on a compound slope; tyres flex more than that)
    for (const b of tyreBottoms(10, 20, yaw, p)) assert.ok(Math.abs(b.y - ground(b.x, b.z)) < 0.02, `yaw ${yaw}: tyre ${(b.y - ground(b.x, b.z)).toFixed(3)} m off the ground`);
  }
  // the old way (one sample under the centre, flat): the front tyres float or sink by the slope × half the wheelbase
  const flat = { y: ground(10, 20), pitch: 0, roll: 0 };
  const err = Math.max(...tyreBottoms(10, 20, 0, flat).map((b) => Math.abs(b.y - ground(b.x, b.z))));
  assert.ok(err > 0.1, `the centre-only pose was ${err.toFixed(3)} m off`);
});

test('a kerb under one wheel: the body rises over a few frames, never jumps', () => {
  const kerb = (x: number) => (x > 0.5 ? 0.15 : 0); // a 15 cm kerb under the left wheels' line
  const cur: CarPose = { y: 0, pitch: 0, roll: 0 };
  let maxStep = 0;
  for (let i = 0; i < 60; i++) {
    const before = cur.y;
    // the car drifts left over the kerb line
    const x = -0.4 + i * 0.02;
    settle(cur, groundPose(x, 0, 0, W, (gx) => kerb(gx), 0), 1 / 60);
    maxStep = Math.max(maxStep, Math.abs(cur.y - before));
  }
  assert.ok(maxStep < 0.03, `largest step ${maxStep.toFixed(3)} m per frame`);
  assert.ok(cur.roll > 0.05, 'left side up on the kerb');
});

test('a placement (teleport) is taken at once; tilt is capped', () => {
  const cur: CarPose = { y: 0, pitch: 0, roll: 0 };
  settle(cur, { y: SNAP_M + 2, pitch: 0.1, roll: 0 }, 1 / 60);
  assert.equal(cur.y, SNAP_M + 2);
  const cliff = groundPose(0, 0, 0, W, (_x, z) => (z > 0 ? 5 : 0), 0);
  assert.ok(Math.abs(cliff.pitch) <= 0.35 + 1e-9);
  // unknown ground under a wheel on flat ground: falls back to the centre, flat
  const p = groundPose(0, 0, 0, W, (x) => (x > 0 ? NaN : 1), 7);
  assert.deepEqual([p.pitch, p.roll], [0, 0]);
});

test('graceful fallback when 1 or 2 wheel samples return NaN on a slope (no snap to flat 0)', () => {
  const slope = (x: number, z: number) => 0.08 * z + 0.04 * x + 3;
  const full = groundPose(10, 20, 0, W, slope, 0);
  // 1 wheel returns NaN (FL at x > 10.5, z > 21): falls back to centre height, keeping smooth pitch and roll
  const oneNan = groundPose(10, 20, 0, W, (x, z) => (x > 10.5 && z > 21 ? NaN : slope(x, z)), 0);
  assert.ok(Number.isFinite(oneNan.y) && Math.abs(oneNan.y - full.y) < 0.05, `1 NaN wheel y=${oneNan.y} vs ${full.y}`);
  assert.ok(oneNan.pitch < -0.02, `1 NaN wheel retains uphill pitch (${oneNan.pitch})`);
  assert.ok(oneNan.roll > 0.01, `1 NaN wheel retains roll (${oneNan.roll})`);
  // 2 front wheels return NaN (z > 21): rear wheels + centre still give continuous uphill pitch instead of snapping to 0
  const twoNan = groundPose(10, 20, 0, W, (x, z) => (z > 21 ? NaN : slope(x, z)), 0);
  assert.ok(Number.isFinite(twoNan.y) && Math.abs(twoNan.y - full.y) < 0.08, `2 NaN wheels y=${twoNan.y} vs ${full.y}`);
  assert.ok(twoNan.pitch < -0.02, `2 NaN wheels retains uphill pitch (${twoNan.pitch})`);
});
