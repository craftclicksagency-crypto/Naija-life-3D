/**
 * WLD-24: walking routes along the OpenStreetMap footpaths of the built sections (tools/geo/build-street-map.ts writes
 * them to streets/wuse-2.json as `footpaths`; world/link/abujaNetwork.ts walks on them).
 *  - every footpath is a real OSM way of a built section (footway, path, steps or pedestrian), at its own nodes;
 *  - the drivable network (driving, taxis, Auto Drive, traffic) is the same with or without them, and no drive route uses one;
 *  - walking reaches places along the footpaths where that is shorter, and is never worse than the streets alone (a footpath
 *    joined to the streets only far round is not taken: the walk crosses the ground from the nearest street, as before).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { geoToGrid } from '../../packages/shared/src/geo.ts';
import { FOOT_HIGHWAY, buildAbujaNetwork } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { OFF, stationOf } from '../../apps/client/src/world/wuse2/geo/routing.ts';

type XZ = [number, number];
const ROOT = new URL('../../', import.meta.url);
const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const streets = read('apps/client/public/geo/streets/wuse-2.json');
const tiles = read('apps/client/public/geo/tiles/index.json').tiles as { id: string; bounds: { min: XZ; max: XZ } }[];
const boxes = tiles.map((t) => t.bounds);
const footpaths = (streets.footpaths ?? []) as { osmId: number; name: string | null; highway: string; width: number; joined: boolean; xz: XZ[] }[];
const joined = footpaths.filter((f) => f.joined);

test('every footpath is a real OpenStreetMap way of a built section, at its own nodes', () => {
  assert.ok(footpaths.length >= 40, `${footpaths.length} footpaths`);
  assert.ok(joined.length >= 15, `${joined.length} joined to the streets`);
  const ways = new Map<number, { tags: Record<string, string>; pts: XZ[] }>();
  for (const t of tiles) {
    const f = new URL(`data/geo/tiles/${t.id}/raw/osm-benchmark.json`, ROOT);
    if (!fs.existsSync(f)) continue;
    const els = JSON.parse(fs.readFileSync(f, 'utf8')).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Record<string, string> }[];
    const nl = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
    for (const e of els) if (e.type === 'way' && e.tags && !ways.has(e.id)) ways.set(e.id, { tags: e.tags, pts: (e.nodes ?? []).map((id) => nl.get(id)).filter((n) => n?.lat != null).map((n) => { const g = geoToGrid({ lat: n!.lat!, lon: n!.lon! }); return [Math.round(g.e * 100) / 100, Math.round(-g.n * 100) / 100] as XZ; }) });
  }
  for (const f of footpaths) {
    const w = ways.get(f.osmId);
    assert.ok(w, `way ${f.osmId} is in a built section's OSM download`);
    assert.equal(f.highway, w!.tags.highway);
    assert.match(f.highway, FOOT_HIGHWAY);
    assert.equal(f.name, w!.tags.name ?? null);
    assert.deepEqual(f.xz, w!.pts, `way ${f.osmId} at its OSM nodes`);
  }
  assert.match(streets.attribution, /OpenStreetMap/);
  // the drawn roads list stays roads only
  assert.ok(streets.roads.every((r: { highway: string }) => !FOOT_HIGHWAY.test(r.highway)));
});

const plain = buildAbujaNetwork(streets.roads, boxes);
const net = buildAbujaNetwork([...streets.roads, ...joined], boxes);

test('the drivable network is the same with the footpaths, and has none of them', () => {
  assert.deepEqual(net.graph, plain.graph);
  assert.ok(net.graph.edges.every((e) => !FOOT_HIGHWAY.test(e.highway)));
  const walk = net.walkGraph();
  const footEdges = walk.edges.filter((e) => FOOT_HIGHWAY.test(e.highway));
  assert.ok(footEdges.length > 0, 'the walking graph has the footpaths');
  assert.ok(walk.edges.length > net.graph.edges.length);
});

/** Points on the joined footpaths (segment middles) inside a built section and at least 15 m from every drivable road. */
function footPlaces(): { p: XZ; road: number }[] {
  const out: { p: XZ; road: number }[] = [];
  for (const f of joined) for (let i = 1; i < f.xz.length; i++) {
    const p: XZ = [(f.xz[i - 1][0] + f.xz[i][0]) / 2, (f.xz[i - 1][1] + f.xz[i][1]) / 2];
    if (!boxes.some((b) => p[0] > b.min[0] + 10 && p[0] < b.max[0] - 10 && p[1] > b.min[1] + 10 && p[1] < b.max[1] - 10)) continue;
    const road = Math.min(...net.graph.edges.map((e) => stationOf(e.points, p[0], p[1]).d));
    if (road >= 15) out.push({ p, road });
  }
  return out;
}
const cost = (r: { length: number; startOffset: number; endOffset: number }) => r.length + OFF * (r.startOffset + r.endOffset);

test('walking uses the footpaths where they lead to a place, and is never worse than the streets alone; driving never uses one', () => {
  const places = footPlaces();
  assert.ok(places.length >= 10, `${places.length} footpath places`);
  const wg = net.walkGraph();
  let alongFoot = 0;
  for (const { p, road } of places) {
    // start on a street 150-400 m away
    const start = net.graph.edges.map((e) => e.points[Math.floor(e.points.length / 2)]).find((q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d > 150 && d < 400; });
    if (!start) continue;
    const ends = { a: 'wuse-2' as const, b: 'wuse-2' as const };
    const walk = net.route(start[0], start[1], p[0], p[1], 'walk', undefined, ends);
    const old = plain.route(start[0], start[1], p[0], p[1], 'walk', undefined, ends);
    assert.ok(walk, `a walking route to ${p}`);
    if (old) assert.ok(cost(walk!) <= cost(old) + 1, `to ${p} (${road.toFixed(0)} m off the roads): ${cost(walk!).toFixed(0)} with footpaths, ${cost(old).toFixed(0)} without`);
    if (walk!.endOffset < 2 && walk!.edgeAt.some((i) => FOOT_HIGHWAY.test(wg.edges[i].highway))) alongFoot++;
    // a drive there stays on the drivable roads, as before
    const drive = net.route(start[0], start[1], p[0], p[1], 'drive', undefined, ends);
    assert.ok(!drive || drive.edgeAt.every((i) => !FOOT_HIGHWAY.test(net.graph.edges[i].highway)));
    assert.deepEqual(drive, plain.route(start[0], start[1], p[0], p[1], 'drive', undefined, ends));
  }
  assert.ok(alongFoot >= 3, `${alongFoot} places reached along a footpath, to the path itself`);
});

test('drive routes are unchanged by the footpaths, across the built sections', () => {
  const pts: XZ[] = joined.flatMap((f) => [f.xz[0], f.xz[f.xz.length - 1]]).slice(0, 12);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    assert.deepEqual(net.route(a[0], a[1], b[0], b[1], 'drive'), plain.route(a[0], a[1], b[0], b[1], 'drive'), `drive ${i}`);
  }
});
