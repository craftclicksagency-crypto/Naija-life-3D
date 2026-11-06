/**
 * Vehicle integration adapter (apps/client/src/world/vehicles/vehicleAdapter.ts): only registered
 * replacement models count as installed (never the old models); specs need a licence, size, seats
 * and door access points; My Car is gated on it. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateVehicleSpec, vehicleModels, type VehicleModelSpec } from '../../apps/client/src/world/vehicles/vehicleAdapter.ts';
import { myCar } from '../../apps/client/src/gameplay/vehicleOwnershipCore.ts';

const spec = (p: Partial<VehicleModelSpec> = {}): VehicleModelSpec => ({
  typeId: 'example_saloon', name: 'Example saloon', vehicleClass: 'saloon',
  files: { near: '/models/vehicles/example_saloon.glb', far: null },
  licence: { id: 'CC-BY-4.0', author: 'Example author', source: 'https://example.invalid/model' },
  size: { length: 4.5, width: 1.8, height: 1.45 }, wheelBase: 2.7,
  seats: [{ id: 'driver', local: [-0.4, 0.5, 0.2] }], access: [{ id: 'door_fl', local: [-1.2, 0, 0.2], reach: 1.2, seat: 'driver' }],
  camera: { height: 1.6, distance: 6 }, roles: ['owned'],
  wheels: ([['FL', 0.75, 1.35], ['FR', -0.75, 1.35], ['RL', 0.75, -1.35], ['RR', -0.75, -1.35]] as const).map(([id, x, z]) => ({ id, hub: [x, 0.32, z] as [number, number, number], radius: 0.32 })),
  steeringWheel: null, driving: { maxSpeed: 16, maxReverse: 4, accel: 4.5, brake: 10, maxSteer: 0.6 },
  collision: { length: 4.5, width: 1.8, height: 1.45 }, capacity: 5, exits: [{ id: 'door', label: 'driver side', local: [1.3, 0] }], eye: [0.35, 1.15, -0.1], ...p,
});

test('nothing is installed until a replacement model is registered; the old models never count', () => {
  vehicleModels._clear();
  assert.equal(vehicleModels.list().length, 0);
  for (const old of ['mercedes_w201', 'toyota_corolla_e100', 'toyota_hiace']) assert.equal(vehicleModels.isReady(old), false);
  assert.equal(vehicleModels.taxiModel(), null);
});

test('specs are validated: licence (no NC/ND), size, wheelbase, seats, access points, wheels and driving setup', () => {
  assert.deepEqual(validateVehicleSpec(spec()), []);
  assert.ok(validateVehicleSpec(spec({ licence: { id: 'CC-BY-NC-SA-4.0', author: 'x', source: 'y' } })).some((e) => e.includes('licence')));
  assert.ok(validateVehicleSpec(spec({ licence: { id: 'CC-BY-4.0', author: '', source: '' } })).some((e) => e.includes('author')));
  assert.ok(validateVehicleSpec(spec({ size: { length: 40, width: 1.8, height: 1.4 } })).length > 0);
  assert.ok(validateVehicleSpec(spec({ seats: [] })).length > 0);
  assert.ok(validateVehicleSpec(spec({ access: [{ id: 'd', local: [0, 0, 0], reach: 1, seat: 'nobody' }] })).some((e) => e.includes('unknown seat')));
  // the driving setup is required before a car can be enabled
  assert.ok(validateVehicleSpec(spec({ wheels: [] })).some((e) => e.includes('four wheels')));
  assert.ok(validateVehicleSpec(spec({ driving: { maxSpeed: 16, maxReverse: 4, accel: 4.5, brake: 2, maxSteer: 0.6 } })).some((e) => e.includes('driving')));
  assert.ok(validateVehicleSpec(spec({ eye: [0.35, 2, 0] })).some((e) => e.includes('eye')));
  assert.equal(vehicleModels.register(spec({ licence: { id: 'CC-BY-NC-4.0', author: 'x', source: 'y' } })).ok, false);
});

test('My Car becomes available only for an owned car whose model is registered', () => {
  vehicleModels._clear();
  const owned = { version: 1 as const, vehicles: [{ id: 'v1', typeId: 'example_saloon', name: 'My saloon', plate: null, parked: { districtId: 'wuse-2', x: 0, z: 0, yaw: 0 }, status: 'parked' as const }] };
  const env = { modelReady: (t: string) => vehicleModels.isReady(t), districtId: 'wuse-2' };
  assert.equal((myCar(owned, env) as { reason: string }).reason, 'model-missing');
  assert.equal(vehicleModels.register(spec()).ok, true);
  assert.equal(myCar(owned, env).ok, true);
  assert.equal(vehicleModels.taxiModel(), null);
  vehicleModels.register(spec({ typeId: 'example_taxi', roles: ['taxi'] }));
  assert.equal(vehicleModels.taxiModel()?.typeId, 'example_taxi');
  vehicleModels._clear();
});
