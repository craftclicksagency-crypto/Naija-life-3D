/**
 * Audit of the districts around the playable Wuse II window, to choose the next expansion corridor
 * on evidence: OSM data coverage per district (roads by class, building footprints, height tags,
 * signals, crossings, bus stops, parking, trees) and road continuity from the playable window
 * (which districts the drivable network reaches within a driving distance, along which named roads).
 *
 * Reads only local data: the Geofabrik extract (ODbL, © OpenStreetMap contributors) and the FCT
 * district boundaries (data/geo/raw/osm-ng-fct-districts.json). Writes data/geo/district-audit.json
 * and prints a summary. Nothing in the game reads it.
 *
 * Also scores the eight 600 m squares around the window (expansion tiles, tools/geo/tiles.mjs offsets):
 * footprints, height tags, drivable road length, the districts they cover, and the drivable roads that
 * cross the shared edge with the window (road continuity into the playable area).
 *
 * Usage: node tools/geo/audit-districts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { BENCHMARK, RAW, ROOT, rel } from './lib.mjs';
import { readBlocks } from './pbf.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

const PBF = path.join(RAW, 'extract/nigeria-latest.osm.pbf');
const BOX = { s: 9.01, w: 7.425, n: 9.12, e: 7.535 };
const REACH_M = 3000; // driving distance from the playable window
const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)(_link)?$/;

// ---- district polygons (outer ways; even-odd over all outer segments needs no ring assembly)
const districts = JSON.parse(fs.readFileSync(path.join(RAW, 'osm-ng-fct-districts.json'), 'utf8')).elements
  .filter((e) => e.tags?.admin_level === '7')
  .map((e) => ({ name: e.tags.name, osmId: e.id, segs: e.members.filter((m) => m.type === 'way' && m.role === 'outer').flatMap((m) => m.geometry.slice(1).map((p, i) => [m.geometry[i], p])) }));
const inside = (d, lat, lon) => {
  let c = false;
  for (const [a, b] of d.segs) if ((a.lat > lat) !== (b.lat > lat) && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) c = !c;
  return c;
};
const districtOf = (lat, lon) => districts.find((d) => inside(d, lat, lon))?.name ?? null;

// the playable window (Wuse II benchmark square)
const half = BENCHMARK.halfSize ?? 300;
const c0 = geoToGrid({ lat: BENCHMARK.centre?.lat ?? BENCHMARK.lat, lon: BENCHMARK.centre?.lon ?? BENCHMARK.lon });
const grid = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e - c0.e, g.n - c0.n]; };
const inWindow = (lat, lon) => { const [x, y] = grid(lat, lon); return Math.abs(x) <= half && Math.abs(y) <= half; };

// ---- one pass: nodes in the box (sorted extracts list nodes before ways), then ways that use them
const coords = new Map();
const tagged = [];
const ways = [];
const t0 = Date.now();
const header = readBlocks(PBF, {
  node(id, lat, lon, tags) {
    if (lat < BOX.s || lat > BOX.n || lon < BOX.w || lon > BOX.e) return;
    coords.set(id, [lat, lon]);
    if (tags) tagged.push({ lat, lon, tags });
  },
  way(id, tags, refs) {
    if (!tags || !(tags.highway || tags.building || tags.amenity === 'parking' || tags.landuse || tags.natural || tags.leisure)) return;
    const r = refs();
    if (!r.length || !coords.has(r[0])) return;
    ways.push({ id, tags, refs: r });
  },
  relation() {},
}, { nodes: true, ways: true }, { allTags: true });
console.log(`read ${rel(PBF)} in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${coords.size} nodes, ${ways.length} ways in the box`);

// ---- per-district coverage
const blank = () => ({ roadKm: {}, namedRoadKm: 0, roadKmTotal: 0, onewayKm: 0, lanesTaggedKm: 0, buildings: 0, buildingAreaM2: 0, heightTagged: 0, levelsTagged: 0, namedBuildings: 0, signals: 0, crossings: 0, busStops: 0, parkingAreas: 0, trees: 0, greenAreas: 0 });
const stats = Object.fromEntries(districts.map((d) => [d.name, blank()]));
const pts = (w) => w.refs.map((r) => coords.get(r)).filter(Boolean);
const lenM = (p) => p.slice(1).reduce((s, q, i) => { const [ax, ay] = grid(...p[i]), [bx, by] = grid(...q); return s + Math.hypot(bx - ax, by - ay); }, 0);
const areaM2 = (p) => { const g = p.map((q) => grid(...q)); let a = 0; for (let i = 0; i < g.length; i++) { const [x1, y1] = g[i], [x2, y2] = g[(i + 1) % g.length]; a += x1 * y2 - x2 * y1; } return Math.abs(a / 2); };
for (const w of ways) {
  const p = pts(w);
  if (p.length < 2) continue;
  if (w.tags.highway && DRIVE.test(w.tags.highway)) {
    // road length is split per district by segment midpoints
    for (let i = 1; i < p.length; i++) {
      const d = districtOf((p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2);
      if (!d) continue;
      const L = lenM([p[i - 1], p[i]]) / 1000, s = stats[d], cls = w.tags.highway.replace('_link', '');
      s.roadKm[cls] = (s.roadKm[cls] ?? 0) + L; s.roadKmTotal += L;
      if (w.tags.name) s.namedRoadKm += L;
      if (w.tags.oneway === 'yes') s.onewayKm += L;
      if (w.tags.lanes) s.lanesTaggedKm += L;
    }
    continue;
  }
  const lat = p.reduce((a, q) => a + q[0], 0) / p.length, lon = p.reduce((a, q) => a + q[1], 0) / p.length;
  const d = districtOf(lat, lon);
  if (!d) continue;
  const s = stats[d];
  if (w.tags.building) {
    s.buildings++; s.buildingAreaM2 += areaM2(p);
    if (w.tags.height) s.heightTagged++;
    if (w.tags['building:levels']) s.levelsTagged++;
    if (w.tags.name) s.namedBuildings++;
  } else if (w.tags.amenity === 'parking') s.parkingAreas++;
  else if (/^(grass|forest|meadow|recreation_ground)$/.test(w.tags.landuse ?? '') || /^(wood|scrub|grassland)$/.test(w.tags.natural ?? '') || /^(park|garden)$/.test(w.tags.leisure ?? '')) s.greenAreas++;
}
for (const n of tagged) {
  const d = districtOf(n.lat, n.lon);
  if (!d) continue;
  const s = stats[d], t = n.tags;
  if (t.highway === 'traffic_signals') s.signals++;
  if (t.highway === 'crossing' || t.crossing) s.crossings++;
  if (t.highway === 'bus_stop' || t.public_transport === 'platform') s.busStops++;
  if (t.natural === 'tree') s.trees++;
}

// ---- continuity: driving distance from the playable window over the OSM drivable network
const adj = new Map();
const link = (a, b, L, name) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, L, name]); };
for (const w of ways) {
  if (!w.tags.highway || !DRIVE.test(w.tags.highway) || w.tags.access === 'private' || w.tags.access === 'no') continue;
  for (let i = 1; i < w.refs.length; i++) {
    const a = coords.get(w.refs[i - 1]), b = coords.get(w.refs[i]);
    if (!a || !b) continue;
    const L = lenM([a, b]), name = w.tags.name ?? null;
    link(w.refs[i - 1], w.refs[i], L, name);
    if (w.tags.oneway !== 'yes') link(w.refs[i], w.refs[i - 1], L, name);
  }
}
const dist = new Map(), via = new Map();
const queue = [];
for (const id of adj.keys()) { const [lat, lon] = coords.get(id); if (inWindow(lat, lon)) { dist.set(id, 0); via.set(id, []); queue.push([0, id]); } }
// Dijkstra with a simple binary heap
const heap = { a: queue.slice(), push(x) { this.a.push(x); let i = this.a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.a[p][0] <= this.a[i][0]) break; [this.a[p], this.a[i]] = [this.a[i], this.a[p]]; i = p; } }, pop() { const top = this.a[0], last = this.a.pop(); if (this.a.length) { this.a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < this.a.length && this.a[l][0] < this.a[m][0]) m = l; if (r < this.a.length && this.a[r][0] < this.a[m][0]) m = r; if (m === i) break; [this.a[m], this.a[i]] = [this.a[i], this.a[m]]; i = m; } } return top; } };
heap.a.sort((x, y) => x[0] - y[0]);
while (heap.a.length) {
  const [d, u] = heap.pop();
  if (d > (dist.get(u) ?? Infinity) || d > REACH_M) continue;
  for (const [v, L, name] of adj.get(u) ?? []) {
    const nd = d + L;
    if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); const pv = via.get(u); via.set(v, name && pv.at(-1) !== name ? [...pv, name].slice(-4) : pv); heap.push([nd, v]); }
  }
}
const reach = {};
for (const [id, d] of dist) {
  const [lat, lon] = coords.get(id), name = districtOf(lat, lon);
  if (!name) continue;
  const r = (reach[name] ??= { nearestDriveM: Infinity, reachableRoadNodes: 0, via: null });
  r.reachableRoadNodes++;
  if (d < r.nearestDriveM) { r.nearestDriveM = Math.round(d); r.via = via.get(id); }
}

// ---- the eight neighbouring 600 m squares (same grid as the window)
const tileOf = (lat, lon) => { const [x, y] = grid(lat, lon); return [Math.floor((x + half) / (2 * half)), Math.floor((y + half) / (2 * half))]; }; // [east, north] in windows
const tiles = {};
for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) tiles[`${dx},${-dy}`] = { offset: [dx, -dy], buildings: 0, heightTagged: 0, roadKm: 0, districts: {}, crossingRoads: new Set() };
const tileKey = (lat, lon) => { const [tx, ty] = tileOf(lat, lon); return `${tx},${-ty}`; };
for (const w of ways) {
  const p = pts(w);
  if (p.length < 2) continue;
  if (w.tags.highway && DRIVE.test(w.tags.highway)) {
    for (let i = 1; i < p.length; i++) {
      const a = tileKey(...p[i - 1]), b = tileKey(...p[i]);
      const t = tiles[b];
      if (t) t.roadKm += lenM([p[i - 1], p[i]]) / 1000;
      // a segment from the window (0,0) into a neighbour crosses their shared edge
      if (a === '0,0' && tiles[b]) tiles[b].crossingRoads.add(w.tags.name ?? `way ${w.id}`);
      if (b === '0,0' && tiles[a]) tiles[a].crossingRoads.add(w.tags.name ?? `way ${w.id}`);
    }
  } else if (w.tags.building) {
    const lat = p.reduce((s, q) => s + q[0], 0) / p.length, lon = p.reduce((s, q) => s + q[1], 0) / p.length;
    const t = tiles[tileKey(lat, lon)];
    if (!t) continue;
    t.buildings++;
    if (w.tags.height || w.tags['building:levels']) t.heightTagged++;
    const d = districtOf(lat, lon) ?? 'none';
    t.districts[d] = (t.districts[d] ?? 0) + 1;
  }
}
const tileRows = Object.values(tiles).map((t) => ({ offset: t.offset, buildings: t.buildings, heightOrLevelsTagged: t.heightTagged, roadKm: +t.roadKm.toFixed(2), crossingRoads: [...t.crossingRoads].sort(), districts: Object.fromEntries(Object.entries(t.districts).sort((a, b) => b[1] - a[1])) }));
// where the playable window itself lies, by footprint
const inWin = {};
for (const w of ways) { if (!w.tags.building) continue; const p = pts(w); if (p.length < 3) continue; const lat = p.reduce((s, q) => s + q[0], 0) / p.length, lon = p.reduce((s, q) => s + q[1], 0) / p.length; if (!inWindow(lat, lon)) continue; const d = districtOf(lat, lon) ?? 'none'; inWin[d] = (inWin[d] ?? 0) + 1; }

const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v && typeof v === 'object' && !Array.isArray(v) ? round(v) : v]));
const rows = districts.map((d) => ({ district: d.name, osmRelation: d.osmId, ...round(stats[d.name]), continuity: reach[d.name] ?? { nearestDriveM: null, reachableRoadNodes: 0, via: null } }))
  .filter((r) => r.roadKmTotal > 0 || r.buildings > 0)
  .sort((a, b) => (a.continuity.nearestDriveM ?? 1e9) - (b.continuity.nearestDriveM ?? 1e9));
const out = {
  generated: new Date().toISOString(),
  source: { extract: rel(PBF), replicationTimestamp: header?.timestamp ?? null, licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors' },
  note: 'Coverage of OSM data only (what the extract holds), not of the real world. Districts are OSM admin_level 7 boundaries. Continuity is driving distance over OSM drivable ways from any road node inside the playable Wuse II window, limited to ' + REACH_M + ' m.',
  districts: rows,
  window: { ...{ centre: BENCHMARK.centre ?? null, halfSizeM: half }, buildingsByDistrict: inWin },
  tiles: tileRows,
};
fs.writeFileSync(path.join(ROOT, 'data/geo/district-audit.json'), JSON.stringify(out, null, 1));
for (const r of rows) console.log(`${r.district.padEnd(26)} drive ${String(r.continuity.nearestDriveM ?? '-').padStart(5)} m | roads ${r.roadKmTotal.toFixed(1).padStart(5)} km (named ${Math.round((100 * r.namedRoadKm) / (r.roadKmTotal || 1))} %) | buildings ${String(r.buildings).padStart(5)} (height ${r.heightTagged}, levels ${r.levelsTagged}) | signals ${r.signals} crossings ${r.crossings} bus ${r.busStops} | via ${(r.continuity.via ?? []).join(' → ')}`);
console.log('window footprints by district', JSON.stringify(inWin));
for (const t of tileRows) console.log(`tile [${t.offset}] buildings ${t.buildings} (tagged ${t.heightOrLevelsTagged}) roads ${t.roadKm} km | crossing ${t.crossingRoads.length}: ${t.crossingRoads.join(', ')} | ${JSON.stringify(t.districts)}`);
console.log(`wrote ${rel(path.join(ROOT, 'data/geo/district-audit.json'))}`);
