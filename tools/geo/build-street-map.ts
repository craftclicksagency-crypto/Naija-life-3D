/**
 * Street-level map data of the playable Wuse II area for the full-screen map:
 *  - roads: the same OSM centrelines the game is built and driven on (wuse2-benchmark.json), with
 *    their GEO-3A widths, converted to WGS84 through NL-WUSE2-TM (so map and game agree);
 *  - points of interest: named OSM features in the benchmark download (data/geo/raw/osm-benchmark.json),
 *    sorted into destination categories, with their game position.
 *
 * Usage: node tools/geo/build-street-map.ts
 * Output: apps/client/public/geo/streets/wuse-2.json (+ entry in streets/index.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoToWorld, worldToGeo } from '../../packages/shared/src/geo.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json'), 'utf8'));
const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-roads.json'), 'utf8'));
const OSM = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/geo/raw/osm-benchmark.json'), 'utf8')).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }[];

const ll = (x: number, z: number): [number, number] => { const g = worldToGeo(x, z); return [+g.lon.toFixed(6), +g.lat.toFixed(6)]; };
// pts: WGS84 for the map; xz: the game's own coordinates (NL-WUSE2-TM), for routing in either area
const roads = D.roads.map((r: { osmId: number; name: string | null; highway: string; oneway: boolean | string | null; lanes: number | null; points: [number, number][] }) => ({
  osmId: r.osmId, name: r.name, highway: r.highway, oneway: r.oneway === true || r.oneway === 'yes', lanes: r.lanes ?? null,
  width: R.roads.find((m: { osmId: number }) => m.osmId === r.osmId)?.widthM ?? 7, pts: r.points.map(([x, z]) => ll(x, z)), xz: r.points,
}));

/** Destination category of an OSM feature (null: not a destination). */
function category(t: Record<string, string>): string | null {
  const a = t.amenity, s = t.shop, l = t.leisure, h = t.healthcare, tour = t.tourism;
  if (a === 'bank' || a === 'atm' || a === 'bureau_de_change') return 'banks';
  if (['hospital', 'clinic', 'doctors', 'pharmacy', 'dentist'].includes(a) || h) return 'health';
  if (['hotel', 'guest_house', 'motel', 'hostel'].includes(tour)) return 'hotels';
  if (['restaurant', 'fast_food', 'cafe', 'food_court', 'bar', 'pub'].includes(a)) return 'food';
  if (['swimming_pool', 'sports_centre', 'fitness_centre', 'park', 'pitch', 'stadium'].includes(l)) return 'recreation';
  if (s === 'mall' || s === 'supermarket' || a === 'marketplace' || s) return 'shopping';
  if (['school', 'college', 'university', 'kindergarten', 'police', 'post_office', 'townhall', 'courthouse', 'library', 'fire_station'].includes(a) || t.government) return 'public';
  if (t.office || t.craft || t.industrial || t.landuse === 'industrial') return 'work';
  if (t.building === 'retail' || t.building === 'commercial') return 'shopping';
  if (tour === 'attraction' || t.historic || a === 'place_of_worship') return 'landmark-minor';
  return null;
}
const nodes = new Map(OSM.filter((e) => e.type === 'node').map((n) => [n.id, n]));
const seen = new Set<string>();
const pois = [];
for (const e of OSM) {
  const t = e.tags;
  if (!t?.name) continue;
  const cat = category(t);
  if (!cat) continue;
  let lat = e.lat, lon = e.lon;
  if (e.type === 'way' && e.nodes) {
    const ns = e.nodes.map((id) => nodes.get(id)).filter((n): n is NonNullable<typeof n> => !!n && n.lat != null);
    if (!ns.length) continue;
    lat = ns.reduce((s, n) => s + n.lat!, 0) / ns.length;
    lon = ns.reduce((s, n) => s + n.lon!, 0) / ns.length;
  }
  if (lat == null || lon == null) continue;
  const key = `${t.name}|${cat}`;
  if (seen.has(key)) continue; // e.g. one plaza mapped as several building parts
  seen.add(key);
  const w = geoToWorld({ lat, lon });
  const kind = ['amenity', 'shop', 'leisure', 'healthcare', 'tourism', 'office', 'building'].map((k) => (t[k] ? `${k}=${t[k]}` : '')).find(Boolean) ?? '';
  pois.push({ id: `osm-${e.type[0]}${e.id}`, name: t.name, category: cat, osm: kind, lat: +lat.toFixed(6), lon: +lon.toFixed(6), x: +w.x.toFixed(2), z: +w.z.toFixed(2) });
}

const T = D.terrain;
const x0 = T.origin[0], z0 = T.origin[1], x1 = x0 + T.step * (T.size - 1), z1 = z0 + T.step * (T.heights.length / T.size - 1);
const sw = ll(x0, z1), ne = ll(x1, z0);
let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
for (const r of roads) for (const [x, y] of r.pts) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
const out = { attribution: '© OpenStreetMap contributors (ODbL 1.0)', districtId: 'wuse-2', bbox: [bx0, by0, bx1, by1], playable: [sw[0], sw[1], ne[0], ne[1]], roads, pois };
const file = path.join(ROOT, 'apps/client/public/geo/streets/wuse-2.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out));
// index of street-level files (the map loads it first; a new district is one more entry)
const indexFile = path.join(ROOT, 'apps/client/public/geo/streets/index.json');
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { districts: [] };
index.districts = [...index.districts.filter((d: { districtId: string }) => d.districtId !== 'wuse-2'), { districtId: 'wuse-2', file: 'wuse-2.json', bbox: out.bbox }];
fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
console.log(`${path.relative(ROOT, file)}: ${roads.length} roads, ${pois.length} points of interest (${[...new Set(pois.map((p) => p.category))].join(', ')}), ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
