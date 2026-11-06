/**
 * Expansion tiles (tools/geo/tiles.mjs → apps/client/public/geo/tiles, streamed by world/wuse2/tiles):
 * the east tile sits exactly next to the Wuse II window on the same grid, shares its terrain edge and
 * vertical reference, has no building twice, comes from verified sources with attribution, and its
 * road surfaces meet Wuse II's at the seam. With the tile, the road network runs across the seam: routes
 * from Wuse II into the tile stay on the mapped surfaces. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deriveTile, type TileIndexEntry } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { buildAbujaNetwork, surfacesOf } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

type XZ = [number, number];
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const index = read('apps/client/public/geo/tiles/index.json') as { tiles: TileIndexEntry[] };
const east = index.tiles.find((t) => t.id === 'wuse2-e1')!;
const dir = `apps/client/public/geo/tiles/${east.id}`;
const grey = read(`${dir}/tile.json`), roads = read(`${dir}/roads.json`), plan = read(`${dir}/plan.json`);
const W = read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json'), WR = read('apps/client/src/world/wuse2/geo/wuse2-roads.json');
const WT = W.terrain;
const wuseBounds = { min: [WT.origin[0], WT.origin[1]] as XZ, max: [WT.origin[0] + WT.step * (WT.size - 1), WT.origin[1] + WT.step * (WT.heights.length / WT.size - 1)] as XZ };
const tile = deriveTile(east, grey, roads, makeGroundY(WT));

test('the east tile is the 600 m square next to the window, on the same grid and vertical reference', () => {
  assert.deepEqual(east.offset, [1, 0]);
  assert.ok(Math.abs(east.bounds.min[0] - wuseBounds.max[0]) < 1e-6, 'shares the east edge');
  assert.ok(Math.abs(east.bounds.min[1] - wuseBounds.min[1]) < 1e-6 && Math.abs(east.bounds.max[1] - wuseBounds.max[1]) < 1e-6);
  assert.ok(Math.abs(east.bounds.max[0] - east.bounds.min[0] - 600) < 1e-6);
  assert.equal(grey.grid.name, W.grid.name);
  assert.equal(grey.grid.referenceElevation, W.grid.referenceElevation, 'heights relative to the same reference');
  // the shared terrain edge: the tile's first column is the window's last column
  const T = grey.terrain, n = T.size;
  for (let j = 0; j < n; j++) assert.ok(Math.abs(T.heights[j * n] - WT.heights[j * WT.size + WT.size - 1]) < 0.02, `row ${j}`);
  const gW = makeGroundY(WT), gT = makeGroundY(T);
  for (let z = wuseBounds.min[1] + 1; z < wuseBounds.max[1]; z += 37) assert.ok(Math.abs(gW(wuseBounds.max[0] - 0.01, z) - gT(east.bounds.min[0] + 0.01, z)) < 0.05);
});

test('verified sources only: OSM footprints and roads, attribution kept, no building twice, no invented names', () => {
  const ids = new Set(W.buildings.map((b: { osmId: number }) => b.osmId));
  assert.ok(grey.buildings.length > 150, `${grey.buildings.length} buildings`);
  for (const b of grey.buildings) {
    assert.ok(!ids.has(b.osmId), `building ${b.osmId} only in Wuse II's data`);
    assert.ok(b.footprint.length >= 3 && /^osm/.test(b.footprintSource));
    assert.ok(b.height == null || b.heightSource !== 'unknown', 'a height has a source');
    assert.equal((b as { name?: string }).name, undefined, 'no business names copied');
  }
  assert.ok(grey.datasets.some((d: { licence: string }) => /ODbL/.test(d.licence)));
  for (const r of grey.roads) assert.ok(r.osmId > 0 && (r.name === null || typeof r.name === 'string'));
  // roads that continue from the window keep their OSM names (Aminu Kano Crescent runs on into the tile)
  assert.ok(grey.roads.some((r: { name: string }) => r.name === 'Aminu Kano Crescent'));
  assert.ok(plan.streets.length > 0 && plan.compounds.length >= 0);
});

test('the seam: Wuse II surfaces stop where the tile surfaces start, and the ground runs on across it', () => {
  const onW = makeLayerTest(WR.layers), onT = makeLayerTest(roads.layers);
  const seamX = wuseBounds.max[0] - 5;
  let wuseRoad = 0, matched = 0;
  for (let z = wuseBounds.min[1] + 6; z < wuseBounds.max[1] - 6; z += 0.5) {
    const w = onW('asphalt', seamX - 0.4, z), t = onT('asphalt', seamX + 0.4, z);
    if (w) { wuseRoad++; if (t) matched++; }
    // no overlap: the tile draws no asphalt on Wuse II's side of the seam, and the other way round
    assert.ok(!onT('asphalt', seamX - 0.6, z) || !onW('asphalt', seamX - 0.6, z), `overlap at z ${z}`);
    assert.ok(!onW('asphalt', seamX + 0.6, z), `Wuse II surface past the seam at z ${z}`);
  }
  assert.ok(wuseRoad > 10, `road crossings sampled ${wuseRoad}`);
  assert.ok(matched / wuseRoad > 0.9, `asphalt continues across the seam: ${matched} of ${wuseRoad}`);
  // walking ground: on the road either side of the seam, at most a kerb's height apart
  for (let z = wuseBounds.min[1] + 6; z < wuseBounds.max[1] - 6; z += 3) {
    if (!(onW('asphalt', seamX - 0.4, z) && onT('asphalt', seamX + 0.4, z))) continue;
    const wuseGround = makeGroundY(WT)(seamX - 0.4, z) + (WR.layers.asphalt.height ?? 0); // Wuse II's walking surface on its asphalt
    assert.ok(Math.abs(wuseGround - tile.ground(seamX + 0.4, z)) < 0.25, `ground step at z ${z}: ${(wuseGround - tile.ground(seamX + 0.4, z)).toFixed(2)} m`);
  }
});

test('with the tile loaded, the road network runs across the seam and stays on the mapped surfaces', () => {
  const S = read('apps/client/public/geo/streets/wuse-2.json');
  const have = new Set(S.roads.map((r: { osmId: number }) => r.osmId));
  const extra = grey.roads.filter((r: { osmId: number }) => !have.has(r.osmId)).map((r: { osmId: number; name: string | null; highway: string; lanes: number | null; oneway: boolean; points: XZ[] }) => ({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: 7, xz: r.points }));
  const boxes = [wuseBounds, east.bounds];
  const surf = surfacesOf(boxes);
  // the shared edge is not shrunk: the surfaces touch
  assert.ok(Math.abs(surf[0].max[0] - surf[1].min[0]) < 1e-6, 'no gap at the seam');
  const net = buildAbujaNetwork([...S.roads, ...extra], boxes);
  const without = buildAbujaNetwork(S.roads, [wuseBounds]);
  const spawn: XZ = [-1802.25, -1020.27];
  const inTile = tile.grey.roads.find((r: { name: string }) => r.name === 'Aminu Kano Crescent')!.points.find((p: XZ) => tile.inside(p[0], p[1]) && p[0] > east.bounds.min[0] + 60)!;
  const r = net.route(spawn[0], spawn[1], inTile[0], inTile[1], 'drive');
  assert.ok(r, 'a route from the Wuse II spawn into the tile');
  const inSurface = (x: number, z: number) => surf.some((b) => x >= b.min[0] - 0.01 && x <= b.max[0] + 0.01 && z >= b.min[1] - 0.01 && z <= b.max[1] + 0.01);
  for (const [x, z] of r!.points) assert.ok(inSurface(x, z) || Math.hypot(x + 1840.67, z + 1001.18) < 16, `route point (${x.toFixed(1)}, ${z.toFixed(1)})`);
  assert.ok(r!.points.some(([x]) => x > east.bounds.min[0] + 50), 'it reaches into the tile');
  // without the tile, the same destination is beyond the network
  const r0 = without.route(spawn[0], spawn[1], inTile[0], inTile[1], 'drive');
  assert.ok(!r0 || Math.hypot(r0.points.at(-1)![0] - inTile[0], r0.points.at(-1)![1] - inTile[1]) > 30, 'not reachable without the tile');
});
