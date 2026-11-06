/**
 * Downloads named places and landmarks across Nigeria from OpenStreetMap (Overpass API), one group
 * at a time (with retries; a group that the public server refuses nationally is fetched state by
 * state). Only features with a name are taken; ways and relations come as their centre point.
 *
 * Usage: node tools/geo/fetch-places.mjs [group ...]
 * Output: data/geo/raw/osm-places-<group>.json (+ data/geo/manifest.json entries)
 * Licence: ODbL 1.0, © OpenStreetMap contributors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RAW, record, rel, sha256 } from './lib.mjs';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const UA = { 'User-Agent': 'naija-life-geo-pipeline/1.0 (research; contact via repository owner)' };
export const GROUPS = {
  finance: ['nwr[amenity~"^(bank|atm|bureau_de_change|money_transfer)$"]', 'nwr[office=financial]'],
  health: ['nwr[amenity~"^(hospital|clinic|doctors|pharmacy|dentist)$"]', 'nwr[healthcare][!amenity]'],
  hospitality: ['nwr[tourism~"^(hotel|guest_house|motel|hostel|resort|apartment)$"]', 'nwr[leisure~"^(resort|swimming_pool)$"]'],
  food: ['nwr[amenity~"^(restaurant|cafe|fast_food|bar|pub|nightclub|food_court|ice_cream)$"]'],
  leisure: ['nwr[leisure~"^(sports_centre|fitness_centre|stadium|park|garden|water_park|golf_course)$"]', 'nwr[amenity~"^(cinema|theatre|arts_centre|community_centre|events_venue)$"]'],
  shopping: ['nwr[shop~"^(mall|supermarket|department_store|wholesale)$"]', 'nwr[amenity=marketplace]'],
  fuel: ['nwr[amenity=fuel]'],
  education: ['nwr[amenity~"^(school|college|university|kindergarten)$"]'],
  public: ['nwr[amenity~"^(police|post_office|townhall|courthouse|library|fire_station|bus_station|ferry_terminal)$"]', 'nwr[office=government]'],
  transport: ['nwr[aeroway=aerodrome]', 'node[railway=station]', 'nwr[public_transport=station]'],
  landmarks: ['nwr[tourism~"^(attraction|museum|gallery|viewpoint|zoo|theme_park)$"]', 'nwr[historic]', 'nwr[amenity=place_of_worship][wikidata]', 'nwr[amenity=place_of_worship][building~"^(cathedral|mosque|church)$"]', 'way[junction=roundabout]', 'way[bridge=yes][highway~"^(motorway|trunk|primary|secondary)$"]'],
  industry: ['nwr[man_made=works]', 'way[landuse=industrial]', 'nwr[building~"^(warehouse|industrial)$"]', 'nwr[craft]', 'nwr[office~"^(company|industrial|logistics)$"]'],
};

async function overpass(query) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`${ENDPOINT}?data=${encodeURIComponent(query)}`, { headers: UA, signal: AbortSignal.timeout(900_000) });
      if (!r.ok) throw new Error(`${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      JSON.parse(buf.toString()); // a server-side timeout can return a non-JSON body
      return buf;
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 15_000 * (i + 1))); }
  }
  throw last;
}
const states = JSON.parse(fs.readFileSync(path.join(RAW, 'osm-ng-states.json'), 'utf8')).elements.map((r) => r.tags['ISO3166-2']).filter(Boolean);
const only = process.argv.slice(2);
for (const [group, parts] of Object.entries(GROUPS)) {
  if (only.length && !only.includes(group)) continue;
  const body = (area) => parts.map((p) => `${p}(area.${area})[name];`).join('');
  let elements, how = 'national';
  const gaps = [];
  try {
    const buf = await overpass(`[out:json][timeout:900];area["ISO3166-1"="NG"][admin_level=2]->.ng;(${body('ng')});out center tags qt;`);
    elements = JSON.parse(buf.toString()).elements;
  } catch (e) {
    console.log(`${group}: national query failed (${e.message}); fetching state by state`);
    how = 'by state';
    const seen = new Set();
    elements = [];
    const add = (buf) => { for (const el of JSON.parse(buf.toString()).elements) { const k = `${el.type}${el.id}`; if (!seen.has(k)) { seen.add(k); elements.push(el); } } };
    for (const iso of states) {
      const q = (b) => `[out:json][timeout:600];area["ISO3166-2"="${iso}"][admin_level=4]->.s;(${b});out center tags qt;`;
      try { add(await overpass(q(body('s')))); }
      catch {
        // the whole group refused for this state: one tag part at a time; a part that still fails is a recorded gap
        for (const part of parts) {
          try { add(await overpass(q(`${part}(area.s)[name];`))); }
          catch (e2) { gaps.push({ state: iso, part, error: String(e2.message) }); console.log(`  gap: ${iso} ${part} (${e2.message})`); }
          await new Promise((res) => setTimeout(res, 4000));
        }
      }
      await new Promise((res) => setTimeout(res, 4000));
    }
  }
  const out = Buffer.from(JSON.stringify({ group, retrieved: new Date().toISOString(), elements }));
  const file = path.join(RAW, `osm-places-${group}.json`);
  fs.writeFileSync(file, out);
  console.log(`${group}: ${elements.length} named features (${how}${gaps.length ? `, ${gaps.length} gaps` : ''}), ${(out.length / 1e6).toFixed(1)} MB → ${rel(file)}`);
  record({ id: `osm-places-${group}`, name: `OpenStreetMap: Nigeria named places (${group})`, source: `${ENDPOINT} (Overpass QL: ${parts.join(' ')}; [name]; out center tags)`, licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', retrieved: new Date().toISOString(), file: rel(file), sha256: sha256(out), counts: { features: elements.length }, method: how, gaps });
  await new Promise((res) => setTimeout(res, 8000));
}
