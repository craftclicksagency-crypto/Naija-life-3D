/** Saves from before Abuja Estate stood in Wuse II (world/link/movedCity.ts). Run: npm run test:geo */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { movedWithTheCity } from '../../apps/client/src/world/link/movedCity.ts';
import { ESTATE_CENTRE } from '../../apps/client/src/world/link/estatePad.ts';
import { spawnPoint } from '../../apps/client/src/world/streetlife/layout.ts';
import type { SaveV1 } from '../../apps/client/src/gameplay/saveStorage.ts';

const [X, Z] = ESTATE_CENTRE;
const save = (over: Partial<SaveV1> = {}): SaveV1 => ({ version: 1, savedAt: 5, location: 'wuse-2', player: { x: -1802.25, y: -7.97, z: -1020.27, yaw: 1 }, displayName: 'Ada', economy: { balance: 7 }, vehicles: {}, ...over });
const car = (id: string, x: number, z: number) => ({ id, status: 'parked', parked: { districtId: 'wuse-2', x, z, yaw: 0.3 } });

test('an older save elsewhere opens exactly as it was made, and is marked', () => {
  const s = save({ owned: { version: 1, vehicles: [car('a', -1832, -1122), { id: 'b', parked: null }] } });
  assert.deepEqual(movedWithTheCity(s), { ...s, city: 2 });
  const inside = save({ location: 'abuja-estate', player: { x: -1.19, y: 0, z: 5, yaw: 0 } });
  assert.deepEqual(movedWithTheCity(inside), { ...inside, city: 2 });
});

test('a player on ground the estate now covers is in the estate, with everything else kept', () => {
  const s = save({ player: { x: X, y: -8, z: Z, yaw: 2 } }), m = movedWithTheCity(s), p = spawnPoint();
  assert.equal(m.location, 'abuja-estate');
  assert.deepEqual(m.player, { x: p.x, y: p.y, z: p.z, yaw: 2 });
  assert.deepEqual(m.economy, s.economy);
  assert.equal(s.location, 'wuse-2', 'the stored save itself is not changed');
});

test('cars parked there get separate places in the estate; the others stay; a newer save is never touched', () => {
  const s = save({ owned: { version: 1, vehicles: [car('a', X, Z), car('b', X + 35, Z + 25), car('c', -1832, -1122)] } });
  const [a, b, c] = (movedWithTheCity(s).owned as { vehicles: ReturnType<typeof car>[] }).vehicles;
  assert.ok(a.parked.districtId === 'abuja-estate' && b.parked.districtId === 'abuja-estate');
  assert.ok(Math.hypot(a.parked.x - b.parked.x, a.parked.z - b.parked.z) > 6);
  assert.deepEqual(c, (s.owned as { vehicles: unknown[] }).vehicles[2]);
  const newer = { ...s, city: 2 as const };
  assert.equal(movedWithTheCity(newer), newer);
});
