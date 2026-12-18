/**
 * Licence register for the shipped vehicle models (assets/licences/vehicles.json) and the release gate
 * (tools/release/check-licences.mjs): every shipped car has a complete, source-page-checked record; the
 * gate blocks exactly the cars whose status is not 'verified'; the withdrawn models are nowhere in the game.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { licenceBlockers, shippedVehicles, withdrawnFiles, WITHDRAWN } from '../../tools/release/check-licences.mjs';

const manifest = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/fleetManifest.json', 'utf8'));
const register = JSON.parse(fs.readFileSync('assets/licences/vehicles.json', 'utf8'));

test('every shipped vehicle has a complete licence record checked against its source page', () => {
  const ids = register.vehicles.map((v: { id: string }) => v.id).sort();
  assert.deepEqual(ids, Object.keys(manifest).sort());
  assert.ok(register.checkedOn && register.modifications);
  for (const v of register.vehicles) {
    for (const k of ['title', 'creator', 'creatorProfile', 'sourceUrl', 'licence', 'licenceUrl', 'status']) assert.ok(v[k], `${v.id}: ${k}`);
    assert.equal(v.sourceUrl, manifest[v.id].sourceUrl, `${v.id}: same source as the build`);
    assert.ok(v.sourcePage?.licence, `${v.id}: licence read from the source page`);
    assert.ok(['verified', 'unresolved'].includes(v.status));
    if (v.status !== 'verified') assert.ok(v.concerns.length > 0, `${v.id}: an unresolved record says why`);
  }
});

test('the release gate blocks exactly the unresolved models', () => {
  const blocked = licenceBlockers(manifest, register).map((b: string) => b.split(':')[0]).sort();
  const unresolved = register.vehicles.filter((v: { status: string }) => v.status !== 'verified').map((v: { id: string }) => v.id).sort();
  assert.deepEqual(blocked, unresolved);
  // a missing record, a non-commercial licence and missing modification notes are blockers too
  const v0 = { ...register.vehicles[0], status: 'verified' };
  assert.match(licenceBlockers({ [v0.id]: {} }, { ...register, vehicles: [] }).join(), /no licence record/);
  assert.match(licenceBlockers({ [v0.id]: {} }, { ...register, vehicles: [{ ...v0, licence: 'CC-BY-NC-SA-4.0' }] }).join(), /does not allow commercial/);
  assert.match(licenceBlockers({ [v0.id]: {} }, { vehicles: [v0] }).join(), /modifications/);
  assert.deepEqual(licenceBlockers({ [v0.id]: {} }, { ...register, vehicles: [v0] }), []);
});

test('the release gate also covers the city fleet: a city vehicle without a verified record blocks release', () => {
  const city = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
  const shipped = shippedVehicles();
  for (const id of [...Object.keys(manifest), ...Object.keys(city)]) assert.ok(id in shipped, `${id}: checked by the gate`);
  const blocked = new Set(licenceBlockers(shipped, register).map((b: string) => b.split(':')[0]));
  const records = [...register.vehicles, ...(register.ownerMade ?? [])];
  const verified = new Set(records.filter((v: { status: string }) => v.status === 'verified').map((v: { id: string }) => v.id));
  for (const id of Object.keys(city)) assert.equal(blocked.has(id), !verified.has(id), `${id}: blocked unless verified`);
});

test('owner-made models (owner decision, 16 Dec 2026): the owner\'s statement clears the rights, a brand concern still blocks', () => {
  type Owned = { id: string; status: string; concerns: string[]; licence: string; tool: string; statedOn: string; title: string; creator: string };
  const owned: Owned[] = register.ownerMade;
  const city = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
  // every city vehicle has exactly one record, in the owner-made list, and none is also a downloaded record
  assert.deepEqual(owned.map((v) => v.id).sort(), Object.keys(city).sort());
  for (const v of owned) {
    assert.ok(!register.vehicles.some((d: { id: string }) => d.id === v.id), `${v.id}: one record only`);
    for (const k of ['title', 'creator', 'tool', 'statedOn', 'licence', 'status'] as const) assert.ok(v[k], `${v.id}: ${k}`);
    if (v.status !== 'verified') assert.ok(v.concerns.length > 0, `${v.id}: an unresolved record says why`);
  }
  // no city vehicle is named after a real maker or model in the game (renamed 16 Dec 2026: Zuma GT, Sahel Trekker, Kestrel RS)
  for (const [id, v] of Object.entries(city) as [string, { name: string }][]) {
    assert.doesNotMatch(v.name, /porsche|jeep|overland|puch|cupra|seat|mercedes|rolls|kawasaki|toyota|lexus/i, `${id}: "${v.name}"`);
  }
  // marks found in the full-resolution texture review keep these blocked until painted out (docs/asset-register.md)
  for (const id of ['sport_porsche', 'puch', 'city_car', 'star_limo']) assert.equal(owned.find((v) => v.id === id)?.status, 'unresolved', id);
  // the rules: a complete, verified owner-made record clears; missing fields, an unresolved status or a second record block
  const ok = { id: 'x', title: 'X', creator: 'The owner', tool: 'Meshy AI Pro', statedOn: '2026-12-16', licence: 'commercial:owner-made', status: 'verified', concerns: [] };
  const gate = (rec: object, extra: object = {}) => licenceBlockers({ x: {} }, { ...register, vehicles: [], ownerMade: [rec], ...extra });
  assert.deepEqual(gate(ok), []);
  assert.match(gate({ ...ok, tool: '' }).join(), /record incomplete \(tool\)/);
  assert.match(gate({ ...ok, status: 'unresolved', concerns: ['brand'] }).join(), /unresolved/);
  assert.match(gate({ ...ok, licence: 'CC-BY-NC-4.0' }).join(), /does not allow commercial/);
  assert.match(gate(ok, { vehicles: [{ ...register.vehicles[0], id: 'x' }] }).join(), /two licence records/);
  // Century and Supra are still blocked
  const blocked = new Set(licenceBlockers(shippedVehicles(), register).map((b: string) => b.split(':')[0]));
  assert.ok(blocked.has('century_1997') && blocked.has('supra_1987'));
});

test('withdrawn models are not shipped anywhere (Buick Riviera, Corolla E100, Hiace, Silver Lightning)', () => {
  // no fleet car is built from a withdrawn source
  const sources = Object.values(manifest).map((m) => String((m as { source: string }).source).toLowerCase());
  for (const bad of ['buick', 'hiace', 'silvrlight', 'silver']) assert.ok(!sources.some((s) => s.includes(bad)), bad);
  assert.ok(!sources.includes('corolla.glb')); // the unlicensed corolla.glb (the GR Corolla is a different file)
  // no withdrawn file anywhere in the game's public files (every folder, not only models/fleet: until
  // 2026-11-10 the old models/vehicles folder still held the Buick, Corolla E100 and Hiace) or a build
  assert.deepEqual(withdrawnFiles(['apps/client/public', 'apps/client/dist']), []);
  // and the old model list (vehicleManifest.json) no longer names them
  const old = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/vehicleManifest.json', 'utf8'));
  for (const [id, m] of Object.entries(old) as [string, { source: string; near: { file: string }; far: { file: string } }][]) {
    for (const s of [id, m.source, m.near.file, m.far.file]) assert.ok(!WITHDRAWN.test(s), `${id}: ${s}`);
  }
});

test('the withdrawn-file check finds a withdrawn model in any folder, and leaves the GR Corolla alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'withdrawn-'));
  try {
    fs.mkdirSync(path.join(dir, 'models/vehicles'), { recursive: true });
    for (const f of ['models/vehicles/toyota_hiace_far.glb', 'models/vehicles/toyota_gr_corolla.glb', 'models/corolla.glb', 'buick_riviera_1963.glb', 'Silver Lightning.fbx']) fs.writeFileSync(path.join(dir, f), '');
    const found = withdrawnFiles([dir]).map((f) => path.relative(dir, f).replace(/\\/g, '/')).sort();
    assert.deepEqual(found, ['Silver Lightning.fbx', 'buick_riviera_1963.glb', 'models/corolla.glb', 'models/vehicles/toyota_hiace_far.glb']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
