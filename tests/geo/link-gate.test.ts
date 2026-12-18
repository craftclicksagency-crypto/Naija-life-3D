/**
 * The owner's gate model on the Estate Link (apps/client/src/world/link/abujaLink.ts, LINK_GATE; owner decision,
 * 16 Dec 2026: it replaces the plain arch at the gate line T). The physics (linkPhysics.ts) and the renderer
 * (LinkGate.tsx) both read these numbers, so checking them checks where the legs stand in both worlds.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GATE_AT, GATE_MD, GATE_NN, HALF_WIDTH, LINK_GATE, PROFILE, STUB, T, dE, gateLegs, type XZ,
} from '../../apps/client/src/world/link/abujaLink.ts';
import { J1_ALONG } from '../../apps/client/src/world/streetlife/estateRoads.ts';

/** Along-distance past T and lateral offset on the estate-side piece (which starts at T, direction dE). */
const onEstatePiece = (p: XZ) => {
  const dx = p[0] - T[0], dz = p[1] - T[1];
  return { a: dx * dE[0] + dz * dE[1], v: dx * -dE[1] + dz * dE[0] };
};

test('the gate stands square to the estate-side road, past the gate line', () => {
  assert.ok(Math.abs(GATE_MD[0] * dE[0] + GATE_MD[1] * dE[1] - 1) < 1e-12, 'its depth runs along the road');
  assert.ok(Math.abs(GATE_NN[0] * dE[0] + GATE_NN[1] * dE[1]) < 1e-12, 'its span runs across the road');
  const c = onEstatePiece(GATE_AT);
  assert.ok(Math.abs(c.v) < 1e-9, 'centred on the road');
  assert.equal(Math.round(c.a * 1e6) / 1e6, LINK_GATE.along);
});

test('the road through the opening stays clear: the legs stand off the carriageway and kerbs, inside the walls', () => {
  const clear = PROFILE.road + PROFILE.kerb, wall = HALF_WIDTH - PROFILE.wall;
  for (const leg of gateLegs()) {
    const vs = leg.map((p) => Math.abs(onEstatePiece(p).v));
    assert.ok(Math.min(...vs) >= clear + 0.2, `inner face ${Math.min(...vs).toFixed(2)} m from the centreline, carriageway and kerb end at ${clear} m`);
    assert.ok(Math.max(...vs) <= wall, `outer face ${Math.max(...vs).toFixed(2)} m, the walls start at ${wall} m`);
  }
  // headroom above the road (the gate is sunk so its plinth is flush): the city bus is 2.75 m high
  assert.ok((LINK_GATE.openingTop - LINK_GATE.sink) * LINK_GATE.scale > 2.75 + 3);
  // the plinth under the opening (0.070 model units) ends below the road surface
  assert.ok(LINK_GATE.sink >= 0.07);
});

test('both worlds draw the ground under the whole gate (the Wuse II world draws STUB metres past T), and it is clear of J1', () => {
  const as = gateLegs().flat().map((p) => onEstatePiece(p).a);
  assert.ok(Math.min(...as) > 0, `back face ${Math.min(...as).toFixed(2)} m past T`);
  assert.ok(Math.max(...as) < STUB, `front face ${Math.max(...as).toFixed(2)} m past T, the stub ends at ${STUB} m`);
  assert.ok(Math.max(...as) < J1_ALONG.a0, 'before the Back Lane junction');
});
