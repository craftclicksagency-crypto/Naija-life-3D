/**
 * Street-level map data of the playable Wuse II area for the full-screen map:
 *  - roads: the same OSM centrelines the game is built and driven on (wuse2-benchmark.json), with
 *    their GEO-3A widths, converted to WGS84 through NL-WUSE2-TM (so map and game agree);
 *  - points of interest: named OSM features in the benchmark download (data/geo/raw/osm-benchmark.json),
 *    sorted into destination categories, with their game position.
 *
 * Wuse II Stage C.1: the roads of every built section, not only the window: the expansion tiles' OSM ways
 * (apps/client/public/geo/tiles/<id>/tile.json, widths from their roads.json) are added after the window's, each way once.
 * The route network (world/link/networkStore.ts) and the map are built from this one list, so they show the same roads.
 *
 * Usage: node tools/geo/build-street-map.ts
 * Output: apps/client/public/geo/streets/wuse-2.json (+ entry in streets/index.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoToGrid, geoToWorld, worldToGeo } from '../../packages/shared/src/geo.ts';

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
const TILES_DIR = path.join(ROOT, 'apps/client/public/geo/tiles');
const tileIndex = JSON.parse(fs.readFileSync(path.join(TILES_DIR, 'index.json'), 'utf8')).tiles as { id: string; bounds: { min: [number, number]; max: [number, number] } }[];
const haveIds = new Set(roads.map((r: { osmId: number }) => r.osmId));
for (const t of tileIndex) {
  const grey = JSON.parse(fs.readFileSync(path.join(TILES_DIR, t.id, 'tile.json'), 'utf8'));
  const rd = JSON.parse(fs.readFileSync(path.join(TILES_DIR, t.id, 'roads.json'), 'utf8'));
  for (const r of grey.roads) {
    if (haveIds.has(r.osmId)) continue;
    haveIds.add(r.osmId);
    roads.push({ osmId: r.osmId, name: r.name, highway: r.highway, oneway: r.oneway === true || r.oneway === 'yes', lanes: r.lanes ?? null, width: rd.roads.find((m: { osmId: number }) => m.osmId === r.osmId)?.widthM ?? 7, pts: r.points.map(([x, z]: [number, number]) => ll(x, z)), xz: r.points });
  }
}

// WLD-24: the footpaths of the built sections (OSM highway=footway, path, steps, pedestrian), for walking routes only. They are
// projected as tools/geo/build-benchmark.mjs projects the roads (to the centimetre), so a footpath that shares an OSM node
// with a street meets it at the same point. `joined`: reaches a street through shared nodes (directly or by other footpaths);
// the rest meet no street node in OSM and are drawn on the map but not routed on (no joins are made up). Widths: the OSM
// width tag where mapped, else a game default by kind (OSM maps none here).
const FOOT = /^(footway|path|steps|pedestrian)$/;
const FOOT_W: Record<string, number> = { footway: 2, path: 1.5, steps: 2, pedestrian: 4 };
const W = (lat: number, lon: number): [number, number] => { const g = geoToGrid({ lat, lon }); return [Math.round(g.e * 100) / 100, Math.round(-g.n * 100) / 100]; };
const footpaths: { osmId: number; name: string | null; highway: string; width: number; joined: boolean; xz: [number, number][] }[] = [];
{
  const raws = [path.join(ROOT, 'data/geo/raw/osm-benchmark.json'), ...tileIndex.map((t) => path.join(ROOT, 'data/geo/tiles', t.id, 'raw/osm-benchmark.json'))];
  const ids = new Set<number>();
  for (const f of raws) {
    if (!fs.existsSync(f)) continue;
    const els = JSON.parse(fs.readFileSync(f, 'utf8')).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }[];
    const nl = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
    for (const e of els) {
      if (e.type !== 'way' || !FOOT.test(e.tags?.highway ?? '') || ids.has(e.id)) continue;
      const xz = (e.nodes ?? []).map((id) => nl.get(id)).filter((n) => n?.lat != null).map((n) => W(n!.lat!, n!.lon!));
      if (xz.length < 2) continue;
      ids.add(e.id);
      const w = parseFloat(e.tags!.width ?? '');
      footpaths.push({ osmId: e.id, name: e.tags!.name ?? null, highway: e.tags!.highway, width: Number.isFinite(w) && w > 0 ? w : FOOT_W[e.tags!.highway], joined: false, xz });
    }
  }
  const k = (p: [number, number]) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const reach = new Set<string>(roads.flatMap((r: { xz: [number, number][] }) => r.xz.map(k)));
  for (let grew = true; grew;) {
    grew = false;
    for (const f of footpaths) if (!f.joined && f.xz.some((p) => reach.has(k(p)))) { f.joined = true; f.xz.forEach((p) => reach.add(k(p))); grew = true; }
  }
}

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
const sections = [[sw[0], sw[1], ne[0], ne[1]], ...tileIndex.map((t) => { const a = ll(t.bounds.min[0], t.bounds.max[1]), b = ll(t.bounds.max[0], t.bounds.min[1]); return [a[0], a[1], b[0], b[1]]; })];
// Wuse II Stage C.2: the roads mapped in OSM around the built sections that the game has not built (the district download
// and every section download; drivable classes only, each way once) go to their own file, drawn as "mapped only".
const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service)(_link)?$/;
const mapped: { osmId: number; name: string | null; highway: string; pts: [number, number][] }[] = [];
const mappedIds = new Set<number>(haveIds as Set<number>);
const r5 = (v: number) => +v.toFixed(5);
type El = { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };
for (const e of JSON.parse(fs.readFileSync(path.join(ROOT, 'data/geo/raw/osm-wuse2-full.json'), 'utf8')).elements as El[]) {
  if (e.type !== 'way' || !DRIVE.test(e.tags?.highway ?? '') || !e.geometry?.length || mappedIds.has(e.id)) continue;
  mappedIds.add(e.id);
  mapped.push({ osmId: e.id, name: e.tags!.name ?? null, highway: e.tags!.highway, pts: e.geometry.map((q) => [r5(q.lon), r5(q.lat)]) });
}
for (const d of fs.readdirSync(path.join(ROOT, 'data/geo/tiles'))) {
  const f = path.join(ROOT, 'data/geo/tiles', d, 'raw/osm-benchmark.json');
  if (!fs.existsSync(f)) continue;
  const els = JSON.parse(fs.readFileSync(f, 'utf8')).elements as El[];
  const nl = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
  for (const e of els) {
    if (e.type !== 'way' || !DRIVE.test(e.tags?.highway ?? '') || mappedIds.has(e.id)) continue;
    const pts = (e.nodes ?? []).map((id) => nl.get(id)).filter((n) => n?.lat != null).map((n) => [r5(n!.lon!), r5(n!.lat!)] as [number, number]);
    if (pts.length < 2) continue;
    mappedIds.add(e.id);
    mapped.push({ osmId: e.id, name: e.tags!.name ?? null, highway: e.tags!.highway, pts });
  }
}
const mappedOut = { attribution: '© OpenStreetMap contributors (ODbL 1.0)', districtId: 'wuse-2', note: 'Roads mapped in OpenStreetMap around Wuse II that the game has not built: shown on the map as "mapped only", not drivable.', roads: mapped };
fs.writeFileSync(path.join(ROOT, 'apps/client/public/geo/streets/wuse-2-mapped.json'), JSON.stringify(mappedOut));
console.log(`apps/client/public/geo/streets/wuse-2-mapped.json: ${mapped.length} mapped-only roads, ${(JSON.stringify(mappedOut).length / 1024).toFixed(0)} KB`);
// Stage C.3: the roads ship their game coordinates (xz) only; the map derives WGS84 points from them (streetRoadPts in
// packages/shared/src/nationalMap.ts, the same worldToGeo used above), which keeps the file within its size budget
const out = { attribution: '© OpenStreetMap contributors (ODbL 1.0)', districtId: 'wuse-2', bbox: [bx0, by0, bx1, by1], playable: [sw[0], sw[1], ne[0], ne[1]], sections, roads: roads.map(({ pts, ...r }: { pts: unknown }) => r), footpaths, pois, mapped: 'wuse-2-mapped.json' };
const file = path.join(ROOT, 'apps/client/public/geo/streets/wuse-2.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(out));
// index of street-level files (the map loads it first; a new district is one more entry)
const indexFile = path.join(ROOT, 'apps/client/public/geo/streets/index.json');
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { districts: [] };
index.districts = [...index.districts.filter((d: { districtId: string }) => d.districtId !== 'wuse-2'), { districtId: 'wuse-2', file: 'wuse-2.json', bbox: out.bbox }];
fs.writeFileSync(indexFile, `${JSON.stringify(index, null, 2)}\n`);
console.log(`${path.relative(ROOT, file)}: ${roads.length} roads, ${footpaths.length} footpaths (${footpaths.filter((f) => f.joined).length} joined to the streets), ${pois.length} points of interest (${[...new Set(pois.map((p) => p.category))].join(', ')}), ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
