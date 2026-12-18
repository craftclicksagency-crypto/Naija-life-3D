/**
 * F08.1 (17 Dec 2026): a release build never puts a vehicle without a verified licence into traffic or a motorcade.
 * The cleared list comes from the real licence register, the same one tools/release/check-licences.mjs reads.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TRAFFIC_TYPES, clearedVehicles, releaseTypes, formationCleared } from '../../apps/client/src/gameplay/releaseFleet.ts';
import { formation, VIP_ORDER } from '../../apps/client/src/gameplay/motorcade.ts';

const register = JSON.parse(fs.readFileSync('assets/licences/vehicles.json', 'utf8'));
const cleared = clearedVehicles(register);
const statusOf = (id: string): string | undefined => {
  for (const list of [register.vehicles, register.ownerMade]) {
    if (!list) continue;
    const r = Array.isArray(list) ? list.find((x: { id?: string; vehicleId?: string }) => (x.id ?? x.vehicleId) === id) : list[id];
    if (r) return r.status;
  }
  return undefined;
};

test('the cleared list holds only vehicles whose status is verified', () => {
  assert.ok(cleared.length > 0);
  for (const id of cleared) assert.equal(statusOf(id), 'verified', id);
});

test('unresolved vehicles are never in release traffic', () => {
  const types = releaseTypes(TRAFFIC_TYPES, cleared);
  assert.ok(types.length > 0, 'release traffic still has cars');
  for (const t of types) assert.equal(statusOf(t), 'verified', t);
  for (const t of TRAFFIC_TYPES.filter(t => statusOf(t) !== 'verified')) assert.ok(!types.includes(t), t);
});

test('a motorcade runs in release only when every car in it is verified', () => {
  for (const vip of VIP_ORDER) {
    const members = formation(vip);
    const allVerified = members.every(m => statusOf(m.type) === 'verified');
    assert.equal(formationCleared(members, cleared), allVerified, vip);
  }
});

test('painting out badges does not clear a vehicle: the six painted cars stay unresolved', () => {
  for (const id of ['bus_city', 'car_two', 'patrol', 'car_4k', 'car_d', 'city_jeep']) {
    assert.equal(statusOf(id), 'unresolved', id);
    assert.ok(!cleared.includes(id), id);
  }
});

test('the filters drop unknown and unverified ids rather than letting them through', () => {
  assert.deepEqual(releaseTypes(['a', 'b'], []), []);
  assert.equal(formationCleared([{ type: 'a' }], []), false);
  assert.equal(formationCleared([{ type: 'a' }], ['a']), true);
});
