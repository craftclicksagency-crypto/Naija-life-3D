/**
 * Wuse II road connectivity analysis (Stage C.1), shared by tools/geo/road-connectivity.ts (report and aerial map) and
 * tests/geo/wuse2-network.test.ts. Builds the route network exactly as the game does (apps/client/src/world/link/
 * abujaNetwork.ts: the street-map roads, any tile roads missing from it, the Estate Link and Abuja Estate's own roads,
 * clipped to the built sections) and checks every dead end and every separate component against the raw OpenStreetMap
 * download of the whole district (data/geo/raw/osm-wuse2-full.json, Overpass, 2026-12-16; see its .meta.json).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoToGrid } from '../../packages/shared/src/geo.ts';
import { buildAbujaNetwork, LINK_ROAD_ID, ESTATE_STREET_ID, type NetworkRoad } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { G, T as GATE } from '../../apps/client/src/world/link/abujaLink.ts';
import { LANE_ID } from '../../apps/client/src/world/link/newDawnLane.ts';
import type { Box } from '../../apps/client/src/world/wuse2/geo/clipRoads.ts';

type XZ = [number, number];
const segD = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dz - p[1]); };
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const J = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
/** The 17 planned sections (Stage A §4): the window, the two first tiles and the 14 core squares. */
export const PLANNED: [number, number][] = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 2], [0, 2], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [2, 3], [3, 1], [3, 2], [3, 3], [4, 2], [4, 3]];
/** The connector squares (road corridors only, mostly outside Wuse II): five from Stage C.2, thirteen from Stage C.3, two from H02 (the New Dawn Community road). */
export const CONNECTORS: [number, number][] = [[1, 3], [-1, 0], [4, 1], [2, -1], [-1, 3], [5, 1], [3, 4], [4, 4], [5, 3], [5, 4], [1, -1], [0, -1], [3, 0], [4, 0], [0, 3], [5, 2], [3, -1], [2, 4], [2, 5], [3, 5]];
export const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|service)(_link)?$/;
export const W = (lat: number, lon: number): XZ => { const p = geoToGrid({ lat, lon }); return [Math.round(p.e * 100) / 100, Math.round(-p.n * 100) / 100]; };
export const key = (p: XZ) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;

/** Build the playable graph from shipped section files, independently of the raw OSM audit. */
export function builtNetwork() {
  // ------------------------------------------------------------------ the sections
  const D = J('apps/client/src/world/wuse2/geo/wuse2-benchmark.json');
  const TER = D.terrain;
  const WIN: Box = { min: [TER.origin[0], TER.origin[1]], max: [TER.origin[0] + TER.step * (TER.size - 1), TER.origin[1] + TER.step * (TER.heights.length / TER.size - 1)] };
  const SIZE = WIN.max[0] - WIN.min[0];
  const boxAt = (ox: number, oz: number): Box => ({ min: [WIN.min[0] + ox * SIZE, WIN.min[1] + oz * SIZE], max: [WIN.max[0] + ox * SIZE, WIN.max[1] + oz * SIZE] });
  /** The 17 planned sections (Stage A §4): the window, the two live tiles and the 14 core squares. */
  const index = J('apps/client/public/geo/tiles/index.json').tiles as { id: string; offset: [number, number]; bounds: Box; base: string; connector?: boolean }[];
  const built: { id: string; offset: [number, number]; box: Box; connector?: boolean }[] = [{ id: 'window', offset: [0, 0], box: WIN }, ...index.map((t) => ({ id: t.id, offset: t.offset, box: t.bounds, ...(t.connector ? { connector: true } : {}) }))];
  const sectionOf = (x: number, z: number) => built.find((s) => x >= s.box.min[0] && x <= s.box.max[0] && z >= s.box.min[1] && z <= s.box.max[1]);

  // ------------------------------------------------------------------ the network, as networkStore builds it
  const S = J('apps/client/public/geo/streets/wuse-2.json');
  const have = new Set<number>(S.roads.map((r: NetworkRoad) => r.osmId));
  const roads: NetworkRoad[] = [...S.roads];
  for (const t of index) {
    const grey = J(`apps/client/public/${t.base}tile.json`), rd = J(`apps/client/public/${t.base}roads.json`);
    for (const r of grey.roads) {
      if (have.has(r.osmId)) continue;
      have.add(r.osmId);
      roads.push({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: rd.roads.find((m: { osmId: number }) => m.osmId === r.osmId)?.widthM ?? 7, xz: r.points });
    }
  }
  const net = buildAbujaNetwork(roads, built.map((s) => s.box));
  const g = net.graph;
  return { WIN, SIZE, boxAt, index, built, sectionOf, net, g };
}

