/**
 * Wuse II Stage C.2: finds the OpenStreetMap ways a connector square must keep so that a separate piece of the road
 * network joins the main network the way it does in OSM. For each piece other than the main network, a shortest path
 * (by length, both directions, as a connectivity check) over the raw drivable OSM ways inside the built sections and
 * connector squares, from any point of the piece to any point of the main network. The ways on that path that the
 * network does not hold yet are written to data/geo/connector-ways.json with the reason; build-benchmark.mjs keeps
 * them in a connector square. Nothing is invented: only OSM ways, with their OSM geometry.
 * Stage C.3: also the one-way gaps inside the built area. A group of main-network nodes a car cannot reach from the
 * window's centre (or cannot leave back to it), obeying one-way rules, and that reaches no outer edge of the built area,
 * gets the OSM ways of its shortest legal entry (or exit), one-way tags obeyed (an undirected connection alone can give
 * a piece an exit and no entry).
 *
 * Usage: node tools/geo/connector-ways.ts            (prints the proposal)
 *        node tools/geo/connector-ways.ts --write    (merges it into data/geo/connector-ways.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { analyse, DRIVE, key, ROOT } from './wuse2-connectivity.ts';

type XZ = [number, number];
const A = analyse();
const { g, comps, main, rawWays, sectionOf, built, fromHub, toHub } = A;
const netIds = new Set(g.edges.map((e) => e.osmId));
const inBuilt = (p: XZ) => !!sectionOf(p[0], p[1]);
const connectorOf = (p: XZ) => sectionOf(p[0], p[1])?.connector ? sectionOf(p[0], p[1])!.id : null;

// raw graph over drivable ways, inside the built area
const adj = new Map<string, { to: string; w: number; way: number }[]>();
const pos = new Map<string, XZ>();
const add = (a: string, b: string, w: number, way: number) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, w, way }); };
const fwd = new Map<string, { to: string; w: number; way: number }[]>(), rev = new Map<string, { to: string; w: number; way: number }[]>();
const addD = (m: typeof fwd, a: string, b: string, w: number, way: number) => { (m.get(a) ?? m.set(a, []).get(a)!).push({ to: b, w, way }); };
const wayInfo = new Map<number, { highway: string; name: string | null; oneway: boolean; connectors: Set<string> }>();
for (const w of rawWays) {
  if (!DRIVE.test(w.tags.highway)) continue;
  wayInfo.set(w.id, { highway: w.tags.highway, name: w.tags.name ?? null, oneway: w.tags.oneway === 'yes', connectors: new Set(w.pts.map(connectorOf).filter(Boolean) as string[]) });
  for (let i = 1; i < w.pts.length; i++) {
    const p = w.pts[i - 1], q = w.pts[i];
    if (!inBuilt(p) && !inBuilt(q)) continue;
    const a = key(p), b = key(q), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    pos.set(a, p); pos.set(b, q);
    add(a, b, d, w.id); add(b, a, d, w.id);
    // the directed graph (one-way rules obeyed; oneway=-1 runs against the way's direction), forwards and reversed
    const ow = w.tags.oneway === 'yes' || w.tags.oneway === '1' ? 1 : w.tags.oneway === '-1' ? -1 : 0;
    if (ow >= 0) { addD(fwd, a, b, d, w.id); addD(rev, b, a, d, w.id); }
    if (ow <= 0) { addD(fwd, b, a, d, w.id); addD(rev, a, b, d, w.id); }
  }
}
const mainKeys = new Set(main.edges.flatMap((e) => g.edges[e].points.map((p) => key(p))));

/** Dijkstra from the source keys over `graph` to the first key in `goal` (at a distance > 0): the ways on the path. */
function shortest(graph: Map<string, { to: string; w: number; way: number }[]>, src: string[], goal: (k: string) => boolean) {
  const dist = new Map<string, number>(), prev = new Map<string, { from: string; way: number }>();
  const heap: [number, string][] = [];
  const push = (d: number, k: string) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const k of src) { dist.set(k, 0); push(0, k); }
  while (heap.length) {
    const [d, k] = pop();
    if (d > (dist.get(k) ?? Infinity)) continue;
    if (goal(k) && d > 0) { const ways = new Set<number>(); for (let q = k; prev.has(q); q = prev.get(q)!.from) ways.add(prev.get(q)!.way); return { ways, lengthM: Math.round(d) }; }
    for (const e of graph.get(k) ?? []) { const nd = d + e.w; if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: k, way: e.way }); push(nd, e.to); } }
  }
  return null;
}

