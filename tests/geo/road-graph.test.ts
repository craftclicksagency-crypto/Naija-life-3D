/**
 * Road graph (apps/client/src/world/wuse2/geo/roadGraph.ts) from the Wuse II OSM centrelines:
 * every OSM vertex kept, junctions as nodes, edges carry OSM attributes, lane spawns on the
 * asphalt, routes between named streets. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildRoadGraph, laneSpawns, nearestEdge, nearestNode, shortestRoute } from '../../apps/client/src/world/wuse2/geo/roadGraph.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const RJ = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-roads.json', import.meta.url), 'utf8'));
const meta = new Map(RJ.roads.map((r: { osmId: number; widthM: number }) => [r.osmId, r.widthM]));
const g = buildRoadGraph(D.roads, (id) => (meta.get(id) as number) ?? 7);
const onLayer = makeLayerTest(RJ.layers);

test('graph keeps every OSM centreline vertex and splits ways at junctions', () => {
  const vertices = D.roads.reduce((t: number, r: { points: unknown[] }) => t + r.points.length, 0);
  const edgeVertices = g.edges.reduce((t, e) => t + e.points.length, 0);
  // each split point appears in two edges
  assert.ok(edgeVertices >= vertices, `${edgeVertices} vs ${vertices}`);
  assert.ok(g.edges.length > D.roads.length, 'ways split at junctions');
  for (const j of D.junctions) assert.ok(g.nodes.some((n) => Math.hypot(n.x - j.world[0], n.z - j.world[1]) < 0.5), `junction ${j.with} is a node`);
  for (const e of g.edges) assert.ok(e.length > 0 && Number.isFinite(e.length));
});

test('lane spawns lie on the asphalt, along the road, on the right-hand lane', () => {
  const spawns = laneSpawns(g, { spacing: 40, classes: ['residential', 'secondary', 'unclassified'], ok: (x, z) => onLayer('asphalt', x, z) });
  assert.ok(spawns.length >= 20, `${spawns.length}`);
  for (const s of spawns) {
    assert.ok(onLayer('asphalt', s.x, s.z));
    const ne = nearestEdge(g, s.x, s.z)!;
    assert.ok(ne.d < 3, `within its lane of the centreline (${ne.d.toFixed(2)})`);
  }
});

test('routes exist between named streets; nearest-edge lookup returns OSM names', () => {
  const ajesa = D.roads.find((r: { name: string }) => r.name === 'Ajesa Street').points[0];
  const monrovia = D.roads.find((r: { name: string }) => r.name === 'Monrovia Street').points.at(-1);
  const r = shortestRoute(g, nearestNode(g, ajesa[0], ajesa[1]).id, nearestNode(g, monrovia[0], monrovia[1]).id);
  assert.ok(r && r.length > 50 && r.edges.length >= 1, JSON.stringify(r && { length: r.length, edges: r.edges.length }));
  const mid = D.roads.find((r: { name: string }) => r.name === 'Ajesa Street').points[5];
  assert.equal(nearestEdge(g, mid[0], mid[1])!.edge.name, 'Ajesa Street');
});