export function analyse() {
  const { WIN, SIZE, boxAt, index, built, sectionOf, net, g } = builtNetwork();

  // ------------------------------------------------------------------ the raw OSM network (whole district + 330 m)
  const RAW = J('data/geo/raw/osm-wuse2-full.json').elements as { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[];
  const rawWays = RAW.filter((e) => e.type === 'way' && e.tags?.highway && e.geometry?.length).map((e) => ({ id: e.id, tags: e.tags!, pts: e.geometry!.map((q) => W(q.lat, q.lon)) }));
  // plus the per-section API downloads (full ways), for the squares beyond the district download (Stage C.2 connectors)
  const rawIds = new Set(rawWays.map((w) => w.id));
  for (const t of index) {
    const f = `data/geo/tiles/${t.id}/raw/osm-benchmark.json`;
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    const els = J(f).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }[];
    const ll = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
    for (const w of els) {
      if (w.type !== 'way' || !w.tags?.highway || rawIds.has(w.id)) continue;
      const pts = (w.nodes ?? []).map((id) => ll.get(id)).filter((n) => n?.lat != null).map((n) => W(n!.lat!, n!.lon!));
      if (pts.length < 2) continue;
      rawIds.add(w.id);
      rawWays.push({ id: w.id, tags: w.tags, pts });
    }
  }
  /** coordinate → the raw ways through it (drivable or not), and whether each ends there */
  const rawAt = new Map<string, { id: number; drive: boolean; end: boolean; highway: string }[]>();
  for (const w of rawWays) w.pts.forEach((p, i) => { const k = key(p); const a = rawAt.get(k) ?? []; a.push({ id: w.id, drive: DRIVE.test(w.tags.highway), end: i === 0 || i === w.pts.length - 1, highway: w.tags.highway }); rawAt.set(k, a); });
  // raw drivable components (union-find over coordinates)
  const parent = new Map<string, string>();
  const find = (k: string): string => { let r = k; while (parent.get(r) !== r) r = parent.get(r)!; let c = k; while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; } return r; };
  const unite = (a: string, b: string) => { parent.has(a) || parent.set(a, a); parent.has(b) || parent.set(b, b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  for (const w of rawWays) if (DRIVE.test(w.tags.highway)) for (let i = 1; i < w.pts.length; i++) unite(key(w.pts[i - 1]), key(w.pts[i]));
  const rawComp = (p: XZ) => (parent.has(key(p)) ? find(key(p)) : null);

  // ------------------------------------------------------------------ components of the game's network
  const compOf = new Int32Array(g.nodes.length).fill(-1);
  const comps: { id: number; nodes: number[]; edges: number[]; length: number }[] = [];
  for (const n of g.nodes) {
    if (compOf[n.id] >= 0) continue;
    const c = { id: comps.length, nodes: [] as number[], edges: [] as number[], length: 0 };
    const stack = [n.id]; compOf[n.id] = c.id;
    while (stack.length) {
      const v = stack.pop()!; c.nodes.push(v);
      for (const eid of g.nodes[v].edges) {
        const e = g.edges[eid];
        if (!c.edges.includes(eid)) { c.edges.push(eid); c.length += e.length; }
        for (const u of [e.from, e.to]) if (compOf[u] < 0) { compOf[u] = c.id; stack.push(u); }
      }
    }
    comps.push(c);
  }
  comps.sort((a, b) => b.length - a.length);
  comps.forEach((c, i) => { c.id = i; for (const v of c.nodes) compOf[v] = i; });
  const main = comps[0];
  // a component's raw OSM components, from every vertex of its edges (its nodes may all be clip points)
  const rawOf = (c: { edges: number[] }) => new Set(c.edges.flatMap((e) => g.edges[e].points.map((p) => rawComp(p))).filter(Boolean));
  const mainRaw = rawOf(main);

  // ------------------------------------------------------------------ dead ends
  const outerEdge = (x: number, z: number) => {
    // within 8 m of the edge of the built area, on a side (or a corner) no other built section continues
    for (const [dx, dz] of [[9, 0], [-9, 0], [0, 9], [0, -9], [9, 9], [9, -9], [-9, 9], [-9, -9]] as XZ[]) if (sectionOf(x, z) && !sectionOf(x + dx, z + dz)) return true;
    return !sectionOf(x, z);
  };
  const fictionalIds = (id: number) => id === LINK_ROAD_ID || id === ESTATE_STREET_ID || id < 0 || id >= 9_000_000_000_000;
  type DeadEnd = { x: number; z: number; kind: string; osmId: number; name: string | null; highway: string; section: string | null; note?: string };
  const deadEnds: DeadEnd[] = [];
  for (const n of g.nodes) {
    if (n.edges.length !== 1) continue;
    const e = g.edges[n.edges[0]];
    if (e.from === e.to) continue;
    const at = rawAt.get(key([n.x, n.z])) ?? [];
    const base = { x: n.x, z: n.z, osmId: e.osmId, name: e.name, highway: e.highway, section: sectionOf(n.x, n.z)?.id ?? null };
    let kind: string, note: string | undefined;
    if (e.osmId === LANE_ID) kind = 'fictional-lane-end';
    else if (fictionalIds(e.osmId) || !Number.isFinite(e.osmId) || e.osmId < 1000) kind = 'fictional-estate';
    else if (outerEdge(n.x, n.z)) kind = 'section-edge';
    else if (at.length === 1 && at[0].end) kind = 'osm-dead-end';
    else if (at.length && at.every((w) => w.id === e.osmId || !w.drive)) { kind = 'osm-continues-non-drivable'; note = [...new Set(at.filter((w) => w.id !== e.osmId).map((w) => w.highway))].join(', '); }
    else if (!at.length) { kind = 'cut-mid-way'; note = 'the network cuts the OSM way here (clip at a wall or corridor)'; }
    else { kind = 'artificial'; note = `OSM continues on ${at.filter((w) => w.id !== e.osmId && w.drive).map((w) => `way ${w.id} (${w.highway})`).join(', ') || 'the same way'}`; }
    deadEnds.push({ ...base, kind, ...(note ? { note } : {}) });
  }
  // an end at or inside a connector square where OSM continues only on ways the connector leaves mapped-only (outside
  // Wuse II, not on a needed connection): deliberate, the neighbouring district is not developed yet
  const netIdSet = new Set(g.edges.map((e) => e.osmId));
  const nearConnector = (x: number, z: number) => [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].some(([dx, dz]) => sectionOf(x + dx, z + dz)?.connector);
  const rawNear = (x: number, z: number) => rawWays.filter((w) => DRIVE.test(w.tags.highway) && w.pts.some((p, i) => i > 0 && segD([x, z], w.pts[i - 1], p) < 1.5));
  for (const d of deadEnds) if ((d.kind === 'cut-mid-way' || d.kind === 'artificial') && nearConnector(d.x, d.z)) {
    const cont = rawNear(d.x, d.z).filter((w) => w.id !== d.osmId);
    const self = rawNear(d.x, d.z).some((w) => w.id === d.osmId);
    if ((cont.length || self) && cont.every((w) => !netIdSet.has(w.id))) { d.kind = 'mapped-only-continuation'; d.note = `OSM continues on mapped-only ${[...new Set([...(self ? [d.osmId] : []), ...cont.map((w) => w.id)])].map((id) => `way ${id}`).join(', ')}`; }
  }
  // a "cut-mid-way" end lies inside an OSM way: it is artificial unless it is the fictional corridor's wall
  for (const d of deadEnds) if (d.kind === 'cut-mid-way') {
    const nearLink = Math.hypot(d.x - GATE[0], d.z - GATE[1]) < 400 || Math.hypot(d.x - G[0], d.z - G[1]) < 400;
    d.kind = nearLink ? 'link-corridor-wall' : 'artificial';
  }

  // ------------------------------------------------------------------ junctions: every OSM junction of two network roads is a graph node
  const nodeKeys = new Set(g.nodes.map((n) => key([n.x, n.z])));
  const netIds = new Set(g.edges.map((e) => e.osmId));
  const onNet = new Set(g.edges.flatMap((e) => e.points.map((p) => key(p))));
  const missingJunctions: { x: number; z: number; ways: number[]; section: string | null }[] = [];
  let osmJunctions = 0;
  for (const [k, ws] of rawAt) {
    const ids = [...new Set(ws.filter((w) => w.drive && netIds.has(w.id)).map((w) => w.id))];
    if (ids.length < 2) continue;
    const [x, z] = k.split(',').map(Number);
    if (!onNet.has(k)) continue; // not on the network's roads (clipped away, or a different download date)
    osmJunctions++;
    if (!nodeKeys.has(k)) missingJunctions.push({ x, z, ways: ids, section: sectionOf(x, z)?.id ?? null });
  }
  // and the reverse: a graph node joining two different OSM ways is an OSM node shared by them (no invented junction,
  // e.g. no direct expressway connection), apart from the fictional Estate Link's own junctions (Dokolo Close, Ahmadu Bello Way)
  const tileRawShared = new Set<string>(), rawMissing: string[] = [];
  for (const t of built) {
    const f = t.id === 'window' ? 'data/geo/raw/osm-benchmark.json' : `data/geo/tiles/${t.id}/raw/osm-benchmark.json`;
    if (!fs.existsSync(path.join(ROOT, f))) { rawMissing.push(f); continue; }
    const els = J(f).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }[];
    const nodeLL = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
    const uses = new Map<number, Set<number>>();
    for (const w of els) if (w.type === 'way' && DRIVE.test(w.tags?.highway ?? '')) for (const nid of w.nodes ?? []) (uses.get(nid) ?? uses.set(nid, new Set()).get(nid)!).add(w.id);
    for (const [nid, ws] of uses) if (ws.size >= 2) { const n = nodeLL.get(nid); if (n?.lat != null) tileRawShared.add(key(W(n.lat, n.lon!))); }
  }
  const inventedJunctions: { x: number; z: number; ways: number[] }[] = [];
  for (const n of g.nodes) {
    const ids = [...new Set(n.edges.map((e) => g.edges[e].osmId))];
    if (ids.length < 2 || ids.some((id) => fictionalIds(id) || id < 1000)) continue;
    const k = key([n.x, n.z]);
    if (!tileRawShared.has(k) && !(rawAt.get(k) ?? []).filter((w) => w.drive).length) inventedJunctions.push({ x: n.x, z: n.z, ways: ids });
  }
  // ------------------------------------------------------------------ one-way (directed) reachability in the main network
  // from and to a junction at the window's centre; the nodes that fail lie on one-way carriageways whose other direction
  // runs outside the built sections (listed by road)
  const nbr = (v: number, rev: boolean) => { const o: number[] = []; for (const eid of g.nodes[v].edges) { const e = g.edges[eid]; if (!rev) { if (e.from === v) o.push(e.to); if (e.to === v && !e.oneway) o.push(e.from); } else { if (e.to === v) o.push(e.from); if (e.from === v && !e.oneway) o.push(e.to); } } return o; };
  const cx = (WIN.min[0] + WIN.max[0]) / 2, cz = (WIN.min[1] + WIN.max[1]) / 2;
  const hub = main.nodes.filter((v) => g.nodes[v].edges.length >= 3).sort((a, b) => Math.hypot(g.nodes[a].x - cx, g.nodes[a].z - cz) - Math.hypot(g.nodes[b].x - cx, g.nodes[b].z - cz))[0];
  const reach = (rev: boolean) => { const s2 = new Set([hub]); const st = [hub]; while (st.length) { const v = st.pop()!; for (const u of nbr(v, rev)) if (!s2.has(u)) { s2.add(u); st.push(u); } } return s2; };
  const fromHub = reach(false), toHub = reach(true);
  const roadsAt = (vs: number[]) => [...new Set(vs.flatMap((v) => g.nodes[v].edges.map((e) => `${g.edges[e].name ?? 'unnamed ' + g.edges[e].highway} (${sectionOf(g.nodes[v].x, g.nodes[v].z)?.id})`)))];
  const directed = { hub: [g.nodes[hub].x, g.nodes[hub].z], bothWays: main.nodes.filter((v) => fromHub.has(v) && toHub.has(v)).length, notReachableFromHub: main.nodes.filter((v) => !fromHub.has(v)).length, cannotReachHub: main.nodes.filter((v) => !toHub.has(v)).length, roadsNotReachable: roadsAt(main.nodes.filter((v) => !fromHub.has(v))), roadsCannotReturn: roadsAt(main.nodes.filter((v) => !toHub.has(v))) };
  // ------------------------------------------------------------------ component reasons
  const named = (c: typeof main) => [...new Set(c.edges.map((e) => g.edges[e].name).filter(Boolean))] as string[];
  const compReport = comps.map((c) => {
    const secs = [...new Set(c.nodes.map((v) => sectionOf(g.nodes[v].x, g.nodes[v].z)?.id ?? 'outside'))];
    const ends = deadEnds.filter((d) => c.nodes.some((v) => g.nodes[v].x === d.x && g.nodes[v].z === d.z));
    const raws = rawOf(c);
    let reason: string;
    if (c === main) reason = 'main network';
    else if (c.edges.every((e) => fictionalIds(g.edges[e].osmId))) reason = 'fictional estate roads';
    else if ([...raws].some((r) => mainRaw.has(r)) && ends.some((d) => d.kind === 'mapped-only-continuation') && !ends.some((d) => d.kind === 'artificial')) reason = 'joins the main network in OSM only through mapped-only roads in a connector square (beyond the built sections)';
    else if ([...raws].some((r) => mainRaw.has(r))) reason = ends.some((d) => d.kind === 'section-edge') ? 'joins the main network in OSM only through roads outside the built sections' : ends.some((d) => d.kind === 'artificial' || d.kind === 'link-corridor-wall') ? 'ARTIFICIAL: OSM joins it to the main network inside the sections' : 'joins the main network in OSM only beyond the built sections';
    else reason = raws.size ? 'not connected to the main network in the OSM data itself (within the 4.4 × 3.7 km download)' : 'no OSM match';
    return { id: c.id, lengthM: Math.round(c.length), edges: c.edges.length, sections: secs, roads: named(c).slice(0, 12), osmIds: [...new Set(c.edges.map((e) => g.edges[e].osmId))].slice(0, 20), highways: [...new Set(c.edges.map((e) => g.edges[e].highway))], reason };
  });

  const total = g.edges.reduce((s, e) => s + e.length, 0);
  const byKind: Record<string, number> = {};
  for (const d of deadEnds) byKind[d.kind] = (byKind[d.kind] ?? 0) + 1;
  const byClass: Record<string, number> = {};
  for (const e of g.edges) byClass[e.highway] = Math.round((byClass[e.highway] ?? 0) + e.length);
  const namedAll = new Set(g.edges.map((e) => e.name).filter(Boolean));
  const namedMain = new Set(main.edges.map((e) => g.edges[e].name).filter(Boolean));
  const report = {
    generated: new Date().toISOString(),
    source: 'route network as built by abujaNetwork.ts; raw check against data/geo/raw/osm-wuse2-full.json (© OpenStreetMap contributors, ODbL)',
    sections: { built: built.map((s) => s.id), planned: PLANNED.length, connectors: built.filter((s) => s.connector).map((s) => s.id) },
    network: { nodes: g.nodes.length, edges: g.edges.length, lengthKm: Math.round(total / 10) / 100, lengthByClassM: byClass, namedRoads: namedAll.size },
    directed,
  components: { count: comps.length, mainLengthKm: Math.round(main.length / 10) / 100, mainShare: Math.round((main.length / total) * 1000) / 10, mainNamedRoads: namedMain.size, others: compReport.slice(1) },
    junctions: { osmJunctionsOnNetwork: osmJunctions, missing: missingJunctions, invented: inventedJunctions, rawFilesMissing: rawMissing },
  deadEnds: { count: deadEnds.length, byKind, list: deadEnds },
  };


  return { directed, fromHub, toHub, hub, missingJunctions, inventedJunctions, WIN, SIZE, boxAt, built, sectionOf, net, g, rawWays, rawAt, rawComp, comps, compOf, main, deadEnds, compReport, report, total, byKind };
}
export type Analysis = ReturnType<typeof analyse>;
