/**
 * Vehicles whose files may not be distributed (world/vehicles/withheldVehicles.ts): the files are absent, nothing offers
 * or loads them, the convoy is complete without them, a saved game that owns one keeps it, and release stays blocked.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WITHHELD_VEHICLES, isWithheld } from '../../apps/client/src/world/vehicles/withheldVehicles.ts';
import { PRESIDENT_CAR, VIP_ORDER, formation } from '../../apps/client/src/gameplay/motorcade.ts';
import { TRAFFIC_TYPES } from '../../apps/client/src/gameplay/releaseFleet.ts';
import { buyCar } from '../../apps/client/src/gameplay/dealershipCore.ts';
import { isOwnershipState, myCar, type OwnershipState } from '../../apps/client/src/gameplay/vehicleOwnershipCore.ts';
// @ts-expect-error plain JS module
import { licenceBlockers, shippedVehicles } from '../../tools/release/check-licences.mjs';

const json = (f: string) => JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/' + f, 'utf8'));
const uploaded = json('uploadedFleet.json'), shipped = { ...json('fleetManifest.json'), ...json('cityFleet.json') };
const publicFiles = fs.readdirSync('apps/client/public', { recursive: true }).map((f) => String(f).replace(/\\/g, '/'));

test('exactly the twelve unlicensed uploads are withheld, and none of their files is here', () => {
  assert.deepEqual([...WITHHELD_VEHICLES].sort(), Object.keys(uploaded).sort());
  for (const id of WITHHELD_VEHICLES)
    assert.deepEqual(publicFiles.filter((f) => f.split('/').pop()!.startsWith(id)), [], `${id}: no model or picture`);
});

test('every vehicle the game still offers has its model files', () => {
  for (const [id, m] of Object.entries(shipped) as [string, Record<string, { file?: string } | null>][]) {
    assert.ok(!isWithheld(id));
    for (const level of ['near', 'mid', 'far']) if (m[level]?.file) assert.ok(fs.existsSync('apps/client/public' + m[level]!.file), `${id} ${level}`);
  }
});

test('the fleet, which every screen and loader asks, leaves the withheld vehicles out', () => {
  const src = fs.readFileSync('apps/client/src/world/vehicles/fleet.ts', 'utf8');
  assert.match(src, /\.\.\.uploadedFleet \}\)\.filter\(\(\[id\]\) => !isWithheld\(id\)\)/);
  const users = fs.readdirSync('apps/client/src', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f))
    .filter((f) => /from ['"][^'"]*uploadedFleet\.json['"]/.test(fs.readFileSync('apps/client/src/' + f, 'utf8')));
  assert.deepEqual(users.map((f) => f.replace(/\\/g, '/')), ['world/vehicles/fleet.ts'], 'only the fleet reads the uploads');
  for (const t of TRAFFIC_TYPES) assert.ok(!isWithheld(t) && t in shipped, `traffic: ${t}`);
});

test('the presidential convoy is complete: the Century carries the President, as before 16 Dec 2026', () => {
  assert.equal(PRESIDENT_CAR, 'century_1997');
  assert.deepEqual(formation('politician').map((m) => m.type), ['police_one', 'police_two', 'city_jeep', 'century_1997', 'car_two', 'city_jeep', 'patrol']);
  assert.equal(formation('politician').find((m) => m.passenger === 'politician_agbada')?.type, 'century_1997');
  for (const vip of VIP_ORDER) for (const m of formation(vip)) assert.ok(m.type in shipped, `${vip}: ${m.type}`);
});

test('a saved game that owns a withheld car keeps it, unavailable; another car is used for journeys', () => {
  const parked = { districtId: 'wuse-2', x: 1, z: 2, yaw: 0 };
  const save: OwnershipState = { version: 1, vehicles: [
    { id: 'car_a', typeId: 'escalade_2021', name: '2021 Cadillac Escalade', plate: 'ABJ 001 AA', parked, status: 'parked' },
    { id: 'car_b', typeId: 'w201_1982', name: '1982 Mercedes W201', plate: 'ABJ 002 BB', parked, status: 'parked' },
  ] };
  const before = JSON.stringify(save);
  const env = { modelReady: (t: string) => t in shipped && !isWithheld(t), districtId: 'wuse-2' };
  assert.ok(isOwnershipState(JSON.parse(before)), 'the save loads');
  const pick = myCar(save, env);
  assert.ok(pick.ok && pick.vehicle.id === 'car_b');
  const only = myCar({ version: 1, vehicles: [save.vehicles[0]] }, env);
  assert.ok(!only.ok && only.reason === 'model-missing' && only.vehicle?.id === 'car_a');
  assert.equal(JSON.stringify(save), before, 'nothing in the save changes');
});

test('a withheld car cannot be bought and costs nothing to try', () => {
  let charged = 0, added = 0;
  const r = buyCar({ price: () => 520_000, name: () => null, available: () => false, owned: () => [], add: () => { added++; }, chargeOnce: () => { charged++; return { ok: true }; }, deliverySpot: () => null, plate: () => 'X' }, 'escalade_2021', 'p1');
  assert.ok(!r.ok); assert.equal(charged, 0); assert.equal(added, 0);
});

test('withholding clears nothing: release stays blocked for all twelve, the Century and the Supra', () => {
  const register = JSON.parse(fs.readFileSync('assets/licences/vehicles.json', 'utf8'));
  const blocked = new Set(licenceBlockers(shippedVehicles(), register).map((b: string) => b.split(':')[0]));
  for (const id of [...WITHHELD_VEHICLES, 'century_1997', 'supra_1987']) assert.ok(blocked.has(id), id);
});
