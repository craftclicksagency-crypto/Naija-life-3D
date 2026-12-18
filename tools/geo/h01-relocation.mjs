/**
 * H01 planning evidence: the Abuja Estate building audit and a proposed new location for every building.
 * Reads the game's own definitions; changes nothing in the game.
 *
 * Wuse II plots are real OSM footprints that the game already draws (the base square, wuse2-e1, wuse2-s1), inside the
 * Wuse II boundary. A footprint is never offered when it has a name, an amenity / office / shop / tourism / religion
 * tag, a named or tagged point inside it, or an id the client source already refers to. "Residential" is the game's
 * own inference (buildingKit classify → H: under 9 m, not commercial); OSM has no residential tags here.
 *
 * Fit: the model goes into the footprint's minimum-area rectangle, at scale ratio 0.8–1.25 of its estate size, with the
 * rectangle ≥ 80% filled by the outline, clear of other buildings and ≥ 5 m from any road centreline.
 *
 * Usage: node tools/geo/h01-relocation.mjs → docs/abuja/h01/relocation-inventory.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { wuse2Ring, inRing } from './wuse2-boundary.mjs';
import { geoToGrid, gridToGeo } from '../../packages/shared/src/geo.ts';
import { classify } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';
import { ESTATE_ADDITIONS } from '../../apps/client/src/world/buildings/estateAdditions.ts';

const CLIENT = path.join(ROOT, 'apps/client');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const r1 = (v) => +v.toFixed(1), r2 = (v) => +v.toFixed(2);
const xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const ring = wuse2Ring();

// ---- the footprints the game draws
const sets = [['wuse2 base square', read(path.join(CLIENT, 'src/world/wuse2/geo/wuse2-benchmark.json'))]];
for (const t of read(path.join(CLIENT, 'public/geo/tiles/index.json')).tiles) sets.push([t.id, read(path.join(CLIENT, 'public', t.base, t.files.grey))]);
const all = new Map(), roads = new Map();
for (const [section, d] of sets) {
  for (const b of d.buildings ?? []) if (!all.has(b.osmId)) all.set(b.osmId, { ...b, section });
  for (const r of d.roads ?? []) if (!roads.has(r.osmId)) roads.set(r.osmId, r);
}
// ---- exclusions
const tags = new Map(), points = [];
for (const e of loadH01Osm().els) {
  if (e.type === 'node') { if (e.lat && Object.keys(e.tags ?? {}).some((k) => ['name', 'amenity', 'shop', 'office', 'tourism'].includes(k))) points.push(xy(e.lat, e.lon)); } else tags.set(e.id, e.tags ?? {});
}
const referred = new Set();
const walk = (dir) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx?$/.test(f.name)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\b\d{8,10}\b/g)) referred.add(Number(m[0])); } };
walk(path.join(CLIENT, 'src'));
const PUBLIC_TAGS = ['name', 'amenity', 'office', 'shop', 'tourism', 'religion', 'historic', 'government', 'diplomatic', 'healthcare', 'leisure'];
const excluded = { outsideWuse2: 0, namedOrPublic: 0, pointInside: 0, usedByGame: 0 };

const area = (f) => Math.abs(f.reduce((a, [x, z], i) => { const [p, q] = f[(i + 1) % f.length]; return a + x * q - p * z; }, 0)) / 2;
function rect(fp) {
  let best = null;
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i], b = fp[(i + 1) % fp.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 1e-6) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], S = fp.map((p) => p[0] * u[0] + p[1] * u[1]), T = fp.map((p) => -p[0] * u[1] + p[1] * u[0]);
    const s0 = Math.min(...S), s1 = Math.max(...S), t0 = Math.min(...T), t1 = Math.max(...T), A = (s1 - s0) * (t1 - t0);
    if (!best || A < best.A) { const s = (s0 + s1) / 2, t = (t0 + t1) / 2; best = { A, L: s1 - s0, W: t1 - t0, u, c: [s * u[0] - t * u[1], s * u[1] + t * u[0]] }; }
  }
  return best;
}
const segDist = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
const nearestRoad = (p, named) => { let best = { d: Infinity }; for (const r of roads.values()) { if (named && !r.name) continue; for (let i = 1; i < r.points.length; i++) { const d = segDist(p, r.points[i - 1], r.points[i]); if (d < best.d) best = { d, r }; } } return best; };

const plots = [];
for (const b of all.values()) {
  const c = b.footprint.reduce((a, p) => [a[0] + p[0] / b.footprint.length, a[1] + p[1] / b.footprint.length], [0, 0]);
  if (!b.footprint.every((p) => inRing(p[0], p[1], ring))) { excluded.outsideWuse2++; continue; }
  const t = tags.get(b.osmId) ?? {};
  if (PUBLIC_TAGS.some((k) => t[k])) { excluded.namedOrPublic++; continue; }
  if (points.some((p) => inRing(p[0], p[1], b.footprint))) { excluded.pointInside++; continue; }
  if (referred.has(b.osmId)) { excluded.usedByGame++; continue; }
  const R = rect(b.footprint), v = [-R.u[1], R.u[0]];
  const at = (s, q) => [R.c[0] + R.u[0] * s * R.L / 2 + v[0] * q * R.W / 2, R.c[1] + R.u[1] * s * R.L / 2 + v[1] * q * R.W / 2];
  const edge = []; for (let i = 0; i <= 12; i++) { const w = i / 6 - 1; edge.push(at(w, 1), at(w, -1), at(1, w), at(-1, w)); }
  const near = [...all.values()].filter((o) => o !== b && Math.hypot(o.footprint[0][0] - c[0], o.footprint[0][1] - c[1]) < 120);
  const clear = !edge.some((p) => near.some((o) => inRing(p[0], p[1], o.footprint)));
  const roadGap = Math.min(...[at(1, 1), at(1, -1), at(-1, 1), at(-1, -1)].map((p) => nearestRoad(p).d));
  const A = area(b.footprint);
  plots.push({ osmId: b.osmId, section: b.section, centre: R.c, L: R.L, W: R.W, u: R.u, v, area: A, outline: A / R.A, height: b.height ?? null, archetype: classify(b).archetype, clear, roadGap });
}

// ---- every estate building
const street = fs.readFileSync(path.join(CLIENT, 'src/world/streetlife/StreetContent.tsx'), 'utf8');
const grab = (name) => street.slice(street.indexOf(`const ${name}:`)).split('= [')[1].split('];')[0];
const houses = [...grab('houses').matchAll(/\[(-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (\d), '(\w+)', '(\w+)'\]/g)].map((m) => ({ s: +m[1], length: +m[2], depth: +m[3], frontU: +m[4], floors: +m[5], roof: m[6], wall: m[7] }));
const blocks = [...grab('blocks').matchAll(/\[(-?[\d.]+), (-?[\d.]+), '(\w+)'\]/g)].map((m) => ({ s: +m[1], length: +m[2], style: m[3] }));
if (houses.length !== 8 || blocks.length !== 10) throw new Error(`StreetContent changed: ${houses.length} houses, ${blocks.length} blocks`);

const CATEGORY = { villa: 'luxury', farmhouse: 'luxury', 'red-house': 'middle-class', haven: 'middle-class', hearth: 'middle-class', apartments: 'self-contained-apartments' };
// the six models that already stand in Wuse II as copies: the original takes over its copy's plot (wuse2CopyPlan.ts)
const copySrc = fs.readFileSync(path.join(CLIENT, 'src/world/wuse2/wuse2CopyPlan.ts'), 'utf8');
const copies = new Map([...copySrc.matchAll(/model: '([\w-]+)', osmId: (\d+)/g)].map((m) => [m[1], Number(m[2])]));
const items = [];
for (const b of ESTATE_ADDITIONS) items.push({
  id: b.id, currentName: b.name, source: 'world/buildings/estateAdditions.ts', kind: 'owner model (Meshy)', model: `models/buildings (${b.id})`, use: b.use, category: CATEGORY[b.id] ?? null,
  current: { s: r1(b.s), u: r1(b.centreU), side: b.side }, front: b.frontage, depth: b.depth, tall: b.tall, flex: false,
  keep: { buildingId: b.id, roomId: b.room.id, placeId: b.placeId ?? null, mapPlaceId: `estate-${b.id}`, interactions: [`estate_enter_${b.id}`, `estate_exit_${b.id}`, ...(b.counters.length ? [`estate_counter_${b.id}`] : [])] },
});
houses.forEach((h, i) => items.push({
  id: `estate_house_${i + 1}`, newId: true, currentName: `Compound house at s ${h.s}`, source: 'world/streetlife/StreetContent.tsx (houses)', kind: `procedural, ${h.floors} floors, ${h.roof} roof, ${h.wall}`, use: 'home', category: h.floors === 3 ? 'middle-class' : 'self-contained-apartments',
  current: { s: h.s, u: r1(h.frontU - h.depth / 2), side: 'left' }, front: h.length, depth: h.depth, tall: null, flex: true, keep: { generator: h, seed: 100 + i, interactions: [] },
}));
blocks.forEach((b, i) => items.push({
  id: `estate_block_${i + 1}`, newId: true, currentName: `Shop block at s ${b.s}`, source: 'world/streetlife/StreetContent.tsx (blocks)', kind: `procedural, style ${b.style}`, use: 'commercial', category: null,
  current: { s: b.s, u: null, side: 'right' }, front: b.length, depth: 14, tall: null, flex: true, keep: { generator: b, seed: 600 + i, interactions: [] },
}));

const options = (it) => {
  const homes = it.use === 'home', out = [];
  for (const p of plots) {
    if (!p.clear || p.outline < 0.8 || p.roadGap < 5) continue;
    if (homes ? p.archetype !== 'H' : it.tall > 15 ? !['P', 'O'].includes(p.archetype) : !['P', 'C', 'H'].includes(p.archetype)) continue;
    for (const turn of [0, 1]) {
      const along = turn ? p.W : p.L, deep = turn ? p.L : p.W, k = Math.min(along / it.front, deep / it.depth) * 0.97;
      if (k < 0.8 || k > 1.25) continue;
      const fill = it.front * it.depth * k * k / p.area, hErr = it.tall && p.height ? Math.abs(it.tall * k - p.height) / p.height : 0;
      if (fill < 0.55 || (it.tall && it.tall <= 15 && hErr > 0.35)) continue;
      out.push({ p, turn, k, fill, hErr, cost: Math.abs(Math.log(k)) * 2 + (1 - Math.min(fill, 1)) + hErr + (homes || it.tall > 15 ? 0 : p.archetype === 'H' ? 0.4 : 0) });
    }
  }
  return out.sort((a, b) => a.cost - b.cost);
};
const used = new Set();
const todo = items.filter((it) => !copies.has(it.id)).map((it) => ({ it, opts: options(it) })).sort((a, b) => a.opts.length - b.opts.length);
for (const { it, opts } of todo) {
  it.optionCount = opts.length;
  const o = opts.find((q) => !used.has(q.p.osmId)); if (!o) { it.proposed = null; continue; }
  used.add(o.p.osmId);
  const f = o.turn ? o.p.u : o.p.v, half = (o.turn ? o.p.L : o.p.W) / 2, side = (sg) => [o.p.centre[0] + f[0] * sg * half, o.p.centre[1] + f[1] * sg * half];
  const sg = nearestRoad(side(1)).d <= nearestRoad(side(-1)).d ? 1 : -1, g = gridToGeo(o.p.centre[0], -o.p.centre[1]), st = nearestRoad(side(sg), true);
  it.proposed = { basis: 'real OSM footprint', osmWay: o.p.osmId, section: o.p.section, centre: o.p.centre.map(r1), latLon: [+g.lat.toFixed(6), +g.lon.toFixed(6)], yaw: r2(Math.atan2(f[0] * sg, f[1] * sg)), scaleRatio: r2(o.k), fill: r2(o.fill), recordedHeightM: o.p.height, modelHeightM: it.tall ? r1(it.tall * o.k) : null, archetype: o.p.archetype, nearestNamedStreet: st.r?.name ?? null, streetM: r1(st.d) };
  if (it.tall > 15) it.proposed.needsDecision = 'taller than anything real on this street: the model stands well above the recorded building height';
}
for (const it of items) if (copies.has(it.id)) {
  const b = all.get(copies.get(it.id)), R = rect(b.footprint), g = gridToGeo(R.c[0], -R.c[1]), st = nearestRoad(R.c, true);
  it.proposed = { basis: 'takes over the plot of its existing Wuse II copy (wuse2CopyPlan.ts)', osmWay: b.osmId, section: b.section, centre: R.c.map(r1), latLon: [+g.lat.toFixed(6), +g.lon.toFixed(6)], recordedHeightM: b.height, nearestNamedStreet: st.r?.name ?? null, streetM: r1(st.d) };
}
for (const it of items) { it.sizeM = [r1(it.front), r1(it.depth), it.tall ? r1(it.tall) : null]; delete it.front; delete it.depth; delete it.tall; delete it.flex; }
// the three buildings the new-player journey uses: they go with the new player to the starter community
const community = (id, name, source, sizeM, keep, use) => items.push({ id, currentName: name, source, kind: 'enterable, procedural shell with furnished interior', use, category: id === 'starter_home' ? 'starter-rooms' : null, sizeM, keep, proposed: { basis: 'starter community street frontage (fictional; h01-site-plan)', osmWay: null } });
community('starter_home', 'Your starter home, No. 12 Estate Close', 'world/buildings/starterHome.ts', [8.8, 11, null], { buildingId: 'starter_home', mapPlaceId: 'estate-home', homeState: 'starter_home' }, 'home');
community('mama_chidi', "Mama Chidi's shop", 'world/buildings/mamaChidi.ts', [8.2, 6.5, null], { buildingId: 'mama_chidi', mapPlaceId: 'estate-mama-chidi' }, 'shopping');
community('iya_bisi_kitchen', "Iya Bisi's Kitchen (ground floor of block s 24)", 'world/buildings/restaurant.ts', [10, 9.4, null], { buildingId: 'iya_bisi_kitchen', mapPlaceId: 'estate-iya-bisi', model: 'restaurant-kitchen' }, 'food');

// ---- Wuse II homes that can be prepared for sale (not already taken above)
const sale = plots.filter((p) => p.archetype === 'H' && !used.has(p.osmId) && p.area >= 60).map((p) => ({ osmWay: p.osmId, section: p.section, centre: p.centre.map(r1), footprintM2: Math.round(p.area), heightM: p.height, proposedCategory: p.area >= 450 ? 'luxury' : p.area >= 180 ? 'middle-class' : 'self-contained-apartments' }));
const count = (l, k) => l.reduce((a, x) => ({ ...a, [x[k]]: (a[x[k]] ?? 0) + 1 }), {});
const out = { note: 'H01 proposal, nothing moved. Footprints © OpenStreetMap contributors, ODbL 1.0. Residential use and every category are game assignments, not facts about the real buildings.', footprintsDrawn: all.size, excluded, plotsConsidered: plots.length, items, forSale: { count: sale.length, byCategory: count(sale, 'proposedCategory'), bySection: count(sale, 'section'), plots: sale } };
fs.writeFileSync(path.join(ROOT, 'docs/abuja/h01/relocation-inventory.json'), JSON.stringify(out, null, 1));
console.log(all.size, 'footprints', excluded, plots.length, 'considered'); console.log('for sale', out.forSale.count, out.forSale.byCategory, out.forSale.bySection);
for (const i of items) console.log([i.id, i.sizeM.join('x'), i.category ?? i.use, i.optionCount ?? '-', i.proposed ? `${i.proposed.osmWay ?? 'COMMUNITY'} ${i.proposed.section ?? ''} k${i.proposed.scaleRatio ?? '-'} fill${i.proposed.fill ?? '-'} h${i.proposed.recordedHeightM ?? '-'}/${i.proposed.modelHeightM ?? '-'} ${i.proposed.nearestNamedStreet ?? ''} ${i.proposed.streetM ?? ''}` : 'NONE'].join(' | '));
