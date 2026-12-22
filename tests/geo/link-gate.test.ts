/**
 * The owner's Abuja gate at the entrance to Wuse II from New Dawn Community (apps/client/src/world/link/cityGatePlace.ts; owner
 * decision, 19 Dec 2026: it left the estate's road). The physics (linkPhysics.ts) and the renderer (CityGate.tsx) both read these
 * numbers, so checking them checks where the legs stand. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CITY_GATE, CITY_GATE_AT, CITY_GATE_BASE_Y, CITY_GATE_DIR, CITY_GATE_OSM_WAY, CITY_GATE_ROAD_Y, cityGateLegs } from '../../apps/client/src/world/link/cityGatePlace.ts';
import { D0 } from '../../apps/client/src/world/link/abujaLink.ts';
import { estateDistance } from '../../apps/client/src/world/link/estatePad.ts';
import { LANE_END } from '../../apps/client/src/world/link/newDawnLane.ts';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { analyse } from '../../tools/geo/wuse2-connectivity.ts';
import { inRing, wuse2Ring } from '../../tools/geo/wuse2-boundary.mjs';

type XZ = [number, number];
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const tile = (read('apps/client/public/geo/tiles/index.json').tiles as { id: string; base: string; bounds: { min: XZ; max: XZ } }[])
  .find((t) => CITY_GATE_AT[0] > t.bounds.min[0] && CITY_GATE_AT[0] < t.bounds.max[0] && CITY_GATE_AT[1] > t.bounds.min[1] && CITY_GATE_AT[1] < t.bounds.max[1])!;
const on = makeLayerTest(read('apps/client/public' + tile.base + 'roads.json').layers);
const way = (read('apps/client/public/geo/streets/wuse-2.json').roads as { osmId: number; name: string; oneway: boolean; width: number; xz: XZ[] }[]).find((r) => r.osmId === CITY_GATE_OSM_WAY)!;
const segD = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };

test('the gate stands square over Ibrahim Babangida Way, inside Wuse II, at the road height there', () => {
  assert.equal(way.name, 'Ibrahim Babangida Way');
  assert.ok(way.oneway, 'the inbound carriageway');
  assert.ok(Math.min(...way.xz.slice(1).map((b, i) => segD(CITY_GATE_AT, way.xz[i], b))) < 0.05, 'centred on the OpenStreetMap line');
  const i = way.xz.slice(1).findIndex((b, k) => segD(CITY_GATE_AT, way.xz[k], b) < 0.05), [a, b] = [way.xz[i], way.xz[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  assert.ok((CITY_GATE_DIR[0] * (b[0] - a[0]) + CITY_GATE_DIR[1] * (b[1] - a[1])) / L > 0.9999, 'facing the way the traffic runs');
  assert.ok(inRing(CITY_GATE_AT[0], CITY_GATE_AT[1], wuse2Ring()));
  const ground = makeGroundY(read('apps/client/public' + tile.base + 'tile.json').terrain);
  assert.ok(Math.abs(ground(...CITY_GATE_AT) - CITY_GATE_ROAD_Y) < 0.1, `road at ${ground(...CITY_GATE_AT).toFixed(2)} m`);
  assert.ok(estateDistance(CITY_GATE_AT[0], CITY_GATE_AT[1], 1000) > 300, 'well away from Abuja Estate');
});

test('every road under the gate stays clear: no leg on any carriageway or kerb, and a bus passes under it', () => {
  for (const leg of cityGateLegs()) for (let u = 0; u <= 1; u += 0.05) for (let v = 0; v <= 1; v += 0.05) {
    const p = (k: 0 | 1) => (leg[0][k] * (1 - u) + leg[1][k] * u) * (1 - v) + (leg[3][k] * (1 - u) + leg[2][k] * u) * v;
    for (const l of ['asphalt', 'markings', 'edgeKerb']) assert.ok(!on(l, p(0), p(1)), `${l} under a leg at ${p(0).toFixed(1)}, ${p(1).toFixed(1)}`);
  }
  assert.ok(CITY_GATE.openingHalf * CITY_GATE.scale > way.width / 2 + 0.2, 'the opening spans the carriageway');
  assert.ok((CITY_GATE.openingTop - CITY_GATE.sink) * CITY_GATE.scale > 2.75 + 3, 'headroom over the city bus (2.75 m)');
  assert.ok(CITY_GATE.sink >= 0.07 && CITY_GATE_BASE_Y < CITY_GATE_ROAD_Y, 'the plinth is under the road surface');
});

// (The east of Wuse II is nearer by Memorial Drive and Lamu Audu Drive: those ways in have no gate.)
test('driving from New Dawn Community to the estate, and to the main Wuse II streets, passes under it', () => {
  const { net } = analyse();
  const goals: [string, XZ][] = [['Abuja Estate entrance', D0], ['Aminu Kano Crescent', [-1832.57, -1122.63]], ['the Wuse II spawn', [-1802.25, -1020.27]]];
  for (const [name, [x, z]] of goals) {
    const r = net.route(LANE_END[0], LANE_END[1], x, z, 'drive', undefined, { a: 'wuse-2', b: 'wuse-2' });
    assert.ok(r, name);
    assert.ok(r!.points.some((p, i) => i > 0 && segD(CITY_GATE_AT, r!.points[i - 1], p) < 1), `to ${name}`);
  }
});
