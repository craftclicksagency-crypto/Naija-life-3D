/**
 * H01 planning evidence: ranks every placement of the starter-community plot (site-search.json `fits`, a SITE_M
 * square clear of OSM and Microsoft buildings, roads, water and protected land) by its access to the game's own
 * road network: the roads the game already draws (the Wuse II base square and every loaded section tile).
 *
 * For each placement: the shortest straight access lane from the plot's edge to an in-game road that is not a
 * motorway or trunk (a new junction on those is not credible), every OSM motorway, trunk or waterway it crosses,
 * the 600 m section it sits in and whether that section is loaded. Planning evidence only; nothing in the game reads it.
 *
 * Usage: node tools/geo/h01-site-plan.mjs
 * Output: docs/abuja/h01/site-plan.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { loadH01Osm } from './h01-data.mjs';
import { geoToGrid, gridToGeo } from '../../packages/shared/src/geo.ts';

const xy = (lat, lon) => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const search = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/abuja/h01/site-search.json'), 'utf8'));
const HALF = search.siteM / 2;
const BASE = { x: -1948.9882374501651, z: -1605.1367577792844, size: 600 };
const sectionAt = (x, z) => [Math.floor((x - BASE.x) / BASE.size), Math.floor((z - BASE.z) / BASE.size)];
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public/geo/tiles/index.json'), 'utf8')).tiles;
const loaded = new Map([['0,0', 'wuse2 base square'], ...index.map((t) => [t.offset.join(','), t.id])]);

// in-game roads: world-frame centrelines from the base square and every section tile
const gameRoads = [];
const addRoads = (file, src) => { for (const r of JSON.parse(fs.readFileSync(file, 'utf8')).roads ?? []) if (r.points?.length > 1) gameRoads.push({ ...r, src }); };
addRoads(path.join(ROOT, 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json'), 'base');
for (const t of index) { const f = path.join(ROOT, 'apps/client/public', t.base, t.files.grey); if (fs.existsSync(f)) addRoads(f, t.id); }
const NO_JUNCTION = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link']);

// barriers the access lane must not cross (OSM, the merged H01 download)
const barriers = loadH01Osm().els.filter((e) => e.geometry && (NO_JUNCTION.has(e.tags?.highway) || e.tags?.waterway))
  .map((e) => ({ id: e.id, name: e.tags.name ?? '', kind: e.tags.highway ?? e.tags.waterway, pts: e.geometry.map((g) => xy(g.lat, g.lon)) }));
const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
const nearestOnSeg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)); return [a[0] + t * dx, a[1] + t * dz]; };
// distance from a point outside an axis-aligned square to the square, and the point on its edge
const toSquare = (p, c) => [Math.max(c[0] - HALF, Math.min(c[0] + HALF, p[0])), Math.max(c[1] - HALF, Math.min(c[1] + HALF, p[1]))];

const out = [];
search.candidates.forEach((cand, ci) => {
  for (const c of cand.fits ?? []) {
    let best = null;
    for (const r of gameRoads) {
      if (NO_JUNCTION.has(r.highway)) continue;
      for (let i = 1; i < r.points.length; i++) {
        // closest pair between segment and square: sample the segment finely enough (≤ 5 m)
        const a = r.points[i - 1], b = r.points[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
        for (let s = 0; s <= n; s++) {
          const p = [a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n], e = toSquare(p, c), d = Math.hypot(p[0] - e[0], p[1] - e[1]);
          if (!best || d < best.d) best = { d, road: r, at: p, edge: e };
        }
      }
    }
    if (!best) continue;
    const crossings = [...new Set(barriers.filter((br) => br.pts.some((q, i) => i && cross(best.edge, best.at, br.pts[i - 1], q))).map((br) => `${br.kind} ${br.name || br.id}`))];
    const sec = sectionAt(c[0], c[1]);
    const corners = [[c[0] - HALF, c[1] - HALF], [c[0] + HALF, c[1] + HALF]].map(([x, z]) => sectionAt(x, z).join(','));
    const g = gridToGeo(c[0], -c[1]);
    out.push({
      candidateRank: ci + 1, candidateHa: cand.areaHa, centre: c, centreLatLon: [+g.lat.toFixed(6), +g.lon.toFixed(6)],
      section: sec.join(','), sectionLoaded: loaded.get(sec.join(',')) ?? null, spansSections: [...new Set(corners)], allLoaded: corners.every((k) => loaded.has(k)),
      access: { lengthM: +best.d.toFixed(1), toOsmWay: best.road.osmId, toName: best.road.name ?? null, toClass: best.road.highway, fromTile: best.road.src, junction: best.at.map((v) => +v.toFixed(1)), plotEdge: best.edge.map((v) => +v.toFixed(1)), crossings },
    });
  }
});
out.sort((a, b) => (b.allLoaded - a.allLoaded) || (a.access.crossings.length - b.access.crossings.length) || a.access.lengthM - b.access.lengthM);
fs.writeFileSync(path.join(ROOT, 'docs/abuja/h01/site-plan.json'), JSON.stringify({
  note: 'H01 plot placements ranked by access to the in-game road network. OSM © OpenStreetMap contributors, ODbL 1.0. Planning evidence only.',
  siteM: search.siteM, frame: search.frame, placements: out,
}, null, 1));
for (const p of out.slice(0, 25)) console.log(`cand ${String(p.candidateRank).padStart(2)} (${p.candidateHa} ha) ${p.centreLatLon.join(',')}  sec ${p.section.padEnd(5)} ${p.allLoaded ? 'loaded ' : 'PARTLY UNLOADED'}  access ${String(p.access.lengthM).padStart(6)} m to ${p.access.toName ?? '(unnamed)'} [${p.access.toClass} ${p.access.toOsmWay}]  crosses: ${p.access.crossings.join(', ') || 'nothing'}`);

// ------------------------------------------------------------------ the drive to Wuse II, both directions
// node tools/geo/h01-site-plan.mjs <candidateRank>: route the best placement of that candidate along the game's own
// roads (one-way respected; points within 2 m merged as one junction) to the nearest road node inside Wuse II, and back.
const pick = Number(process.argv[2]);
if (pick) {
  const { wuse2Ring, inRing } = await import('./wuse2-boundary.mjs');
  const ring = wuse2Ring();
  const P = out.find((p) => p.candidateRank === pick);
  if (!P) throw new Error(`no placement for candidate ${pick}`);
  const nodes = [], cellMap = new Map(), adj = [];
  const key = (x, z) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  const nodeAt = (x, z) => {
    const kx = Math.floor(x / 2), kz = Math.floor(z / 2);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const n of cellMap.get(`${kx + dx},${kz + dz}`) ?? []) if (Math.hypot(nodes[n][0] - x, nodes[n][1] - z) <= 2) return n;
    const n = nodes.length; nodes.push([x, z]); adj.push([]); const k = key(x, z); cellMap.set(k, [...(cellMap.get(k) ?? []), n]); return n;
  };
  for (const r of gameRoads) {
    const ids = r.points.map(([x, z]) => nodeAt(x, z));
    for (let i = 1; i < ids.length; i++) {
      const a = ids[i - 1], b = ids[i]; if (a === b) continue;
      const d = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]);
      adj[a].push({ to: b, d, r }); if (!r.oneway) adj[b].push({ to: a, d, r });
    }
  }
  const nearestNode = (p) => nodes.reduce((best, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < best.d ? { i, d: Math.hypot(q[0] - p[0], q[1] - p[1]) } : best), { i: -1, d: Infinity });
  const inWuse = nodes.map(([x, z]) => inRing(x, z, ring));
  const dijkstra = (src, goal, rev) => {
    const radj = rev ? nodes.map(() => []) : adj; if (rev) adj.forEach((es, a) => es.forEach((e) => radj[e.to].push({ to: a, d: e.d, r: e.r })));
    const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Array(nodes.length); dist[src] = 0;
    const open = new Set([src]);
    while (open.size) {
      let u = -1, du = Infinity; for (const n of open) if (dist[n] < du) { du = dist[n]; u = n; }
      open.delete(u); if (goal(u)) { const path = []; for (let n = u; n !== undefined && n !== src; n = prev[n]?.from) path.unshift(prev[n]); return { m: du, path }; }
      for (const e of radj[u]) if (du + e.d < dist[e.to]) { dist[e.to] = du + e.d; prev[e.to] = { from: u, r: e.r }; open.add(e.to); }
    }
    return null;
  };
  const start = nearestNode(P.access.junction);
  const summarise = (res) => res && { lengthM: Math.round(res.m), roads: res.path.reduce((acc, s) => { const n = s.r.name ?? `(${s.r.highway} ${s.r.osmId})`; if (acc.at(-1) !== n) acc.push(n); return acc; }, []) };
  const outbound = summarise(dijkstra(start.i, (u) => inWuse[u], false));
  const inbound = summarise(dijkstra(start.i, (u) => inWuse[u], true));
  const route = { placement: P, junctionSnapM: +start.d.toFixed(1), toWuse2: outbound, fromWuse2: inbound, graph: { nodes: nodes.length, roads: gameRoads.length } };
  fs.writeFileSync(path.join(ROOT, `docs/abuja/h01/route-candidate-${pick}.json`), JSON.stringify(route, null, 1));
  console.log(`\ncandidate ${pick}: junction snapped ${route.junctionSnapM} m to a road node`);
  console.log('to Wuse II  :', outbound ? `${outbound.lengthM} m via ${outbound.roads.join(' → ')}` : 'NO ROUTE');
  console.log('from Wuse II:', inbound ? `${inbound.lengthM} m via ${[...inbound.roads].reverse().join(' → ')}` : 'NO ROUTE');
}
