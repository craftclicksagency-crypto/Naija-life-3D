import assert from 'node:assert/strict';
import test from 'node:test';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';

test('PhysicsWorld claim/clearIfOwner prevents unmounting scene cleanup from wiping newly mounted Wuse II groundSampler', () => {
  const pw = new PhysicsWorld();

  // 1. Abuja Estate mounts and claims ownership
  pw.claim('abuja-estate');
  pw.groundSampler = () => 0.18;
  assert.equal(pw.owner, 'abuja-estate');
  assert.equal(pw.getGroundHeight(0, 0), 0.18);

  // 2. Wuse II mounts synchronously in useLayoutEffect and claims ownership
  pw.claim('wuse-2');
  pw.groundSampler = (x, z) => (x < -1000 && z < -900 ? -7.973 : -5.151);
  assert.equal(pw.owner, 'wuse-2');
  assert.equal(pw.getGroundHeight(-1802.25, -1020.27), -7.973);

  // 3. Abuja Estate's stale cleanup runs after Wuse II mounted: must NOT wipe Wuse II!
  pw.clearIfOwner('abuja-estate');
  assert.equal(pw.owner, 'wuse-2');
  assert.ok(pw.groundSampler, 'Wuse II groundSampler must survive Abuja Estate unmount cleanup');
  assert.equal(pw.getGroundHeight(-1802.25, -1020.27), -7.973);

  // 4. Only Wuse II itself can clear its own physics state
  pw.clearIfOwner('wuse-2');
  assert.equal(pw.owner, null);
  assert.equal(pw.groundSampler, null);
});
