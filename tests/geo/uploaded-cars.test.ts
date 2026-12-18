/**
 * The owner's uploaded cars of 16 and 18 Dec 2026 (tools/asset-pipeline/uploaded-cars-config.mjs → build-fleet.mjs --uploaded →
 * apps/client/public/models/vehicles/collection, apps/client/src/world/vehicles/uploadedFleet.json): all twelve for sale,
 * built from the recorded files, three detail levels with moving wheels, specs that pass the adapter, drivers on the
 * measured side, release-blocked licences, and the 2021 Cadillac Escalade as the President's car.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { UPLOADED } from '../../tools/asset-pipeline/uploaded-cars-config.mjs';
import { licenceBlockers, shippedVehicles } from '../../tools/release/check-licences.mjs';
import { fleetSpec, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';
import { validateVehicleSpec } from '../../apps/client/src/world/vehicles/vehicleAdapter.ts';
import { vehicleRigOf } from '../../apps/client/src/world/vehicles/vehicleRigs.ts';
import { CAR_PRICES } from '../../apps/client/src/gameplay/vehicleEconomy.ts';
import { PRESIDENT_CAR, formation } from '../../apps/client/src/gameplay/motorcade.ts';
import { isWithheld } from '../../apps/client/src/world/vehicles/withheldVehicles.ts';

const M: Record<string, FleetManifestEntry & { seatY: number; materialNotes: string[] }> =
  JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/uploadedFleet.json', 'utf8'));
const IDS_16 = ['escalade_2021', 'land_cruiser_2022', 'bmw_7_e38', 'suburban', 'maybach_vision6', 'cyber_car', 'defender_130'];
/**
 * The uploads of 18 Dec 2026 (rigged, VR03) and the real cars' wheelbases in metres (makers' published figures),
 * which the built models, scaled to the real length, must match within 3%.
 */
const REAL_WHEELBASE_18: Record<string, number> = { eqs_580_2021: 3.21, civic_type_r: 2.7, cullinan: 3.295, dawn_2016: 3.112, cybertruck: 3.807 };
/**
 * The model files of every upload are kept out of the repository until a licence is recorded (withheldVehicles.ts,
 * docs/integration-dec18.md), so the checks that measure those files are skipped here, by the list, not by whether a file
 * happens to be missing. Everything recorded in the manifest is still checked.
 */
const FILES_WITHHELD = IDS_16.every(isWithheld) ? 'model files withheld: no licence recorded (docs/integration-dec18.md)' : false;
const IDS = [...IDS_16, ...Object.keys(REAL_WHEELBASE_18)];
const pub = (f: string) => 'apps/client/public' + f;
const budget = (id: string) => (UPLOADED as { id: string; nearTris: number }[]).find((c) => c.id === id)!.nearTris;

test('all twelve uploads are built from the recorded files; the sources stay out of the game files', () => {
  assert.deepEqual(Object.keys(M).sort(), [...IDS].sort());
  for (const cfg of UPLOADED as { id: string; src: string; sha256: string }[]) {
    assert.equal(M[cfg.id].sha256, cfg.sha256, `${cfg.id}: built from the uploaded file`);
    assert.equal(M[cfg.id].source, cfg.src);
  }
  const publicFiles = fs.readdirSync('apps/client/public', { recursive: true }).map(String);
  for (const cfg of UPLOADED as { src: string }[]) assert.ok(!publicFiles.some((f) => f.endsWith(cfg.src)), `${cfg.src} is not shipped`);
});

test('three detail levels in the collection folder, lighter than the source, within the file budgets', () => {
  for (const m of Object.values(M)) {
    for (const f of [m.near.file, m.mid.file, m.far.file]) {
      assert.match(f, /^\/models\/vehicles\/collection\/[a-z0-9_]+_(near|mid|far)\.glb$/);
    }
    // a source already within the near budget (the 7.7k-triangle Cybertruck) keeps every triangle up close
    const nearLighter = m.near.triangles < m.near.sourceTriangles || (m.near.sourceTriangles <= budget(m.id) && m.near.triangles === m.near.sourceTriangles);
    assert.ok(nearLighter && m.mid.triangles < m.near.triangles, `${m.id}: levels get lighter`);
    assert.ok(m.far.triangles <= 4100, `${m.id}: far ≤ 4.1k triangles (${m.far.triangles})`);
    assert.ok(m.near.textures <= 8 && m.near.MB < 2.6 && m.far.MB < 0.1, `${m.id}: textures and file sizes`);
  }
});

