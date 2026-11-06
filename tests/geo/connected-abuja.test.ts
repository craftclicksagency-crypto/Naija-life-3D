/**
 * Connected Abuja and travel separation: streaming/boundary queries (packages/shared/src/streaming.ts)
 * on the Wuse II data, the interstate states registry (statesRegistry.ts), and the vehicle-model
 * switch (vehicles withheld until replacements are approved). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { districtsNear, edgeDistance, roadExits, streamDecision } from '../../packages/shared/src/streaming.ts';
import { DISTRICTS, districtById } from '../../packages/shared/src/worldRegistry.ts';
import { NIGERIAN_STATES, travelDestinations, validateStates } from '../../packages/shared/src/statesRegistry.ts';
import { VEHICLE_MODELS_ACTIVE } from '../../apps/client/src/world/vehicles/vehicleAvailability.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const W2 = districtById('wuse-2')!;
const B = W2.bounds!;
const spawn = W2.spawns[0];

test('streaming: the Wuse II spawn is inside; near the edge the land beyond is unmapped (no invented neighbours)', () => {
  const d = streamDecision('abuja-geo', spawn.x, spawn.z, 20);
  assert.ok(d.kind === 'inside' || d.kind === 'edge');
  assert.equal(d.kind !== 'outside' && d.district.id, 'wuse-2');
  const centre: [number, number] = [(B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2];
  assert.equal(streamDecision('abuja-geo', centre[0], centre[1]).kind, 'inside');
  for (const [x, z, side] of [[B.min[0] + 5, centre[1], 'west'], [B.max[0] - 5, centre[1], 'east'], [centre[0], B.min[1] + 5, 'north'], [centre[0], B.max[1] - 5, 'south']] as const) {
    const e = streamDecision('abuja-geo', x, z, 20);
    assert.equal(e.kind, 'edge');
    if (e.kind === 'edge') { assert.equal(e.side, side); assert.equal(e.beyond, 'unmapped'); }
  }
  assert.equal(streamDecision('abuja-geo', B.min[0] - 50, centre[1]).kind, 'outside');
  // only districts with data are streamed; planned districts claim no bounds
  assert.deepEqual(districtsNear('abuja-geo', centre[0], centre[1], 500).map((x) => x.id), ['wuse-2']);
  assert.ok(DISTRICTS.filter((x) => x.status === 'planned').every((x) => x.bounds === null));
});

test('road exits: OSM roads crossing the mapped-area edge, on the edge, named from the source data', () => {
  const exits = roadExits(D.roads, B);
  const names = new Set(D.roads.map((r: { name: string | null }) => r.name));
  assert.ok(exits.length >= 4, `exits ${exits.length}`);
  for (const e of exits) { assert.ok(Math.abs(edgeDistance(B, e.x, e.z)) < 0.01); assert.ok(names.has(e.road)); }
  assert.ok(new Set(exits.map((e) => e.side)).size >= 3);
  assert.ok(exits.some((e) => e.road === 'Aminu Kano Crescent'));
});

test('interstate travel: 36 states + FCT, only the FCT current, nothing travellable or claimed yet', () => {
  assert.deepEqual(validateStates(), []);
  assert.equal(NIGERIAN_STATES.length, 37);
  assert.equal(NIGERIAN_STATES.find((s) => s.status === 'current')!.id, 'fct');
  assert.equal(travelDestinations().length, 0);
  for (const s of NIGERIAN_STATES) if (s.id !== 'fct') { assert.equal(s.status, 'coming-soon'); assert.equal(s.arrival, null); }
  for (const n of ['Lagos', 'Kaduna', 'Kano', 'Rivers']) assert.ok(NIGERIAN_STATES.some((s) => s.name === n));
  // the validator catches a state activated without content
  assert.notDeepEqual(validateStates([...NIGERIAN_STATES, { id: 'x', name: 'X', status: 'available', arrival: null, note: '' }]), []);
});

test('vehicle models are withheld until replacements are approved', () => {
  assert.equal(VEHICLE_MODELS_ACTIVE, false);
});
