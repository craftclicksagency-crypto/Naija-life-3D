/**
 * National map data (apps/client/public/geo, built from OpenStreetMap by tools/geo/build-nigeria-map.mjs
 * and build-street-map.ts) and the queries on it (packages/shared/src/nationalMap.ts, destinations.ts):
 * all 36 states and the FCT with their ISO codes, FCT districts matching the registry, the game's
 * coordinates landing in the right state / council / district, destinations reachable only inside
 * playable areas, search, and size budgets. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { geoToWorld, worldToGeo } from '../../packages/shared/src/geo.ts';
import { inPolygon, locate, type FctData, type NationalData, type StatesDetail, type StreetData } from '../../packages/shared/src/nationalMap.ts';
import { buildDestinations, searchDestinations } from '../../packages/shared/src/destinations.ts';
import { NIGERIAN_STATES } from '../../packages/shared/src/statesRegistry.ts';
import { DISTRICTS, districtById } from '../../packages/shared/src/worldRegistry.ts';

const file = (p: string) => new URL(`../../apps/client/public/geo/${p}`, import.meta.url);
const read = <T,>(p: string): T => JSON.parse(fs.readFileSync(file(p), 'utf8'));
const N = read<NationalData>('ng-national.json');
const S = read<StatesDetail>('ng-states.json');
const F = read<FctData>('ng-fct.json');
const W = read<StreetData>('streets/wuse-2.json');
const W2 = districtById('wuse-2')!;
const spawn = worldToGeo(W2.spawns[0].x, W2.spawns[0].z);

test('36 states and the FCT, from OSM, keyed by the same ISO codes as the Travel app', () => {
  for (const d of [N, S]) {
    assert.equal(d.states.length, 37);
    assert.deepEqual(new Set(d.states.map((s) => s.iso)), new Set(NIGERIAN_STATES.map((s) => s.iso)));
    for (const s of d.states) { assert.ok(s.outer.length >= 1 && s.outer[0].length >= 4, s.name); assert.ok(s.osmId > 0); }
  }
  // inside Nigeria's extent
  for (const s of N.states) assert.ok(s.bbox[0] > 2.5 && s.bbox[2] < 14.8 && s.bbox[1] > 4 && s.bbox[3] < 14, s.name);
  assert.ok(N.cities.length > 30 && N.cities.every((c) => c.state), 'every city lies in a state');
  assert.ok(S.towns.length > 300 && S.towns.every((t) => t.state));
});

test('game coordinates land in the right place: the Wuse II spawn is in the FCT, AMAC and the OSM Wuse II district', () => {
  const at = locate(spawn.lon, spawn.lat, { states: S.states, fct: F });
  assert.equal(at.state?.iso, 'NG-FC');
  assert.equal(at.council?.name, 'Municipal Area Council');
  assert.equal(at.district?.name, 'Wuse II');
  // the playable data lies (almost) entirely in the OSM Wuse II district
  const osm = F.districts.find((d) => d.osmId === W2.osmBoundary)!;
  const b = W2.bounds!;
  let n = 0, inW = 0;
  for (let x = b.min[0]; x <= b.max[0]; x += 20) for (let z = b.min[1]; z <= b.max[1]; z += 20) { const g = worldToGeo(x, z); n++; if (inPolygon(osm, g.lon, g.lat)) inW++; }
  assert.ok(inW / n > 0.95, `${((inW / n) * 100).toFixed(1)} % inside`);
  // round trip game ↔ map
  const back = geoToWorld(spawn);
  assert.ok(Math.hypot(back.x - W2.spawns[0].x, back.z - W2.spawns[0].z) < 0.01);
});

test('FCT districts: every registry boundary exists in the map data under the same name; Abuja Estate has none', () => {
  for (const d of DISTRICTS.filter((x) => x.osmBoundary)) {
    const f = F.districts.find((x) => x.osmId === d.osmBoundary);
    assert.ok(f, `${d.id}: OSM relation ${d.osmBoundary} missing`);
    assert.equal(f!.name, d.displayName);
  }
  assert.equal(districtById('abuja-estate')!.osmBoundary, null);
  assert.equal(districtById('abuja-estate')!.bounds, null);
  assert.equal(F.councils.length, 6);
  assert.ok(F.districts.length >= 20);
});

test('destinations: journeys only inside playable areas; search and categories', () => {
  const regOf = (osmSlug: string) => DISTRICTS.find((d) => d.osmBoundary && F.districts.find((f) => f.id === osmSlug)?.osmId === d.osmBoundary)?.id ?? null;
  const here = buildDestinations({ national: N, states: S, fct: F, streets: [W], playable: ['wuse-2'], hereDistrict: 'wuse-2', districtIdOf: regOf });
  const wema = searchDestinations(here, 'wema')[0];
  assert.equal(wema.name, 'Wema Bank');
  assert.equal(wema.reach, 'here');
  assert.ok(wema.target && Math.abs(wema.target.x) > 1000);
  assert.equal(searchDestinations(here, 'kano', { category: 'city' })[0].reach, 'mapped');
  assert.equal(searchDestinations(here, 'kano', { category: 'city' })[0].target, null);
  assert.equal(here.find((d) => d.id.startsWith('district:') && d.name === 'Wuse II')!.reach, 'here');
  assert.equal(here.find((d) => d.name === 'Maitama' && d.category === 'district')!.reach, 'mapped');
  assert.ok(searchDestinations(here, '', { category: 'banks' }).every((d) => d.category === 'banks'));
  // from a fictional area, Wuse II places are in another playable area
  const away = buildDestinations({ streets: [W], playable: ['wuse-2'], hereDistrict: null });
  assert.ok(away.every((d) => d.reach !== 'here'));
  assert.ok(away.some((d) => d.reach === 'playable'));
  // street data: the roads the game drives on, POIs consistent with game coordinates
  assert.equal(W.roads.length, 88);
  for (const p of W.pois) { const g = worldToGeo(p.x, p.z); assert.ok(Math.abs(g.lat - p.lat) < 1e-5 && Math.abs(g.lon - p.lon) < 1e-5, p.name); }
});

test('map data stays small (fetched on demand, never in the 3D scene)', () => {
  const kb = (p: string) => fs.statSync(file(p)).size / 1024;
  assert.ok(kb('ng-national.json') < 150, `national ${kb('ng-national.json')} KB`);
  assert.ok(kb('ng-states.json') < 600);
  assert.ok(kb('ng-fct.json') < 120);
  assert.ok(kb('streets/wuse-2.json') < 120);
});
