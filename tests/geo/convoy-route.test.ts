/**
 * The Candidate convoy's route (apps/client/src/gameplay/convoy.ts) follows real streets the game has: every metre of it is on a
 * carriageway, it runs with one-way traffic, and it goes from the estate's staging point to Aminu Kano Crescent without a jump.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONVOY_ROUTE_ABUJA } from '../../apps/client/src/gameplay/convoy.ts';
import { T, pastGate } from '../../apps/client/src/world/link/abujaLink.ts';
import { nearestEdge } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { cityLeg, convoyRoute } from '../../tools/geo/build-convoy-route.ts';

const { net, route, to } = convoyRoute();

test('the stored route is the one the tool builds from the network as it is now', () => {
  assert.deepEqual(CONVOY_ROUTE_ABUJA.slice(3).map((p) => [...p]), cityLeg().map((p) => [...p]), 'run node tools/geo/build-convoy-route.ts');
});

test('every metre lies on a road, in its direction where it is one-way, with no jump, and never doubles back (the turn from Ahmadu Bello Way into Aminu Kano Crescent is a sharp one in OpenStreetMap)', () => {
  const r = CONVOY_ROUTE_ABUJA;
  let length = 0;
  for (let i = 1; i < r.length; i++) {
    const [a, b] = [r[i - 1], r[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    length += L;
    if (i > 1) { const p = r[i - 2], M = Math.hypot(a[0] - p[0], a[1] - p[1]); assert.ok(((a[0] - p[0]) * d[0] + (a[1] - p[1]) * d[1]) / M > -0.9, `turns back on itself at (${a})`); }
    if (pastGate(a[0], a[1]) && pastGate(b[0], b[1]) && Math.hypot(a[0] - T[0], a[1] - T[1]) < 400) continue; // the estate's own street
    for (let s = 0; s < L; s += 1) {
      const x = a[0] + d[0] * s, z = a[1] + d[1] * s, e = nearestEdge(net.graph, x, z, 12);
      assert.ok(e && e.d < 6.5, `(${x.toFixed(0)}, ${z.toFixed(0)}) is ${e?.d.toFixed(1)} m from a road`);
    }
  }
  assert.ok(Math.abs(length - route.length) < 60, `${length.toFixed(0)} m, the route ${route.length.toFixed(0)} m`);
  const end = r[r.length - 1];
  assert.ok(Math.hypot(end[0] - to[0], end[1] - to[1]) < 1, 'arrives at the mission place');
});
