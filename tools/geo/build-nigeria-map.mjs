/**
 * Builds the national map data from the raw OSM downloads (tools/geo/fetch-nigeria.mjs):
 * boundary rings are stitched from the relations' member ways, simplified per level of detail
 * (Douglas–Peucker in metres) and written as small JSON files that the full-screen map fetches on
 * demand (never part of the game bundle or the 3D scene):
 *
 *   apps/client/public/geo/ng-national.json   country + 37 states (≈1.5 km tolerance) + cities
 *   apps/client/public/geo/ng-states.json     37 states (≈150 m tolerance) + towns   (loaded when zoomed in)
 *   apps/client/public/geo/ng-fct.json        FCT area councils (≈60 m) + districts (≈8 m) + FCT places
 *
 * Usage: node tools/geo/build-nigeria-map.mjs
 * Every feature keeps its OSM id; nothing is added that is not in the source data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RAW, ROOT, rel } from './lib.mjs';

const OUT = path.join(ROOT, 'apps/client/public/geo');
const load = (id) => JSON.parse(fs.readFileSync(path.join(RAW, `${id}.json`), 'utf8')).elements;
const M_PER_DEG = 111_320;

/** Stitch the member ways of one role into closed rings ([lon, lat] points). */
function rings(relation, role) {
  const segs = relation.members.filter((m) => m.type === 'way' && (m.role || 'outer') === role && m.geometry?.length > 1).map((m) => m.geometry.map((g) => [g.lon, g.lat]));
  const key = (p) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;
  const out = [];
  const pool = segs.slice();
  while (pool.length) {
    let ring = pool.shift();
    let guard = 0;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && guard++ < 100000) {
      const end = key(ring[ring.length - 1]);
      const i = pool.findIndex((s) => key(s[0]) === end || key(s[s.length - 1]) === end);
      if (i < 0) break; // open ring (clipped boundary in the source): kept as is
      const s = pool.splice(i, 1)[0];
      ring = ring.concat(key(s[0]) === end ? s.slice(1) : s.slice().reverse().slice(1));
    }
    if (ring.length >= 4) out.push(ring);
  }
  return out;
}

/** Douglas–Peucker on [lon, lat] with a tolerance in metres (local equirectangular). */
function simplify(pts, tolM) {
  if (pts.length < 4) return pts;
  const lat0 = (pts[0][1] * Math.PI) / 180, kx = M_PER_DEG * Math.cos(lat0), ky = M_PER_DEG;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a][0] * kx, ay = pts[a][1] * ky, bx = pts[b][0] * kx, by = pts[b][1] * ky;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * kx, py = pts[i][1] * ky;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tolM) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const round = (pts, dp) => pts.map(([x, y]) => [+x.toFixed(dp), +y.toFixed(dp)]);
function ringArea(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(s / 2); }
function feature(relation, tolM, dp, minAreaFrac = 0.0005) {
  const outer = rings(relation, 'outer'), inner = rings(relation, 'inner');
  const total = outer.reduce((s, r) => s + ringArea(r), 0);
  const keepRing = (r) => ringArea(r) >= total * minAreaFrac; // drops slivers/islets below the tolerance
  const sim = (r) => round(simplify(r, tolM), dp);
  return { outer: outer.filter(keepRing).map(sim).filter((r) => r.length >= 4), inner: inner.filter(keepRing).map(sim).filter((r) => r.length >= 4) };
}
function bbox(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of polys) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [+x0.toFixed(5), +y0.toFixed(5), +x1.toFixed(5), +y1.toFixed(5)];
}
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const inFeature = (f, x, y) => f.outer.some((r) => inRing(r, x, y)) && !f.inner.some((r) => inRing(r, x, y));
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// --- states -----------------------------------------------------------------------------------
const stateRels = load('osm-ng-states');
const country = load('osm-ng-country')[0];
const mk = (r, tol, dp) => {
  const f = feature(r, tol, dp);
  return { id: (r.tags['ISO3166-2'] ?? '').toLowerCase() || slug(r.tags.name), name: r.tags.name, iso: r.tags['ISO3166-2'] ?? null, osmId: r.id, bbox: bbox(f.outer), ...f };
};
const statesLow = stateRels.map((r) => mk(r, 1500, 3));
const statesHigh = stateRels.map((r) => mk(r, 150, 4));
const countryLow = { name: country.tags.name, osmId: country.id, ...feature(country, 1500, 3) };

// --- places -----------------------------------------------------------------------------------
const stateOf = (lon, lat) => statesHigh.find((s) => inFeature(s, lon, lat))?.id ?? null;
const places = load('osm-ng-places').map((n) => ({ id: `n${n.id}`, name: n.tags.name, kind: n.tags.place, lat: +n.lat.toFixed(5), lon: +n.lon.toFixed(5), population: n.tags.population ? Number(String(n.tags.population).replace(/[^0-9]/g, '')) || null : null, capital: n.tags.capital ?? null, state: stateOf(n.lon, n.lat) }));

// --- FCT ----------------------------------------------------------------------------------------
const fctRels = load('osm-ng-fct-districts');
const councils = fctRels.filter((r) => r.tags.admin_level === '6').map((r) => ({ id: slug(r.tags.name), name: r.tags.name, osmId: r.id, ...feature(r, 60, 5) })).map((c) => ({ ...c, bbox: bbox(c.outer) }));
const districts = fctRels.filter((r) => r.tags.admin_level !== '6').map((r) => {
  const f = feature(r, 8, 5);
  return { id: slug(r.tags.name), name: r.tags.name, osmId: r.id, adminLevel: Number(r.tags.admin_level), zone: r.tags.description ?? null, bbox: bbox(f.outer), ...f };
});
const districtOf = (lon, lat) => districts.find((d) => inFeature(d, lon, lat))?.id ?? null;
const councilOf = (lon, lat) => councils.find((d) => inFeature(d, lon, lat))?.id ?? null;
const fctPlaces = load('osm-ng-fct-places').map((n) => ({ id: `n${n.id}`, name: n.tags.name, kind: n.tags.place, lat: +n.lat.toFixed(5), lon: +n.lon.toFixed(5), district: districtOf(n.lon, n.lat), council: councilOf(n.lon, n.lat) }));

const attribution = '© OpenStreetMap contributors (ODbL 1.0)';
const write = (name, data) => {
  fs.mkdirSync(OUT, { recursive: true });
  const f = path.join(OUT, name);
  const s = JSON.stringify(data);
  fs.writeFileSync(f, s);
  console.log(`${rel(f)}: ${(s.length / 1024).toFixed(0)} KB`);
};
write('ng-national.json', { attribution, generated: new Date().toISOString().slice(0, 10), country: { ...countryLow, bbox: bbox(countryLow.outer) }, states: statesLow, cities: places.filter((p) => p.kind === 'city') });
write('ng-states.json', { attribution, states: statesHigh, towns: places.filter((p) => p.kind === 'town') });
write('ng-fct.json', { attribution, councils, districts, places: fctPlaces });
console.log(`states ${statesLow.length}, cities ${places.filter((p) => p.kind === 'city').length}, towns ${places.filter((p) => p.kind === 'town').length}, places without a state ${places.filter((p) => !p.state).length}, FCT councils ${councils.length}, districts ${districts.length}, FCT places ${fctPlaces.length}`);