test('the model files and the dealership pictures are in the game files', { skip: FILES_WITHHELD }, () => {
  for (const m of Object.values(M)) {
    for (const f of [m.near.file, m.mid.file, m.far.file]) assert.ok(fs.existsSync(pub(f)), `${f} exists`);
    assert.ok(fs.existsSync(pub(`/models/vehicles/previews/${m.id}.webp`)), `${m.id}: dealership picture`);
  }
});

test('four wheels at the corners on the ground, each a node pivoting at its measured hub (near and mid)', { skip: FILES_WITHHELD }, async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  for (const m of Object.values(M)) {
    assert.deepEqual(m.wheels.map((w) => w.id), ['FL', 'FR', 'RL', 'RR']);
    // the Cybertruck runs 35-inch-class tyres (about 0.44 m radius on the real truck)
    const maxR = m.id === 'cybertruck' ? 0.46 : 0.45;
    for (const w of m.wheels) assert.ok(Math.abs(w.hub[1] - w.radius) < 0.03 && w.radius > 0.3 && w.radius < maxR, `${m.id} ${w.id}: tyre on the ground`);
    assert.ok(m.wheels[0].hub[2] > 0 && m.wheels[2].hub[2] < 0 && m.wheels[0].hub[0] > 0 && m.wheels[1].hub[0] < 0, `${m.id}: wheel layout`);
    const real = REAL_WHEELBASE_18[m.id];
    if (real) assert.ok(Math.abs(m.wheelBase / real - 1) < 0.03, `${m.id}: wheelbase ${m.wheelBase} against the real ${real}`);
    else assert.ok(m.wheelBase > 2.7 && m.wheelBase < 3.45 && m.wheelBase < m.size.length * 0.65, `${m.id}: wheelbase ${m.wheelBase}`);
    for (const f of [m.near.file, m.mid.file]) {
      const doc = await io.read(pub(f));
      const nodes = doc.getRoot().listNodes();
      for (const w of m.wheels) {
        const n = nodes.find((x) => x.getName() === 'wheel_' + w.id);
        assert.ok(n?.getMesh(), `${f}: wheel_${w.id}`);
        // the node turns on the axle line: height and position along the car at the hub; across the car, the
        // wheel's own centre (quantize centres the node on its geometry, brake disc included: a little inboard)
        const t = n!.getTranslation();
        // within 15 mm: quantize centres the node on its geometry, and an uneven brake part (Cyber Car rear right) moves it ~1 cm
        assert.ok(Math.abs(t[1] - w.hub[1]) < 0.015 && Math.abs(t[2] - w.hub[2]) < 0.015, `${f}: wheel_${w.id} on the axle line`);
        assert.ok(Math.sign(t[0]) === Math.sign(w.hub[0]) && Math.abs(t[0]) <= Math.abs(w.hub[0]) + 0.015 && Math.abs(t[0]) > Math.abs(w.hub[0]) - 0.15, `${f}: wheel_${w.id} at its corner`);
      }
      const b = getBounds(doc.getRoot().listScenes()[0]);
      assert.ok(Math.abs(b.max[2] - b.min[2] - m.size.length) < 0.05 && Math.abs(b.min[1]) < 0.03, `${f}: length and ground`);
    }
  }
});

test('the half-modelled Maybach is mirrored into a whole, symmetric car', { skip: FILES_WITHHELD }, async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(pub(M.maybach_vision6.near.file));
  const body = doc.getRoot().listNodes().find((n) => n.getName() === 'body')!;
  const b = getBounds(body);
  assert.ok(Math.abs(b.max[0] + b.min[0]) < 0.06 && b.max[0] - b.min[0] > 2, `body spans both sides (${b.min[0]}, ${b.max[0]})`);
});