const proposal: { component: number; lengthM: number; roads: string[]; sections: string[]; viaWays: { osmId: number; name: string | null; highway: string; oneway: boolean; connectors: string[] }[]; pathM: number | null; note?: string; pathWays?: number[] }[] = [];
for (const c of comps) {
  if (c === main) continue;
  const src = [...new Set(c.edges.flatMap((e) => g.edges[e].points.map((p) => key(p))))].filter((k) => adj.has(k));
  // Dijkstra (simple binary heap)
  const dist = new Map<string, number>(), prev = new Map<string, { from: string; way: number }>();
  const heap: [number, string][] = [];
  const push = (d: number, k: string) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  for (const k of src) { dist.set(k, 0); push(0, k); }
  let hit: string | null = null;
  while (heap.length) {
    const [d, k] = pop();
    if (d > (dist.get(k) ?? Infinity)) continue;
    if (mainKeys.has(k) && d > 0) { hit = k; break; }
    for (const e of adj.get(k) ?? []) { const nd = d + e.w; if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: k, way: e.way }); push(nd, e.to); } }
  }
  const base = { component: c.id, lengthM: Math.round(c.length), roads: [...new Set(c.edges.map((e) => g.edges[e].name).filter(Boolean))] as string[], sections: [...new Set(c.nodes.map((v) => sectionOf(g.nodes[v].x, g.nodes[v].z)?.id ?? 'outside'))] };
  if (!hit) { proposal.push({ ...base, viaWays: [], pathM: null, note: 'no OSM connection inside the built sections and connector squares' }); continue; }
  const ways = new Set<number>();
  for (let k = hit; prev.has(k); k = prev.get(k)!.from) ways.add(prev.get(k)!.way);
  const via = [...ways].filter((id) => !netIds.has(id)).map((id) => { const w = wayInfo.get(id)!; return { osmId: id, name: w.name, highway: w.highway, oneway: w.oneway, connectors: [...w.connectors] }; });
  proposal.push({ ...base, viaWays: via, pathM: Math.round(dist.get(hit)!) , ...(via.length && via.every((v) => v.connectors.length) ? {} : via.length ? { note: 'part of the path lies outside every connector square' } : { note: 'joins through ways already in the network (a clip, not a missing way)' }) });
}
// Stage C.3: one-way gaps inside the built area
const builtAt = (x: number, z: number) => built.some((s) => x >= s.box.min[0] && x <= s.box.max[0] && z >= s.box.min[1] && z <= s.box.max[1]);
const atOuterEdge = (v: number) => { const n = g.nodes[v]; return [[12, 0], [-12, 0], [0, 12], [0, -12]].some(([dx, dz]) => !builtAt(n.x + dx, n.z + dz)); };
const goodKeys = (ok: (v: number) => boolean) => new Set(main.nodes.filter(ok).map((v) => key([g.nodes[v].x, g.nodes[v].z])));
for (const [kind, bad, graph, goalOk] of [['entry', (v: number) => !fromHub.has(v), rev, (v: number) => fromHub.has(v)], ['exit', (v: number) => !toHub.has(v), fwd, (v: number) => toHub.has(v)]] as const) {
  const badSet = new Set(main.nodes.filter(bad)), seen = new Set<number>(), goal = goodKeys(goalOk);
  for (const s0 of badSet) {
    if (seen.has(s0)) continue;
    const grp = [s0]; seen.add(s0);
    for (let i = 0; i < grp.length; i++) for (const eid of g.nodes[grp[i]].edges) { const e = g.edges[eid], u = e.from === grp[i] ? e.to : e.from; if (badSet.has(u) && !seen.has(u)) { seen.add(u); grp.push(u); } }
    if (grp.some(atOuterEdge)) continue; // a carriageway cut by the edge of the built area: its other way runs outside
    const es = new Set(grp.flatMap((v) => g.nodes[v].edges));
    // from the group itself: its nodes and the edges between two of them (not the far ends of the edges that leave it)
    const inner = [...es].filter((e) => badSet.has(g.edges[e].from) && badSet.has(g.edges[e].to));
    const src = [...new Set([...grp.map((v) => key([g.nodes[v].x, g.nodes[v].z])), ...inner.flatMap((e) => g.edges[e].points.map((p) => key(p)))])].filter((k) => (graph as Map<string, unknown>).has(k) && !goal.has(k));
    const hit = shortest(graph, src, (k) => goal.has(k));
    const base = { component: -1, lengthM: Math.round([...es].reduce((a, e) => a + g.edges[e].length, 0)), roads: [...new Set([...es].map((e) => g.edges[e].name).filter(Boolean))] as string[], sections: [...new Set(grp.map((v) => sectionOf(g.nodes[v].x, g.nodes[v].z)?.id ?? 'outside'))] };
    if (!hit) { proposal.push({ ...base, viaWays: [], pathM: null, note: `no legal OSM ${kind} inside the built sections and connector squares` }); continue; }
    const via = [...hit.ways].filter((id) => !netIds.has(id)).map((id) => { const w = wayInfo.get(id)!; return { osmId: id, name: w.name, highway: w.highway, oneway: w.oneway, connectors: [...w.connectors] }; });
    proposal.push({ ...base, viaWays: via, pathM: hit.lengthM, note: `one-way gap: its legal ${kind}`, pathWays: [...hit.ways] });
  }
}

