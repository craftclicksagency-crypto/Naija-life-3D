/**
 * Expansion tiles (tools/geo/tiles.mjs → apps/client/public/geo/tiles, streamed by world/wuse2/tiles):
 * the east tile (and the south tile, wuse2-s1, below) sits exactly next to the Wuse II window on the same grid, shares its terrain edge and
 * vertical reference, has no building twice, comes from verified sources with attribution, and its
 * road surfaces meet Wuse II's at the seam. With the tile, the road network runs across the seam: routes
 * from Wuse II into the tile stay on the mapped surfaces. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deriveTile, type TileIndexEntry } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { ESTATE_STREET_ID, LINK_ROAD_ID, buildAbujaNetwork, surfacesOf } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { HALF_WIDTH, LINK_CENTRELINE, LINK_Y, PROFILE, RETAINING_DEPTH, STUB, T, dE, onLink, onLinkRoad, onWuseLink, worldSegments } from '../../apps/client/src/world/link/abujaLink.ts';
import { createHash } from 'node:crypto';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { CROSSINGS, inJunction, linkLocal } from '../../apps/client/src/world/link/linkJunction.ts';
import { JUNCTION_NODES } from '../../apps/client/src/world/link/abujaNetwork.ts';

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

// ---------------------------------------------------------------------------------------------------------------
// The south tile (wuse2-s1, offset [0, 1]): real OpenStreetMap Wuse II south of the window, built by the same
// pipeline (2026-12-16). It replaced an invented "cbd" square (hand-drawn roads and buildings with made-up OSM ids).
// The fictional Estate Link runs through it on its own walled corridor: the tile leaves the corridor free.
// ---------------------------------------------------------------------------------------------------------------
const south = index.tiles.find((t) => t.id === 'wuse2-s1')!;
const sDir = 'apps/client/public/geo/tiles/wuse2-s1';
const sGrey = read(`${sDir}/tile.json`), sRoads = read(`${sDir}/roads.json`), sPlan = read(`${sDir}/plan.json`);
const sTile = deriveTile(south, sGrey, sRoads, makeGroundY(WT));
const sRawFile = 'data/geo/tiles/wuse2-s1/raw/osm-benchmark.json';

test('the south tile is the 600 m square below the window, on the same grid and vertical reference; no invented tile is left', () => {
  assert.ok(south, 'wuse2-s1 is in the tile index');
  assert.deepEqual(south.offset, [0, 1]);
  assert.equal(south.districtId, 'wuse-2');
  assert.equal(index.tiles.some((t) => t.id === 'cbd'), false, 'the invented cbd tile is not registered');
  assert.equal(fs.existsSync('apps/client/public/geo/tiles/cbd'), false, 'the invented cbd tile data is gone');
  assert.ok(Math.abs(south.bounds.min[1] - wuseBounds.max[1]) < 1e-6, 'shares the south edge');
  assert.ok(Math.abs(south.bounds.min[0] - wuseBounds.min[0]) < 1e-6 && Math.abs(south.bounds.max[0] - wuseBounds.max[0]) < 1e-6);
  assert.ok(Math.abs(south.bounds.max[1] - south.bounds.min[1] - 600) < 1e-6);
  assert.equal(sGrey.grid.name, W.grid.name);
  assert.equal(sGrey.grid.referenceElevation, W.grid.referenceElevation, 'heights relative to the same reference');
  // the shared terrain edge: the tile's first row is the window's last row
  const T = sGrey.terrain, n = T.size, last = (WT.heights.length / WT.size - 1) * WT.size;
  for (let i = 0; i < n; i++) assert.ok(Math.abs(T.heights[i] - WT.heights[last + i]) < 0.02, `column ${i}`);
  const gW = makeGroundY(WT), gT = makeGroundY(T);
  for (let x = wuseBounds.min[0] + 1; x < wuseBounds.max[0]; x += 37) assert.ok(Math.abs(gW(x, wuseBounds.max[1] - 0.01) - gT(x, south.bounds.min[1] + 0.01)) < 0.05);
});

test('the south tile is real OSM data: every road and building id is in the OSM download, attribution kept, nothing invented', (t) => {
  const ids = new Set(W.buildings.map((b: { osmId: number }) => b.osmId));
  assert.ok(sGrey.buildings.length >= 100, `${sGrey.buildings.length} buildings`);
  for (const b of sGrey.buildings) {
    assert.ok(!ids.has(b.osmId), `building ${b.osmId} only in Wuse II's data`);
    assert.ok(b.footprint.length >= 3 && /^osm/.test(b.footprintSource), `${b.osmId}: footprint from OSM (${b.footprintSource})`);
    assert.ok(b.height == null || b.heightSource !== 'unknown', 'a height has a source');
    assert.equal((b as { name?: string }).name, undefined, 'no business names copied');
  }
  assert.ok(sGrey.datasets.some((d: { licence: string; attribution: string }) => /ODbL/.test(d.licence) && /OpenStreetMap/.test(d.attribution)));
  for (const r of sGrey.roads) assert.ok(r.osmId > 0 && (r.name === null || typeof r.name === 'string'));
  // the roads that cross from the window keep their OSM names
  for (const name of ['Ahmadu Bello Way', 'Monrovia Street', 'Dokolo Close']) assert.ok(sGrey.roads.some((r: { name: string }) => r.name === name), name);
  assert.ok(sPlan.streets.length > 0);
  // provenance: the ids are the downloaded OSM ways (the raw download is git-ignored; checked where it exists)
  if (!fs.existsSync(sRawFile)) { t.diagnostic('raw OSM download not present: id provenance not checked here'); return; }
  const rawBuf = fs.readFileSync(sRawFile);
  const manifest = read('data/geo/tiles/wuse2-s1/manifest.json').datasets['osm-benchmark'];
  assert.equal(createHash('sha256').update(rawBuf).digest('hex'), manifest.sha256, 'raw download is the one in the manifest');
  const ways = new Map<number, { tags?: Record<string, string> }>(JSON.parse(rawBuf.toString()).elements.filter((e: { type: string }) => e.type === 'way').map((e: { id: number }) => [e.id, e]));
  for (const b of sGrey.buildings) assert.ok(ways.get(b.osmId)?.tags?.building, `building ${b.osmId} is an OSM building way`);
  for (const r of sGrey.roads) {
    const w = ways.get(r.osmId);
    assert.ok(w?.tags?.highway, `road ${r.osmId} is an OSM highway way`);
    assert.equal(r.name ?? null, w!.tags!.name ?? null, `road ${r.osmId}: name exactly as in OSM`);
  }
});

test('no invented geography anywhere in public/geo: no made-up OSM ids, no game-design footprints', () => {
  const hits: string[] = [];
  const scan = (o: unknown, where: string) => {
    if (Array.isArray(o)) { o.forEach((e, i) => scan(e, `${where}[${i}]`)); return; }
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      // the removed cbd tile used 9900001–9900005 (roads) and 9910001–9910007 (buildings)
      if ((k === 'osmId' || k === 'osmNode' || k === 'building') && typeof v === 'number' && v >= 9_900_000 && v < 9_920_000) hits.push(`${where}.${k}=${v}`);
      if (k === 'footprintSource' && v === 'game-design') hits.push(`${where}.${k}`);
      if (typeof v === 'object') scan(v, `${where}.${k}`);
    }
  };
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : e.name.endsWith('.json') ? [`${dir}/${e.name}`] : []));
  for (const f of [...files('apps/client/public/geo/tiles'), ...files('apps/client/public/geo/features')]) scan(read(f), f);
  assert.deepEqual(hits, []);
  assert.equal(fs.existsSync('tools/geo/build-cbd-tile.mjs'), false, 'the generator of the invented tile is gone');
});

test('south seam: Wuse II surfaces stop where the tile surfaces start, and the ground runs on across it', () => {
  const onW = makeLayerTest(WR.layers), onT = makeLayerTest(sRoads.layers);
  const seamZ = wuseBounds.max[1] - 5;
  let wuseRoad = 0, matched = 0;
  for (let x = wuseBounds.min[0] + 6; x < wuseBounds.max[0] - 6; x += 0.5) {
    if (onWuseLink(x, seamZ + 0.4)) continue; // Dokolo Close's end: the Estate Link paves the strip there (LinkRoad), not the tile
    const w = onW('asphalt', x, seamZ - 0.4), t = onT('asphalt', x, seamZ + 0.4);
    if (w) { wuseRoad++; if (t) matched++; }
    assert.ok(!onT('asphalt', x, seamZ - 0.6) || !onW('asphalt', x, seamZ - 0.6), `overlap at x ${x}`);
    assert.ok(!onW('asphalt', x, seamZ + 0.6), `Wuse II surface past the seam at x ${x}`);
  }
  assert.ok(wuseRoad > 10, `road crossings sampled ${wuseRoad}`);
  assert.ok(matched / wuseRoad > 0.9, `asphalt continues across the seam: ${matched} of ${wuseRoad}`);
  for (let x = wuseBounds.min[0] + 6; x < wuseBounds.max[0] - 6; x += 3) {
    if (!(onW('asphalt', x, seamZ - 0.4) && onT('asphalt', x, seamZ + 0.4))) continue;
    const wuseGround = makeGroundY(WT)(x, seamZ - 0.4) + (WR.layers.asphalt.height ?? 0);
    assert.ok(Math.abs(wuseGround - sTile.ground(x, seamZ + 0.4)) < 0.25, `ground step at x ${x}: ${(wuseGround - sTile.ground(x, seamZ + 0.4)).toFixed(2)} m`);
  }
});

test('the Estate Link corridor stays free: no tile building, road surface or street object inside it, except Ahmadu Bello Way where it crosses; the link walls reach the real ground', () => {
  const inLink = (x: number, z: number) => { const l = onWuseLink(x, z); return !!l && Math.abs(l.v) < HALF_WIDTH - 0.05; };
  for (const b of sGrey.buildings) assert.ok(!b.footprint.some(([x, z]: XZ) => inLink(x, z)), `building ${b.osmId} in the link corridor`);
  // Wuse II Stage B: the real road's surfaces run through the opening (linkJunction.ts), never onto the link's own
  // carriageway (LinkRoad's asphalt is the junction box) and nowhere else in the corridor
  let crossing = 0;
  for (const [name, L] of Object.entries(sRoads.layers) as [string, { pos: number[]; idx: number[] }][]) {
    for (let i = 0; i < L.idx.length; i += 3) {
      const [a, b, c] = [L.idx[i], L.idx[i + 1], L.idx[i + 2]];
      const x = (L.pos[2 * a] + L.pos[2 * b] + L.pos[2 * c]) / 3, z = (L.pos[2 * a + 1] + L.pos[2 * b + 1] + L.pos[2 * c + 1]) / 3;
      if (!inLink(x, z)) continue;
      assert.ok(inJunction(x, z, 0.1), `${name} triangle at (${x.toFixed(1)}, ${z.toFixed(1)}) in the link corridor, outside Ahmadu Bello Way's opening`);
      assert.ok(Math.abs(linkLocal(x, z).v) > PROFILE.road - 0.05, `${name} triangle at (${x.toFixed(1)}, ${z.toFixed(1)}) on the link's carriageway`);
      if (name === 'asphalt') crossing++;
    }
  }
  // and it does run through: asphalt of both carriageways on both sides of the link's carriageway
  for (const c of CROSSINGS) for (const sg of [-1, 1]) {
    const onAsphalt = makeLayerTest(sRoads.layers);
    const p: XZ = [c.point[0] + c.dir[0] * sg * 6, c.point[1] + c.dir[1] * sg * 6];
    assert.ok(onAsphalt('asphalt', p[0], p[1]) || onAsphalt('markings', p[0], p[1]), `${c.osmId}: road surface ${sg * 6} m along it from the link's centreline`);
  }
  assert.ok(crossing > 0);
  const items: string[] = [];
  const scan = (o: unknown, where: string) => {
    if (Array.isArray(o)) { o.forEach((e, i) => scan(e, `${where}[${i}]`)); return; }
    if (!o || typeof o !== 'object') return;
    const p = o as { x?: unknown; z?: unknown };
    if (typeof p.x === 'number' && typeof p.z === 'number' && inLink(p.x, p.z)) items.push(where);
    for (const [k, v] of Object.entries(o)) if (typeof v === 'object') scan(v, `${where}.${k}`);
  };
  scan(sPlan, 'plan');
  assert.deepEqual(items, [], 'street furniture, trees or vehicles in the link corridor');
  // the real ground falls below the link south of the data: the retaining walls go deeper than the lowest point
  const g = makeGroundY(sGrey.terrain);
  let lowest = Infinity;
  for (const s of worldSegments('wuse')) for (let a = Math.max(0, s.from); a <= s.to; a += 1) for (const v of [-HALF_WIDTH, HALF_WIDTH]) {
    const x = s.a0[0] + s.d[0] * a - s.d[1] * v, z = s.a0[1] + s.d[1] * a + s.d[0] * v;
    if (sTile.inside(x, z)) lowest = Math.min(lowest, g(x, z));
  }
  assert.ok(lowest < LINK_Y, 'the tile ground does fall below the link here');
  assert.ok(LINK_Y + PROFILE.heights.verge - RETAINING_DEPTH < lowest - 0.5, `retaining walls reach ${LINK_Y + PROFILE.heights.verge - RETAINING_DEPTH} m, ground down to ${lowest.toFixed(2)} m`);
  // past the stub the estate side is not Wuse II's: the tile ground is used there (no invisible link shelf, no swap)
  const beyond: XZ = [T[0] + dE[0] * (STUB + 20), T[1] + dE[1] * (STUB + 20)];
  assert.ok(onLink(beyond[0], beyond[1]) && !onWuseLink(beyond[0], beyond[1]) && sTile.inside(beyond[0], beyond[1]));
  assert.ok(onWuseLink(T[0] + dE[0] * 5, T[1] + dE[1] * 5), 'the stub itself is the drawn link');
});

test('with the south tile loaded, routes run on into it, and no real road is routed through the link walls', () => {
  const S = read('apps/client/public/geo/streets/wuse-2.json');
  const have = new Set(S.roads.map((r: { osmId: number }) => r.osmId));
  const extra = sGrey.roads.filter((r: { osmId: number }) => !have.has(r.osmId)).map((r: { osmId: number; name: string | null; highway: string; lanes: number | null; oneway: boolean; points: XZ[] }) => ({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: 7, xz: r.points }));
  const boxes = [wuseBounds, south.bounds];
  const surf = surfacesOf(boxes);
  assert.ok(Math.abs(surf[0].max[1] - surf[1].min[1]) < 1e-6, 'no gap at the seam');
  const net = buildAbujaNetwork([...S.roads, ...extra], boxes);
  const spawn: XZ = [-1802.25, -1020.27];
  // Monrovia Street dips into the tile from the window: its deepest point there. (Most of the tile's streets, Ahmadu
  // Bello Way among them, join Wuse II's network only west of the window in OSM, so they are not reached from the spawn.)
  const inTile = (sTile.grey.roads.find((r: { name: string }) => r.name === 'Monrovia Street')!.points as XZ[]).filter((p) => sTile.inside(p[0], p[1])).sort((p, q) => q[1] - p[1])[0];
  assert.ok(inTile && inTile[1] > south.bounds.min[1] + 20, 'a Monrovia Street point inside the tile');
  const r = net.route(spawn[0], spawn[1], inTile[0], inTile[1], 'drive');
  assert.ok(r && Math.hypot(r.points.at(-1)![0] - inTile[0], r.points.at(-1)![1] - inTile[1]) < 15, 'a drive route from the Wuse II spawn into the tile');
  const inSurface = (x: number, z: number) => surf.some((b) => x >= b.min[0] - 0.01 && x <= b.max[0] + 0.01 && z >= b.min[1] - 0.01 && z <= b.max[1] + 0.01);
  for (const [x, z] of r!.points) assert.ok(inSurface(x, z) || !!onLink(x, z), `route point (${x.toFixed(1)}, ${z.toFixed(1)})`);
  // Ahmadu Bello Way crosses the fictional link's corridor. Wuse II Stage B: it runs through the opening the walls
  // leave for it (linkJunction.ts) and meets the link at a shared node on each carriageway; no other real road
  // runs through the walls
  for (const e of net.graph.edges) {
    if (e.osmId === LINK_ROAD_ID || e.osmId === ESTATE_STREET_ID || e.osmId === 995454713) continue;
    for (let i = 0; i + 1 < e.points.length; i++) {
      const [a, b] = [e.points[i], e.points[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
      for (let k = 1; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n;
        const l = onWuseLink(x, z);
        if (!l || Math.abs(l.v) > HALF_WIDTH - 1.2) continue; // outside the walls
        assert.ok(CROSSINGS.some((c) => c.osmId === e.osmId) && inJunction(x, z, 0.5), `${e.name ?? e.osmId} runs through the link walls at (${x.toFixed(1)}, ${z.toFixed(1)})`);
      }
    }
  }
  const nodeAt = (p: XZ) => net.graph.nodes.find((n) => Math.hypot(n.x - p[0], n.z - p[1]) < 0.02);
  for (const [i, c] of CROSSINGS.entries()) {
    const n = nodeAt(JUNCTION_NODES[i]);
    assert.ok(n, `a node where the link crosses ${c.osmId}`);
    const ids = new Set(n!.edges.map((e) => net.graph.edges[e].osmId));
    assert.ok(ids.has(LINK_ROAD_ID) && ids.has(c.osmId) && n!.edges.length === 4, `${c.osmId}: a crossroads with the link (${[...ids].join(', ')})`);
  }
  // drive along each carriageway through the junction, the way it runs (one-way), and from the link onto it
  for (const c of CROSSINGS) {
    const from: XZ = [c.point[0] - c.dir[0] * 60, c.point[1] - c.dir[1] * 60], to: XZ = [c.point[0] + c.dir[0] * 60, c.point[1] + c.dir[1] * 60];
    const thru = net.route(from[0], from[1], to[0], to[1], 'drive');
    assert.ok(thru && thru.length < 125 && thru.streets.every((n) => n === 'Ahmadu Bello Way'), `${c.osmId}: straight on through the junction (${thru?.length.toFixed(0)} m, ${thru?.streets.join(' > ')})`);
    const turn = net.route(spawn[0], spawn[1], to[0], to[1], 'drive');
    assert.ok(turn && turn.length < 260 && turn.streets.includes('Estate Link Road') && turn.streets.at(-1) === 'Ahmadu Bello Way', `${c.osmId}: from Dokolo Close by the link onto it (${turn?.length.toFixed(0)} m, ${turn?.streets.join(' > ')})`);
  }
  assert.ok(net.graph.edges.some((e) => e.name === 'Ahmadu Bello Way' && e.points.some(([x, z]) => sTile.inside(x, z))), 'Ahmadu Bello Way runs on in the tile');
  // and the estate is still reached by the link from the spawn (both directions)
  const G: XZ = LINK_CENTRELINE[2];
  for (const [from, to] of [[spawn, G], [G, spawn]] as [XZ, XZ][]) {
    const lr = net.route(from[0], from[1], to[0], to[1], 'drive');
    assert.ok(lr && Math.hypot(lr.points.at(-1)![0] - to[0], lr.points.at(-1)![1] - to[1]) < 15 && lr.points.some(([x, z]) => onLinkRoad(x, z)), 'Wuse II ↔ Estate by the link with the tile loaded');
  }
});

test('every built section: no road surface jumps in height at its edges (points rounded a few mm outside)', () => {
  for (const e of index.tiles) {
    const g = read('apps/client/public' + e.base + e.files.grey), r = read('apps/client/public' + e.base + e.files.roads), t = deriveTile(e, g, r, makeGroundY(WT)), { min, max } = e.bounds;
    for (const [name, layer] of Object.entries(r.layers as Record<string, { pos: number[] }>)) for (let i = 0; i + 1 < layer.pos.length; i += 2) {
      const x = layer.pos[i], z = layer.pos[i + 1];
      const edge = t.groundY(Math.min(max[0], Math.max(min[0], x)), Math.min(max[1], Math.max(min[1], z)));
      const off = Math.abs(t.groundY(x, z) - edge);
      assert.ok(off < 1, `${e.id} ${name}: ${off.toFixed(1)} m jump at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
  }
});