test('drivers sit on the measured side, behind the wheel, at the car\'s own seat height; every spec passes the adapter', () => {
  // no separate steering wheel found: the Maybach has none; the EQS's and the Cybertruck's are fused into the body
  // (their rigs, VR03, record where the hands go)
  const drive: Record<string, string> = { cyber_car: 'right-hand', maybach_vision6: 'unknown', eqs_580_2021: 'unknown', cybertruck: 'unknown' };
  for (const m of Object.values(M)) {
    assert.equal(m.drive, drive[m.id] ?? 'left-hand', `${m.id}: drive side`);
    const s = fleetSpec(m)!;
    assert.deepEqual(validateVehicleSpec(s), [], `${m.id} spec`);
    assert.ok(CAR_PRICES[m.id] > 0 && s.roles.includes('owned'), `${m.id}: for sale`);
    const driver = s.seats.find((x) => x.id === 'driver')!;
    const rig = vehicleRigOf(m.id);
    if (rig) {
      // rigged (VR03): the measured seats replace the generic ones, the driver in line with the steering wheel
      assert.ok(REAL_WHEELBASE_18[m.id], `${m.id}: only the 18 Dec uploads are rigged`);
      assert.deepEqual(driver.local, rig.occupants!.seats[0].local);
      assert.ok(Math.abs(driver.local[0] - (m.steering ?? rig.steering).centre[0]) < 0.06, `${m.id}: driver behind the wheel`);
      assert.ok(s.eye[1] > driver.local[1] && s.eye[1] < s.size.height - 0.05, `${m.id}: eye inside the cabin`);
      continue;
    }
    if (m.steering) {
      assert.equal(Math.sign(driver.local[0]), Math.sign(m.steering.centre[0]), `${m.id}: driver behind the wheel`);
      // the seat cushion sits below the wheel's centre: tall SUVs get a higher seat than the saloon default
      assert.ok(m.steering.centre[1] - driver.local[1] >= 0.3 && driver.local[1] >= 0.45, `${m.id}: seat height ${driver.local[1]}`);
    }
    assert.equal(driver.local[1], m.seatY);
    assert.ok(s.eye[1] > driver.local[1] && s.eye[1] < s.size.height - 0.05, `${m.id}: eye inside the cabin`);
  }
  // the Escalade's dashboard-fused wheel is the hand-measured one on the left, not a rear-seat screen
  assert.ok(M.escalade_2021.steering!.centre[0] > 0.3 && M.escalade_2021.steering!.centre[2] > 0.4);
  assert.ok(M.escalade_2021.seatY > 0.9);
});

test('no licence is recorded yet, so the release gate blocks every upload', () => {
  const register = JSON.parse(fs.readFileSync('assets/licences/vehicles.json', 'utf8'));
  const shipped = shippedVehicles();
  const blocked = new Set(licenceBlockers(shipped, register).map((b: string) => b.split(':')[0]));
  for (const m of Object.values(M)) {
    assert.ok(m.id in shipped, `${m.id}: checked by the gate`);
    assert.ok(blocked.has(m.id), `${m.id}: blocked`);
    assert.equal(m.licence, 'user-supplied');
    assert.match(m.sourceUrl ?? '', /^assets\/source\/vehicles\//);
  }
});

test('the 2021 Cadillac Escalade carries the President; the Century stays in the motorcade', { skip: FILES_WITHHELD && `${FILES_WITHHELD}; the Century carries the President meanwhile (withheld-vehicles.test.ts)` }, () => {
  assert.equal(PRESIDENT_CAR, 'escalade_2021');
  const group = formation('politician');
  assert.equal(group.find((m) => m.passenger === 'politician_agbada')?.type, 'escalade_2021');
  assert.ok(group.some((m) => m.type === 'century_1997'));
  assert.ok(M[PRESIDENT_CAR]);
});