for (const p of proposal) console.log(`${p.component < 0 ? 'one-way gap' : 'piece ' + p.component} (${p.lengthM} m, ${p.sections.join('/')}, ${p.roads.join('; ') || 'unnamed'}): ${p.pathM == null ? p.note : `path ${p.pathM} m via ${p.viaWays.map((v) => `${v.osmId} ${v.name ?? ''} ${v.highway}${v.oneway ? ' oneway' : ''} [${v.connectors.join(',')}]`).join('; ') || `(none${p.pathWays ? ': on ' + p.pathWays.join(', ') : ''})`}${p.note ? ' — ' + p.note : ''}`}`);

if (process.argv.includes('--write')) {
  const file = path.join(ROOT, 'data/geo/connector-ways.json');
  const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { note: '', ways: [] };
  const have = new Set(cur.ways.map((w: { osmId: number }) => w.osmId));
  for (const p of proposal) for (const v of p.viaWays) if (v.connectors.length && !have.has(v.osmId)) {
    have.add(v.osmId);
    cur.ways.push({ osmId: v.osmId, name: v.name, highway: v.highway, connectors: v.connectors, reason: p.component < 0 ? `${p.note}: ${p.roads.join(', ') || 'unnamed roads'} (${p.sections.join(', ')}), legal OSM path ${p.pathM} m (one-way rules obeyed)` : `joins ${p.roads.join(', ') || 'an unnamed road'} (${p.sections.join(', ')}) to the main network (shortest OSM connection ${p.pathM} m)` });
  }
  cur.note = 'OSM ways (© OpenStreetMap contributors, ODbL) a Stage C.2 connector square keeps beyond the arterials and the Wuse II roads, because they are on the OSM connection of a separate piece of the network. Written by tools/geo/connector-ways.ts; built sections: ' + built.length + '.';
  fs.writeFileSync(file, JSON.stringify(cur, null, 2) + '\n');
  console.log(`→ data/geo/connector-ways.json (${cur.ways.length} ways)`);
}
