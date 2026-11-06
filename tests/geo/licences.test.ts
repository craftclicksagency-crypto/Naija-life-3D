/**
 * Licence register for the shipped vehicle models (assets/licences/vehicles.json) and the release gate
 * (tools/release/check-licences.mjs): every shipped car has a complete, source-page-checked record; the
 * gate blocks exactly the cars whose status is not 'verified'; the excluded models are not shipped.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { licenceBlockers } from '../../tools/release/check-licences.mjs';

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

test('excluded models are not shipped (Buick Riviera, corolla.glb, Hiace, Silver Lightning)', () => {
  const sources = Object.values(manifest).map((m) => String((m as { source: string }).source).toLowerCase());
  for (const bad of ['buick', 'hiace', 'silvrlight', 'silver']) assert.ok(!sources.some((s) => s.includes(bad)), bad);
  assert.ok(!sources.includes('corolla.glb')); // the unlicensed corolla.glb (the GR Corolla is a different file)
  const files = fs.readdirSync('apps/client/public/models/fleet').map((f) => f.toLowerCase());
  for (const f of files) assert.ok(!/buick|hiace|silv|^corolla/.test(f), f);
});
