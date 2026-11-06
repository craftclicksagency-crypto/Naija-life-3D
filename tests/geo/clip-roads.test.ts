/**
 * Road network clipped to the playable area (apps/client/src/world/wuse2/geo/clipRoads.ts): the OSM ways
 * run on past the Wuse II data window, but routes may only use roads where there is a road surface (or
 * the Estate Link). Vertices are kept exactly, so junctions still join; the Estate Link stays connected.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clipRoads } from '../../apps/client/src/world/wuse2/geo/clipRoads.ts';

type XZ = [number, number];
const box = { min: [0, 0] as XZ, max: [100, 100] as XZ };

test('a road crossing the edge is cut at the edge; vertices inside are kept exactly', () => {
  const road = { osmId: 1, points: [[-50, 50], [10, 50], [50, 50.5], [150, 50]] as XZ[] };
  const [c, ...rest] = clipRoads([road], [box]);
  assert.equal(rest.length, 0);
  assert.equal(c.osmId, 1);
  assert.ok(c.points.some((p) => p[0] === 10 && p[1] === 50) && c.points.some((p) => p[0] === 50 && p[1] === 50.5), 'vertices kept');
  assert.ok(c.points[0][0] >= 0 && c.points[0][0] < 1.5, `starts at the west edge (${c.points[0][0]})`);
  assert.ok(c.points.at(-1)![0] <= 100 && c.points.at(-1)![0] > 98.5, `ends at the east edge (${c.points.at(-1)![0]})`);
  for (const p of c.points) assert.ok(p[0] >= 0 && p[0] <= 100);
});

test('a road leaving and coming back becomes two roads; one wholly outside disappears', () => {
  const road = { osmId: 2, points: [[50, 10], [50, 90], [150, 90], [150, 10], [60, 10]] as XZ[] };
  const parts = clipRoads([road], [box]);
  assert.equal(parts.length, 2);
  assert.equal(clipRoads([{ osmId: 3, points: [[200, 200], [300, 300]] as XZ[] }], [box]).length, 0);
  // an extra region (a link corridor) counts as inside
  const link = (x: number, z: number) => x > 100 && x < 130 && Math.abs(z - 90) < 3;
  const viaLink = clipRoads([{ osmId: 4, points: [[50, 90], [125, 90]] as XZ[] }], [box], link);
  assert.equal(viaLink.length, 1);
  assert.deepEqual(viaLink[0].points.at(-1), [125, 90]);
});

test('Wuse II: clipped to the road surface, the network is far smaller and stays within it', () => {
  const D = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-benchmark.json', 'utf8'));
  const R = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-roads.json', 'utf8'));
  const p = R.layers.asphalt.pos as number[];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  const surface = { min: [x0, z0] as XZ, max: [x1, z1] as XZ };
  const len = (rs: { points: XZ[] }[]) => rs.reduce((s, r) => s + r.points.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - r.points[i][0], q[1] - r.points[i][1]), 0), 0);
  const clipped = clipRoads(D.roads as { osmId: number; points: XZ[] }[], [surface]);
  assert.ok(len(clipped) < len(D.roads) * 0.5, `${Math.round(len(clipped))} m of ${Math.round(len(D.roads))} m`);
  for (const r of clipped) for (const q of r.points) assert.ok(q[0] >= x0 && q[0] <= x1 && q[1] >= z0 && q[1] <= z1);
  // every road that crosses the surface keeps a part
  const crossing = (D.roads as { osmId: number; points: XZ[] }[]).filter((r) => r.points.some((q) => q[0] > x0 + 5 && q[0] < x1 - 5 && q[1] > z0 + 5 && q[1] < z1 - 5));
  for (const r of crossing) assert.ok(clipped.some((c) => c.osmId === r.osmId), `road ${r.osmId} kept`);
});
