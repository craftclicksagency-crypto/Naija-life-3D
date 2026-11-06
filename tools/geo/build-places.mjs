/**
 * Builds the national places registry for the map from the raw OSM downloads
 * (tools/geo/fetch-places.mjs): every named place is classified into a destination category and a
 * subcategory from its OSM tags, deduplicated, and associated with its state (point in polygon),
 * its FCT district, and the nearest city or town (within 15 km). Nothing is added that is not in
 * the source: names, positions, Wikidata ids and opening hours come from OSM tags as they are;
 * a place without a tag value simply has none.
 *
 * Usage: node tools/geo/build-places.mjs
 * Output: apps/client/public/geo/places/
 *   index.json          coverage per state and category, file list, attribution
 *   landmarks.json      landmarks, transport terminals, markets, malls, stadiums, universities (national map)
 *   ng-<iso>.json       every place in one state (compact rows), loaded when the map needs that state
 *   search.json         per state: the words of place names, areas and subcategories (which states a search needs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { RAW, ROOT, rel } from './lib.mjs';
import { searchNorm } from '../../packages/shared/src/destinations.ts';

const OUT = path.join(ROOT, 'apps/client/public/geo/places');
const GEO = path.join(ROOT, 'apps/client/public/geo');
const states = JSON.parse(fs.readFileSync(path.join(GEO, 'ng-states.json'), 'utf8'));
const national = JSON.parse(fs.readFileSync(path.join(GEO, 'ng-national.json'), 'utf8'));
const fct = JSON.parse(fs.readFileSync(path.join(GEO, 'ng-fct.json'), 'utf8'));

const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const inF = (f, x, y) => x >= f.bbox[0] && x <= f.bbox[2] && y >= f.bbox[1] && y <= f.bbox[3] && f.outer.some((r) => inRing(r, x, y)) && !f.inner.some((r) => inRing(r, x, y));
const km = (a, b, c, d) => { const k = Math.cos(((a + c) / 2) * Math.PI / 180); return Math.hypot((b - d) * k, a - c) * 111.32; };

/** [category, subcategory] from OSM tags, or null. Landmark weight: wikidata → major. */
function classify(t) {
  const a = t.amenity, s = t.shop, l = t.leisure, to = t.tourism, h = t.historic, name = t.name ?? '';
  const major = !!t.wikidata;
  const lm = (sub) => [major ? 'landmark-major' : 'landmark-minor', sub];
  if (a === 'bank') return ['banks', /microfinance|\bmfb\b/i.test(name) || t['bank:type'] === 'microfinance' ? 'Microfinance bank' : 'Bank'];
  if (a === 'atm') return ['banks', 'ATM'];
  if (a === 'bureau_de_change') return ['banks', 'Bureau de change'];
  if (a === 'money_transfer') return ['banks', 'Money transfer'];
  if (t.office === 'financial') return ['banks', /microfinance|\bmfb\b/i.test(name) ? 'Microfinance bank' : 'Financial office'];
  if (a === 'hospital') return ['health', 'Hospital'];
  if (a === 'clinic') return ['health', 'Clinic'];
  if (a === 'doctors') return ['health', 'Doctors'];
  if (a === 'dentist') return ['health', 'Dentist'];
  if (a === 'pharmacy') return ['health', 'Pharmacy'];
  if (t.healthcare) return ['health', /laboratory|diagnostic|imaging|radiology/i.test(`${t.healthcare} ${name}`) ? 'Diagnostic centre' : 'Health care'];
  if (to === 'hotel') return ['hotels', 'Hotel'];
  if (to === 'guest_house' || to === 'apartment') return ['hotels', 'Guesthouse'];
  if (to === 'motel' || to === 'hostel') return ['hotels', to === 'motel' ? 'Motel' : 'Hostel'];
  if (to === 'resort' || l === 'resort') return ['hotels', 'Resort'];
  if (l === 'swimming_pool') return ['recreation', 'Swimming pool'];
  if (a === 'restaurant' || a === 'fast_food' || a === 'food_court') {
    if (/suya/i.test(`${t.cuisine ?? ''} ${name}`)) return ['food', 'Suya spot'];
    if (/\bbuk+a\b/i.test(name)) return ['food', 'Buka'];
    return ['food', a === 'fast_food' ? 'Fast food' : a === 'food_court' ? 'Food court' : 'Restaurant'];
  }
  if (a === 'cafe' || a === 'ice_cream') return ['food', a === 'cafe' ? 'Café' : 'Ice cream'];
  if (a === 'bar' || a === 'pub' || a === 'nightclub') return ['food', /lounge/i.test(name) ? 'Lounge' : a === 'nightclub' ? 'Nightclub' : 'Bar'];
  if (l === 'stadium') return lm('Stadium');
  if (l === 'park' || l === 'garden') return lm(l === 'park' ? 'Park' : 'Garden');
  if (l === 'sports_centre' || l === 'fitness_centre' || l === 'water_park' || l === 'golf_course') return ['recreation', l === 'fitness_centre' ? 'Gym' : l === 'golf_course' ? 'Golf course' : l === 'water_park' ? 'Water park' : 'Recreation centre'];
  if (['cinema', 'theatre', 'arts_centre', 'community_centre', 'events_venue'].includes(a)) return ['recreation', { cinema: 'Cinema', theatre: 'Theatre', arts_centre: 'Arts centre', community_centre: 'Community centre', events_venue: 'Events centre' }[a]];
  if (s === 'mall' || s === 'department_store') return ['shopping', s === 'mall' ? 'Shopping mall' : 'Department store'];
  if (a === 'marketplace') return ['shopping', 'Market'];
  if (s === 'supermarket') return ['shopping', 'Supermarket'];
  if (s === 'wholesale') return ['shopping', 'Wholesale'];
  if (a === 'fuel') return ['work', 'Filling station'];
  if (a === 'university' || a === 'college') return lm(a === 'university' ? 'University' : 'College');
  if (a === 'school' || a === 'kindergarten') return ['public', a === 'school' ? 'School' : 'Nursery school'];
  if (['police', 'post_office', 'townhall', 'courthouse', 'library', 'fire_station'].includes(a)) return ['public', { police: 'Police station', post_office: 'Post office', townhall: 'Town hall', courthouse: 'Court', library: 'Library', fire_station: 'Fire station' }[a]];
  if (t.office === 'government') return major ? ['landmark-major', 'Government landmark'] : ['public', 'Government office'];
  if (a === 'bus_station' || a === 'ferry_terminal' || t.public_transport === 'station') return ['transport', a === 'ferry_terminal' ? 'Ferry terminal' : 'Bus terminal'];
  if (t.aeroway === 'aerodrome') return ['transport', t.iata ? 'Airport' : 'Airstrip'];
  if (t.railway === 'station') return ['transport', 'Railway station'];
  if (to === 'museum' || to === 'gallery') return lm(to === 'museum' ? 'Museum' : 'Gallery');
  if (to === 'zoo' || to === 'theme_park') return lm(to === 'zoo' ? 'Zoo' : 'Theme park');
  if (to === 'attraction' || to === 'viewpoint') return lm(to === 'viewpoint' ? 'Viewpoint' : 'Tourist attraction');
  if (to === 'artwork') return lm('Public artwork');
  if (h) return lm(h === 'monument' || h === 'memorial' ? 'Monument' : 'Historic site');
  if (a === 'place_of_worship') return lm(t.religion === 'muslim' ? 'Mosque' : t.religion === 'christian' ? 'Church' : 'Place of worship');
  if (t.junction === 'roundabout') return ['landmark-minor', 'Roundabout'];
  if (t.bridge === 'yes') return ['landmark-minor', 'Bridge'];
  if (t.man_made === 'works') return ['work', 'Factory'];
  if (t.industrial) return ['work', t.industrial === 'warehouse' ? 'Warehouse' : t.landuse === 'industrial' && !/^(factory|manufacturing|brewery|bakery|mill)$/.test(t.industrial) ? 'Industrial estate' : 'Factory'];
  if (t.landuse === 'industrial') return ['work', 'Industrial estate'];
  if (t.building === 'warehouse') return ['work', 'Warehouse'];
  if (t.building === 'industrial') return ['work', 'Industrial building'];
  if (t.craft || s === 'car_repair' || s === 'tyres') return ['work', 'Workshop'];
  if (a === 'embassy' || t.office === 'diplomatic') return ['public', 'Embassy'];
  if (t.office) return ['work', 'Office'];
  // the Abuja detail layer (every named amenity, shop and leisure feature in the FCT): the rest,
  // labelled with the OSM tag value itself
  if (s) return ['shopping', s === 'yes' ? 'Shop' : label(s)];
  if (a === 'car_wash') return ['work', 'Car wash'];
  if (l) return ['recreation', l === 'pitch' ? 'Sports pitch' : label(l)];
  if (a) return ['other', label(a)];
  if (to) return ['other', label(to)];
  return null;
}
const label = (v) => { const s = String(v).split(';')[0].replace(/_/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

/**
 * Features left out although tagged (counted in index.json `excluded`), because the name is not
 * the place's own: a bridge or roundabout segment usually carries the name of the road it is on
 * ("Ring Road"), and a few gazetteer (GNS) imports of natural features are mis-tagged as companies.
 */
const ROAD_NAME = /\b(road|street|avenue|way|expressway|close|crescent|drive|lane|highway)\b/i;
function exclusion(t) {
  if (t.bridge === 'yes' && t.highway && (!/bridge|flyover|overpass|viaduct|underpass/i.test(t.name) || /\b(road|street|avenue|way)\s*$/i.test(t.name))) return 'bridgeSegmentNamedAfterRoad';
  if (t.junction === 'roundabout' && ROAD_NAME.test(t.name) && !/roundabout|square|fountain|circle|r\/about/i.test(t.name)) return 'roundaboutNamedAfterRoad';
  if (t['GNS:dsg_code'] && t.office === 'company') return 'gazetteerImportMistaggedAsCompany';
  return null;
}
const excluded = {};
const groups = fs.readdirSync(RAW).filter((f) => /^osm-places-.*\.json$/.test(f));
const raw = [];
for (const f of groups) for (const e of JSON.parse(fs.readFileSync(path.join(RAW, f), 'utf8')).elements) raw.push(e);
const seenOsm = new Set();
let places = [];
for (const e of raw) {
  const id = `${e.type[0]}${e.id}`;
  if (seenOsm.has(id)) continue; // a feature matched by two groups
  seenOsm.add(id);
  const t = e.tags ?? {};
  if (!t.name) continue;
  const why = exclusion(t);
  if (why) { excluded[why] = (excluded[why] ?? 0) + 1; continue; }
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  if (lat == null || lon == null) continue;
  const c = classify(t);
  if (!c) continue;
  places.push({ name: t.name.trim(), cat: c[0], sub: c[1], lat: +lat.toFixed(5), lon: +lon.toFixed(5), osm: id, wd: t.wikidata ?? null, oh: t.opening_hours ?? null });
}
// deduplicate: same normalised name and category close together (one place mapped as several features)
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const keep = [];
const byKey = new Map();
let dupes = 0;
for (const p of places) {
  const k = `${norm(p.name)}|${p.cat}`;
  const near = (byKey.get(k) ?? []).find((q) => km(q.lat, q.lon, p.lat, p.lon) < (p.sub === 'Bridge' || p.sub === 'Roundabout' ? 0.4 : 0.12));
  if (near) { dupes++; if (!near.wd && p.wd) near.wd = p.wd; if (!near.oh && p.oh) near.oh = p.oh; continue; }
  keep.push(p);
  byKey.set(k, [...(byKey.get(k) ?? []), p]);
}
places = keep;
// association: state, FCT district, nearest city/town (within 15 km)
const towns = [...national.cities, ...states.towns];
let noState = 0;
for (const p of places) {
  p.state = states.states.find((s) => inF(s, p.lon, p.lat))?.iso ?? null;
  if (!p.state) noState++;
  p.district = p.state === 'NG-FC' ? fct.districts.find((d) => inF(d, p.lon, p.lat))?.name ?? null : null;
  let best = null, bd = 15;
  for (const c of towns) { if (Math.abs(c.lat - p.lat) > 0.2) continue; const d = km(c.lat, c.lon, p.lat, p.lon); if (d < bd) { bd = d; best = c.name; } }
  p.near = best;
}
places = places.filter((p) => p.state); // outside Nigeria's state polygons (border features): left out
const COLS = ['name', 'cat', 'sub', 'lat', 'lon', 'osm', 'near', 'district', 'wd', 'oh'];
const row = (p) => COLS.map((c) => p[c] ?? null);
fs.mkdirSync(OUT, { recursive: true });
const coverage = {}, files = [];
for (const s of states.states) {
  const ps = places.filter((p) => p.state === s.iso);
  const file = `ng-${s.iso.toLowerCase()}.json`;
  fs.writeFileSync(path.join(OUT, file), JSON.stringify({ iso: s.iso, cols: COLS, rows: ps.map(row) }));
  files.push({ iso: s.iso, name: s.name, file, count: ps.length });
  coverage[s.iso] = {};
  for (const p of ps) coverage[s.iso][p.cat] = (coverage[s.iso][p.cat] ?? 0) + 1;
}
const LANDMARK_SUBS = new Set(['Shopping mall', 'Market', 'Stadium', 'University', 'Airport', 'Railway station', 'Bus terminal']);
const landmarks = places.filter((p) => p.cat.startsWith('landmark') || p.cat === 'transport' || LANDMARK_SUBS.has(p.sub));
fs.writeFileSync(path.join(OUT, 'landmarks.json'), JSON.stringify({ cols: [...COLS, 'state'], rows: landmarks.map((p) => [...row(p), p.state]) }));
// search index: which states can match a query (the map loads only those; see statesForQuery)
const stateName = (iso) => national.states.find((s) => s.iso === iso)?.name ?? '';
const search = { states: {} };
for (const s of states.states) {
  const ps = places.filter((p) => p.state === s.iso);
  const words = new Set(ps.flatMap((p) => searchNorm(p.name).split(/ +/).filter(Boolean)));
  // the area text the map shows (destinations.ts buildDestinations)
  const areas = new Set(ps.map((p) => searchNorm(p.district ? `${p.district}, Abuja` : [p.near, stateName(p.state)].filter(Boolean).join(', '))));
  search.states[s.iso] = { words: ` ${[...words].sort().join(' ')} `, areas: [...areas].sort(), subs: [...new Set(ps.map((p) => searchNorm(p.sub)))].sort() };
}
fs.writeFileSync(path.join(OUT, 'search.json'), JSON.stringify(search));
const totals = {};
for (const p of places) totals[p.cat] = (totals[p.cat] ?? 0) + 1;
const subTotals = {};
for (const p of places) subTotals[p.sub] = (subTotals[p.sub] ?? 0) + 1;
const index = {
  attribution: '© OpenStreetMap contributors (ODbL 1.0)', generated: new Date().toISOString().slice(0, 10),
  note: 'Named OpenStreetMap features only. OpenStreetMap coverage of Nigeria is incomplete and uneven: many real places are not mapped, so this is not every place in Nigeria.',
  total: places.length, totals, subTotals, duplicatesMerged: dupes, outsideStates: noState, excluded, files, coverage, landmarks: landmarks.length,
};
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
const size = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`${rel(OUT)}: ${places.length} places (${dupes} duplicates merged, ${noState} outside the states), ${landmarks.length} landmarks; ${(size / 1024).toFixed(0)} KB in ${files.length + 3} files`);
console.log(JSON.stringify(totals));
