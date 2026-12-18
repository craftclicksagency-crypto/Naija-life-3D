/**
 * Signal and bus-stop poles stand off the carriageway (apps/client/src/world/wuse2/polePlacement.ts). Wuse II Stage C.3
 * found poles standing in roads at junctions: the kerb search went straight out on one side only, where the cross road
 * runs on, and then fell back to a spot in that road (one stopped auto drive on Kashim Ibrahim Street).
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KERB, poleAt } from '../../apps/client/src/world/wuse2/polePlacement.ts';

const W = 7, H = W / 2;
/** a road along z (x within ±3.5 m) */
const alongZ = (x: number, _z: number) => Math.abs(x) < H;
/** a four-way crossing at the origin: that road and one along x */
const crossing = (x: number, z: number) => Math.abs(x) < H || Math.abs(z) < H;
const road = { dir: [0, 1] as [number, number], widthM: W };

test('a pole on a plain road stands at the kerb, as before', () => {
  const p = poleAt({ world: [0, 20], road }, alongZ);
  // the first side tried (n = [-dir.z, dir.x] = [-1, 0]) at the carriageway edge plus the kerb margin
  assert.deepEqual(p, [-(H + KERB), 20]);
});

test('a point off the carriageway keeps its place', () => {
  assert.deepEqual(poleAt({ world: [10, 10], road }, alongZ), [10, 10]);
});

test('at a crossing the pole stands at a corner, never in either road', () => {
  for (const at of [[0, 0], [0, 2], [0, -3], [1, 1]] as [number, number][]) {
    const p = poleAt({ world: at, road }, crossing);
    assert.equal(crossing(p[0], p[1]), false, `pole at ${p} (node ${at}) stands in a road`);
    assert.ok(Math.hypot(p[0] - at[0], p[1] - at[1]) < 12, `pole at ${p} is far from its node ${at}`);
  }
});

test('the pole never leaves its own tile (outside counts as blocked)', () => {
  // the tile ends at x = -2; beyond it the road of the neighbour, which this tile cannot see
  const blocked = (x: number, z: number) => x < -2 || alongZ(x, z);
  const p = poleAt({ world: [0, 20], road }, blocked);
  assert.ok(p[0] >= -2 && !alongZ(p[0], p[1]), `pole at ${p}`);
});

test('with nowhere free within reach the old spot is kept', () => {
  assert.deepEqual(poleAt({ world: [0, 0], road }, () => true), [-(H + KERB), 0]);
});
