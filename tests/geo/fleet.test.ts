/**
 * The approved vehicle collection (tools/asset-pipeline/build-fleet.mjs → apps/client/public/models/fleet,
 * apps/client/src/world/vehicles/fleetManifest.json): only the six approved cars, built from the supplied
 * files (SHA-256), with their recorded licences; three detail levels within budget; four measured wheels;
 * specs that pass the adapter's validation; kerbside spots; and buying a car (no double charge, nothing
 * charged without a delivery spot). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FLEET } from '../../tools/asset-pipeline/fleet-config.mjs';
import { fleetSpec, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';
import { validateVehicleSpec, vehicleModels } from '../../apps/client/src/world/vehicles/vehicleAdapter.ts';
import { kerbSpots } from '../../apps/client/src/world/link/kerbside.ts';
import { buyCar, type DealershipEnv } from '../../apps/client/src/gameplay/dealershipCore.ts';
import type { OwnedVehicle } from '../../apps/client/src/gameplay/vehicleOwnershipCore.ts';
import { CAR_PRICES } from '../../apps/client/src/gameplay/vehicleEconomy.ts';

const M: Record<string, FleetManifestEntry> = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/vehicles/fleetManifest.json', import.meta.url), 'utf8'));
const PUBLIC = new URL('../../apps/client/public', import.meta.url);
const APPROVED = ['w201_1982', 'century_1997', 'gr_corolla_2023', 'supra_1987', 'm3_e36', 'firebird_1970'];

test('only the six approved cars are built; the dropped and withdrawn models are not', () => {
  assert.deepEqual(Object.keys(M).sort(), [...APPROVED].sort());
  assert.deepEqual(FLEET.map((c: { id: string }) => c.id).sort(), [...APPROVED].sort());
  const sources = Object.values(M).map((m) => m.source);
  for (const dropped of ['buick_riviera_1963-1965__www.vecarz.com.glb', 'corolla.glb', 'Hiace.glb']) assert.ok(!sources.includes(dropped), `${dropped} not built`);
  for (const m of Object.values(M)) {
    const cfg = FLEET.find((c: { id: string }) => c.id === m.id) as { sha256: string };
    assert.equal(m.sha256, cfg.sha256, `${m.id}: built from the approved file`);
    assert.match(m.suppliedFrom, /^E:\\NAIJA LIFE\\3D CARS\\/);
  }
});

test('licences are as recorded in the supplied files (CC-BY 4.0, author and source), never invented', () => {
  for (const m of Object.values(M)) {
    assert.match(m.licence ?? '', /^CC-BY-4\.0 /, `${m.id} licence`);
    assert.ok(m.author && m.sourceUrl?.startsWith('https://sketchfab.com/'), `${m.id} author and source`);
  }
});

test('three detail levels exist, within budget, and lighter than the source', () => {
  for (const m of Object.values(M)) {
    const mm = m as FleetManifestEntry & { mid: { file: string; triangles: number } };
    for (const f of [m.near.file, mm.mid.file, m.far.file]) assert.ok(fs.existsSync(new URL('.' + f, PUBLIC + '/')), `${f} exists`);
    assert.ok(m.near.triangles < m.near.sourceTriangles, `${m.id}: near lighter than the source`);
    assert.ok(mm.mid.triangles < m.near.triangles, `${m.id}: mid lighter than near`);
    assert.ok(m.far.triangles <= 4100, `${m.id}: far ≤ 4.1k triangles (${m.far.triangles})`);
    assert.ok(m.near.textures <= 8, `${m.id}: ≤ 8 textures`);
    assert.ok(m.near.MB < 2.5 && m.far.MB < 0.1, `${m.id}: file sizes`);
  }
});

test('measured parts: four wheels at the corners on the ground, wheelbase shorter than the car, a steering wheel on the left', () => {
  for (const m of Object.values(M)) {
    assert.deepEqual(m.wheels.map((w) => w.id), ['FL', 'FR', 'RL', 'RR']);
    for (const w of m.wheels) {
      assert.ok(Math.abs(w.hub[1] - w.radius) < 0.03, `${m.id} ${w.id}: tyre on the ground (hub at its radius)`);
      assert.ok(w.radius > 0.25 && w.radius < 0.4, `${m.id} ${w.id}: radius`);
    }
    assert.ok(m.wheels[0].hub[2] > 0 && m.wheels[2].hub[2] < 0, `${m.id}: front wheels ahead, rear behind`);
    assert.ok(m.wheels[0].hub[0] > 0 && m.wheels[1].hub[0] < 0, `${m.id}: left wheels on +x`);
    assert.ok(Math.abs(m.wheels[0].hub[0] + m.wheels[1].hub[0]) < 0.02, `${m.id}: centred on the wheels`);
    assert.ok(m.wheelBase > 2.4 && m.wheelBase < 3.2 && m.wheelBase < m.size.length * 0.7, `${m.id}: wheelbase ${m.wheelBase}`);
    assert.ok(m.steering && m.steering.centre[0] > 0 && m.drive === 'left-hand', `${m.id}: left-hand drive`);
  }
});

test('every spec passes the adapter; only the W201 is a taxi; the withdrawn models never count', () => {
  vehicleModels._clear();
  for (const m of Object.values(M)) {
    const s = fleetSpec(m)!;
    assert.deepEqual(validateVehicleSpec(s), [], `${m.id} spec`);
    assert.equal(vehicleModels.register(s).ok, true);
    assert.ok(s.eye[1] < s.size.height - 0.05 && s.eye[1] > 0.9, `${m.id}: driver's eye inside the cabin`);
    assert.ok(s.seats.length <= s.capacity);
  }
  assert.equal(vehicleModels.taxiModel()?.typeId, 'w201_1982');
  for (const old of ['mercedes_w201', 'toyota_corolla_e100', 'toyota_hiace', 'buick_riviera_1963']) assert.equal(vehicleModels.isReady(old), false);
  for (const id of APPROVED) assert.ok(CAR_PRICES[id] > 0, `${id} has a game price`);
  vehicleModels._clear();
});

test('kerbside spots: on the right of the traffic, along the road, nearest first; one-way roads one side only', () => {
  // a straight two-way road running north (−z), 7 m wide
  const road = { points: [[0, 0], [0, -100]] as [number, number][], widthM: 7, oneway: false };
  const s = kerbSpots([road], 0, -50, { maxDist: 20 });
  assert.ok(s.length > 0);
  assert.ok(s.every((p, i) => i === 0 || p.d >= s[i - 1].d), 'sorted by distance');
  const north = s.filter((p) => Math.abs(p.yaw - Math.PI) < 1e-6 || Math.abs(p.yaw + Math.PI) < 1e-6);
  const south = s.filter((p) => Math.abs(p.yaw) < 1e-6);
  // heading north (−z) the right-hand side is east (+x); heading south it is west (−x)
  assert.ok(north.length && north.every((p) => p.x > 0), 'northbound spots on the east side');
  assert.ok(south.length && south.every((p) => p.x < 0), 'southbound spots on the west side');
  assert.ok(s.every((p) => Math.abs(Math.abs(p.x) - (3.5 - 1.15)) < 1e-6), 'by the kerb');
  const one = kerbSpots([{ ...road, oneway: true }], 0, -50, { maxDist: 20 });
  assert.ok(one.every((p) => p.x > 0), 'one-way: only the driving side');
});

function env(balance: number, spot: OwnedVehicle['parked'] = { districtId: 'wuse-2', x: 1, z: 2, yaw: 0 }) {
  const owned: OwnedVehicle[] = [];
  const charges: string[] = [];
  const e: DealershipEnv & { balance: number } = {
    balance,
    price: (t) => CAR_PRICES[t] ?? null,
    name: (t) => M[t]?.name ?? null,
    available: (t) => !!M[t],
    owned: () => owned,
    add: (v) => { owned.push(v); },
    chargeOnce: (key, amount) => {
      if (charges.includes(key)) return { ok: true };
      if (amount > e.balance) return { ok: false, message: 'not enough money' };
      charges.push(key); e.balance -= amount; return { ok: true };
    },
    deliverySpot: () => spot,
    plate: (n) => `TEST ${n}`,
  };
  return { e, owned, charges };
}

test('buying a car: charged once even if confirmed twice; refused without money or a delivery spot (nothing charged)', () => {
  const { e, owned, charges } = env(200_000);
  const r1 = buyCar(e, 'w201_1982', 'p1');
  const r2 = buyCar(e, 'w201_1982', 'p1');
  assert.ok(r1.ok && r2.ok && !r1.repeated && r2.repeated);
  assert.equal(owned.length, 1);
  assert.equal(charges.length, 1);
  assert.equal(e.balance, 200_000 - CAR_PRICES.w201_1982);
  assert.deepEqual(owned[0].parked, { districtId: 'wuse-2', x: 1, z: 2, yaw: 0 });
  // not enough money
  const poor = env(1000);
  assert.equal(buyCar(poor.e, 'century_1997', 'p2').ok, false);
  assert.equal(poor.owned.length, 0);
  // nowhere to deliver: refused before any charge
  const nowhere = env(500_000, null);
  const r3 = buyCar(nowhere.e, 'm3_e36', 'p3');
  assert.equal(r3.ok, false);
  assert.equal(nowhere.charges.length, 0);
  // a model that is not in the collection
  assert.equal(buyCar(env(500_000).e, 'buick_riviera_1963', 'p4').ok, false);
});
