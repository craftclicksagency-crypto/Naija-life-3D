/**
 * Places and landmarks registry (packages/shared/src/placesRegistry.ts): every record passes the
 * evidence rules, fictional places carry generic names, wanted landmarks claim no data, and the
 * OSM import pipeline keeps names, positions and hours only from tags (cited). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERIC_NAMES, PLACES, SUBCATEGORIES, importOsmPlaces, placesInDistrict, validatePlace, type PlaceRecord } from '../../packages/shared/src/placesRegistry.ts';

test('every record passes the evidence rules; ids unique', () => {
  const ids = new Set<string>();
  for (const p of PLACES) { assert.deepEqual(validatePlace(p), [], p.id); assert.ok(!ids.has(p.id)); ids.add(p.id); }
  assert.ok(Object.keys(SUBCATEGORIES).length === 10);
});

test('Wuse II slice places are generic, fictional and interactive (level ≥ 2 has services)', () => {
  const w = placesInDistrict('wuse-2');
  assert.ok(w.length >= 5);
  for (const p of w) { assert.equal(p.fictional, true); assert.ok(GENERIC_NAMES.includes(p.name!)); assert.equal(p.latLon, null); assert.ok(p.nameEvidence === 'TYPICAL' || p.nameEvidence === 'ARTISTIC'); }
  assert.ok(w.some((p) => p.level === 1) && w.filter((p) => p.level === 2).length >= 3);
});

test('wanted landmarks are not collected: no coordinates, no district, not in game, never VERIFIED', () => {
  const wanted = PLACES.filter((p) => p.status === 'not-collected');
  assert.ok(wanted.length >= 5);
  for (const p of wanted) { assert.equal(p.latLon, null); assert.equal(p.district, null); assert.equal(p.level, 0); assert.notEqual(p.nameEvidence, 'VERIFIED'); assert.equal(p.locationEvidence, 'NOT_COLLECTED'); }
});

test('validator rejects invented data', () => {
  const base = PLACES[0];
  const bad = (o: Partial<PlaceRecord>) => validatePlace({ ...base, ...o } as PlaceRecord).length > 0;
  assert.ok(bad({ name: "Mama Ngozi's Supermarket" }), 'fictional place with a business-like name');
  assert.ok(bad({ fictional: false, nameEvidence: 'VERIFIED' }), 'VERIFIED name without a source');
  assert.ok(bad({ openingHours: 'Mo-Fr 08:00-18:00' }), 'hours without a source');
  assert.ok(bad({ subcategory: 'stadium' }), 'subcategory outside its category');
});

test('OSM import: names, positions and hours only from tags, cited; unmatched skipped', () => {
  const recs = importOsmPlaces([
    { type: 'node', id: 1, lat: 9.08, lon: 7.47, tags: { amenity: 'pharmacy', name: 'Test Pharmacy', opening_hours: '24/7' } },
    { type: 'way', id: 2, center: { lat: 9.081, lon: 7.471 }, tags: { amenity: 'place_of_worship', religion: 'muslim' } },
    { type: 'node', id: 3, lat: 9.082, lon: 7.472, tags: { highway: 'street_lamp' } },
  ], { district: 'wuse-2', retrieved: '2026-10-23' });
  assert.equal(recs.length, 2);
  const [a, b] = recs;
  assert.equal(a.subcategory, 'pharmacy'); assert.equal(a.nameEvidence, 'VERIFIED'); assert.equal(a.openingHoursSource, 'OSM node/1 (2026-10-23)');
  assert.equal(b.subcategory, 'mosque'); assert.equal(b.name, null); assert.equal(b.nameEvidence, 'NOT_COLLECTED');
  for (const r of recs) assert.deepEqual(validatePlace(r), []);
});
