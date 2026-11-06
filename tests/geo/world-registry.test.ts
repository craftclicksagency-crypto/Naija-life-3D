/**
 * World and district registry (packages/shared/src/worldRegistry.ts): consistent data, Abuja
 * Estate default, Wuse II playable with a spawn on the mapped sidewalk, planned districts claim no
 * data. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_DISTRICT, DISTRICTS, districtAt, districtById, districtGeoBounds, playableDistricts, validateRegistry } from '../../packages/shared/src/worldRegistry.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

test('registry is consistent; Abuja Estate is the default; more than two districts are supported', () => {
  assert.deepEqual(validateRegistry(), []);
  assert.equal(DEFAULT_DISTRICT, 'abuja-estate');
  assert.equal(districtById('abuja-estate')!.displayName, 'Abuja Estate');
  assert.deepEqual(playableDistricts().map((d) => d.id), ['abuja-estate', 'wuse-2']);
  assert.ok(DISTRICTS.length > 10);
  for (const d of DISTRICTS.filter((x) => x.status === 'planned')) { assert.equal(d.bounds, null); assert.equal(d.spawns.length, 0); assert.equal(d.entry, null); }
  // a broken record is caught
  assert.ok(validateRegistry([...DISTRICTS, { ...DISTRICTS[2], id: DISTRICTS[2].id }]).some((e) => e.includes('duplicate')));
});

test('Wuse II: geographic bounds near the benchmark centre, spawn on the sidewalk, point lookup', () => {
  const w = districtById('wuse-2')!;
  const g = districtGeoBounds(w)!;
  assert.ok(g.sw.lat < 9.0838 && g.ne.lat > 9.0838 && g.sw.lon < 7.469 && g.ne.lon > 7.469, JSON.stringify(g));
  const RJ = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
  const onLayer = makeLayerTest(RJ.layers);
  for (const s of w.spawns) { assert.ok(onLayer('sidewalk', s.x, s.z), s.id); assert.equal(onLayer('asphalt', s.x, s.z), false); }
  assert.equal(districtAt('abuja-geo', w.spawns[0].x, w.spawns[0].z)!.id, 'wuse-2');
  assert.equal(districtAt('abuja-geo', 0, 0), null);
});
