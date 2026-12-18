/**
 * Wuse II Stage C.4-A.2: the roads of the game's route network that OpenStreetMap marks as closed (access=no), and what
 * leaving each out of driving routes would change. Analysis only: the game's network is not touched. The exclusion itself
 * is Crusher's to make (docs/CRUSHER_HANDOFF_3768a7c.md §12).
 * Run: node tools/geo/closed-roads.ts  (writes data/geo/closed-roads.json)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse, DRIVE, ROOT, type Analysis } from './wuse2-connectivity.ts';
import { routeBetween } from '../../apps/client/src/world/wuse2/geo/routing.ts';
import type { RoadGraph } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';

/** ids of the network's drivable ways that OSM tags access=no */
export function closedWays(a: Analysis): number[] {
  const tags = new Map(a.rawWays.map((w) => [w.id, w.tags])), ids = [...new Set(a.g.edges.map((e) => e.osmId))];
  return ids.filter((id) => tags.get(id)?.access === 'no' && DRIVE.test(tags.get(id)!.highway)).sort((x, y) => x - y);
}

/** The graph as it would be with some ways closed to driving: same nodes and edge ids, the closed edges joined to nothing. */
export function without(g: RoadGraph, closed: Set<number>): RoadGraph {
  return { nodes: g.nodes.map((n) => ({ ...n, edges: n.edges.filter((e) => !closed.has(g.edges[e].osmId)) })), edges: g.edges };
}

/** nodes reachable along one-way rules from a node, forwards or backwards */
function reach(g: RoadGraph, from: number, back: boolean) {
  const seen = new Set([from]), todo = [from];
  while (todo.length) {
    const v = todo.pop()!;
    for (const id of g.nodes[v].edges) { const e = g.edges[id], next = (back ? e.to : e.from) === v ? (back ? e.from : e.to) : e.oneway ? null : v === e.from ? e.to : e.from; if (next != null && !seen.has(next)) { seen.add(next); todo.push(next); } }
  }
  return seen;
}

export function effectOfClosing(a: Analysis, id: number) {
  const g = a.g, closed = without(g, new Set([id])), edges = g.edges.filter((e) => e.osmId === id);
  // each direction on its own: near the edge of the built area many one-way roads can be reached but do not lead back
  const lost = (back: boolean) => { const now = reach(closed, a.hub, back); return [...reach(g, a.hub, back)].filter((v) => !now.has(v)).map((v) => [g.nodes[v].x, g.nodes[v].z]); };
  // the way round, for someone who would have driven this road from end to end
  const first = edges[0], last = edges.at(-1)!, A = g.nodes[first.from], B = g.nodes[last.to];
  const open = new Set(edges.map((e) => e.id)), filter = { a: (e: { id: number }) => !open.has(e.id), b: (e: { id: number }) => !open.has(e.id) };
  const round = routeBetween({ nodes: closed.nodes, edges: closed.edges }, A.x, A.z, B.x, B.z, 'drive', 5, undefined, filter);
  return {
    lengthM: Math.round(edges.reduce((n, e) => n + e.length, 0)), from: [A.x, A.z], to: [B.x, B.z],
    junctionsNoLongerReachable: lost(false), junctionsWithNoWayBack: lost(true),
    /** null: no other way from its start to its end inside the built area */ wayRoundM: round ? Math.round(round.length) : null,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = analyse(), tags = new Map(a.rawWays.map((w) => [w.id, w.tags]));
  const ways = closedWays(a).map((id) => ({ osmId: id, tags: tags.get(id), ...effectOfClosing(a, id) }));
  const out = {
    note: 'Ways of the route network that OpenStreetMap tags access=no, and what closing each to driving would change. Analysis only. © OpenStreetMap contributors, ODbL',
    source: 'data/geo/raw/osm-wuse2-full.json (2026-12-16)',
    checkedLive: { date: '2026-12-18', way: 169622029, version: 6, since: '2025-08-26', result: 'access=no still set; versions 1 to 5 (2012 to 2023) had no access tag' },
    ways,
  };
  fs.writeFileSync(path.join(ROOT, 'data/geo/closed-roads.json'), JSON.stringify(out, null, 1) + '\n');
  for (const w of ways) console.log(w.osmId, JSON.stringify(w));
}
