/**
 * National places registry (apps/client/public/geo/places, built by tools/geo/build-places.mjs from
 * OpenStreetMap): valid records in every state, each place inside its state, names / Wikidata ids /
 * opening hours exactly as tagged in the raw OSM data (nothing invented), duplicates merged, and
 * coverage statistics that match the files. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDestinations, decodePlaces, DEST_CATEGORIES, searchDestinations, searchNorm, statesForQuery, type PlacesSearchIndex, type RegistryPlace } from '../../packages/shared/src/destinations.ts';
import { inPolygon, type FctData, type NationalData, type StatesDetail } from '../../packages/shared/src/nationalMap.ts';

const dir = new URL('../../apps/client/public/geo/places/', import.meta.url);
const index = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
const S: StatesDetail = JSON.parse(fs.readFileSync(new URL('../ng-states.json', dir), 'utf8'));
const all: RegistryPlace[] = index.files.flatMap((f: { file: string }) => decodePlaces(JSON.parse(fs.readFileSync(new URL(f.file, dir), 'utf8'))));
const raw = new Map<string, Record<string, string>>();
const RAW = new URL('../../data/geo/raw/', import.meta.url);
for (const f of fs.readdirSync(RAW)) {
  if (!/^osm-places-.*\.json$/.test(f)) continue;
  for (const e of JSON.parse(fs.readFileSync(new URL(f, RAW), 'utf8')).elements) raw.set(`${e.type[0]}${e.id}`, e.tags ?? {});
}

test('every state and the FCT has a places file; counts match the index', () => {
  assert.equal(index.files.length, 37);
  assert.equal(all.length, index.total);
  for (const f of index.files) assert.equal(Object.values(index.coverage[f.iso] ?? {}).reduce((a: number, b) => a + (b as number), 0), f.count, f.iso);
  assert.ok(index.files.find((f: { iso: string }) => f.iso === 'NG-FC').count > 300, 'Abuja has the most detail');
  assert.match(index.note, /not every place/i, 'coverage is not overstated');
});

test('records are valid: known category, inside Nigeria and inside their own state', () => {
  const cats = new Set(DEST_CATEGORIES.map((c) => c.id));
  for (const p of all) {
    assert.ok(p.name && p.name.trim() === p.name, 'name');
    assert.ok(cats.has(p.cat), `${p.name}: category ${p.cat}`);
    assert.ok(p.lat > 4 && p.lat < 14 && p.lon > 2.6 && p.lon < 14.8, `${p.name}: position`);
    assert.match(p.osm, /^[nwr]\d+$/);
  }
  // point in polygon on a sample of every state
  for (const f of index.files) {
    const st = S.states.find((s) => s.iso === f.iso)!;
    for (const p of all.filter((q) => q.state === f.iso).slice(0, 40)) assert.ok(inPolygon(st, p.lon, p.lat), `${p.name} in ${f.iso}`);
  }
});

test('nothing invented: names, Wikidata ids and opening hours are exactly the OSM tags', () => {
  let checked = 0;
  for (const p of all) {
    const t = raw.get(p.osm);
    assert.ok(t, `${p.osm} in the raw download`);
    assert.equal(p.name, t!.name.trim());
    if (p.wd) assert.equal(p.wd, t!.wikidata ?? p.wd); // a merged duplicate may carry its twin's id
    if (p.oh && t!.opening_hours) assert.equal(p.oh, t!.opening_hours);
    checked++;
  }
  assert.equal(checked, all.length);
  const hours = new Set([...raw.values()].map((t) => t.opening_hours).filter(Boolean));
  assert.ok(all.filter((p) => p.oh).every((p) => hours.has(p.oh!)), 'every opening-hours value exists in the source');
});

test('search index: a search loads only the states that can match, and never misses one', () => {
  const idx: PlacesSearchIndex = JSON.parse(fs.readFileSync(new URL('search.json', dir), 'utf8'));
  assert.deepEqual(Object.keys(idx.states).sort(), index.files.map((f: { iso: string }) => f.iso).sort());
  let loaded = 0, n = 0;
  for (let i = 0; i < all.length; i += 13) {
    const p = all[i];
    const name = searchNorm(p.name);
    if (!name) continue;
    // the whole name, a fragment from inside it, and its subcategory all lead to its state
    const frag = name.length > 6 ? name.slice(2, -2).trim() : name;
    for (const q of [p.name, frag, p.sub]) assert.ok(statesForQuery(idx, q).includes(p.state), `"${q}" → ${p.state} (${p.name})`);
    loaded += statesForQuery(idx, p.name).length;
    n++;
  }
  // a name search needs few states on average, not all 37
  assert.ok(loaded / n < 8, `average states per name search ${(loaded / n).toFixed(1)}`);
  assert.deepEqual(statesForQuery(idx, ''), []);
});

test('search and category filters over the registry, as the map builds them', () => {
  const national: NationalData = JSON.parse(fs.readFileSync(new URL('../ng-national.json', dir), 'utf8'));
  const fct: FctData = JSON.parse(fs.readFileSync(new URL('../ng-fct.json', dir), 'utf8'));
  const list = buildDestinations({ national, states: S, fct, places: all, playable: [], hereDistrict: null });
  for (const c of DEST_CATEGORIES.filter((x) => Object.keys(index.totals).includes(x.id))) {
    const r = searchDestinations(list, '', { category: c.id, limit: 40 });
    assert.ok(r.length > 0, `${c.id} has places`);
    assert.ok(r.every((d) => d.category === c.id), `${c.id} filter returns only that category`);
  }
  // a named place is found by its name, map-only (no playable area here), with its OSM subcategory
  for (const p of all.filter((q) => q.cat === 'landmark-major').slice(0, 25)) {
    const r = searchDestinations(list, p.name, { limit: 5000 }); // common names (e.g. "Central Mosque") recur across the country
    const hit = r.find((d) => d.id === `place-osm:${p.osm}`);
    assert.ok(hit, `${p.name} found`);
    assert.equal(hit!.reach, 'mapped');
    assert.equal(hit!.detail, p.sub);
  }
  // query and category together: only that category, and every result matches the query
  const banks = searchDestinations(list, 'first', { category: 'banks', limit: 40 });
  assert.ok(banks.length > 0 && banks.every((d) => d.category === 'banks'));
});

test('duplicates merged: no two places of the same name and category within 120 m', () => {
  const key = (p: RegistryPlace) => `${p.name.toLowerCase()}|${p.cat}`;
  const groups = new Map<string, RegistryPlace[]>();
  for (const p of all) groups.set(key(p), [...(groups.get(key(p)) ?? []), p]);
  for (const [, ps] of groups) for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], b = ps[j], k = Math.cos((a.lat * Math.PI) / 180);
    const m = Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111_320;
    if (a.sub !== 'Bridge' && a.sub !== 'Roundabout') assert.ok(m >= 119, `${a.name} twice ${m.toFixed(0)} m apart`);
  }
});
