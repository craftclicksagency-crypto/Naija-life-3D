// The owner's club interiors (local game only: models/dev-only/interiors, tools/asset-pipeline/build-club-interiors.mjs).
// Where they are present: the arrival, the way out and the bar stand on a floor, with room for a player's body there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { navGround, type Nav } from '../../apps/client/src/world/wuse2/interiors/modelInteriors.ts';

const DIR = 'apps/client/public/models/dev-only/interiors';
const ids = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.nav.json')).map((f) => f.slice(0, -9)) : [];

function read(id: string): Nav {
  const j = JSON.parse(fs.readFileSync(`${DIR}/${id}.nav.json`, 'utf8'));
  const b = (s: string) => new Uint8Array(Buffer.from(s, 'base64'));
  return { ...j, offs: new Uint32Array(b(j.offs).buffer), ranges: new Int16Array(b(j.ranges).buffer) };
}

/** Would a player (radius 0.35 m, 1.8 m tall, stepping 0.25 m) standing at (x, y, z) meet a collider box? */
function blocked(n: Nav, x: number, y: number, z: number) {
  return n.boxes.some(([x0, z0, x1, z1, lo, hi]) => {
    if (y + 1.8 <= lo || y + 0.25 >= hi) return false;
    const cx = Math.max(x0, Math.min(x, x1)), cz = Math.max(z0, Math.min(z, z1));
    return Math.hypot(x - cx, z - cz) < 0.35;
  });
}

test('club interiors: spots stand on a floor with room to stand', { skip: ids.length ? false : 'no club interiors on this machine (local game only)' }, () => {
  for (const id of ids) {
    const n = read(id), s = n.spots;
    assert.ok(s, `${id}: spots chosen`);
    const g = navGround(n, s.arrive[0], s.arrive[1], s.floor);
    assert.ok(g != null && Math.abs(g - s.floor) < 0.1, `${id}: arrival floor ${g} (expected ${s.floor})`);
    assert.ok(!blocked(n, s.arrive[0], g!, s.arrive[1]), `${id}: arrival clear`);
    for (const [k, [x, z]] of [['leave', s.leave], ['bar', s.bar]] as const) {
      const f = navGround(n, x, z, s.floor);
      assert.ok(f != null, `${id}: ${k} has a floor`);
      assert.ok(!blocked(n, x, f!, z), `${id}: ${k} clear`);
    }
    assert.ok(s.ceiling > s.floor + 2.2, `${id}: ceiling above head`);
  }
});

test('navGround: the highest floor within a step of the feet, so a mezzanine overhead is not taken for the floor', () => {
  // one cell with a floor at 0, a mezzanine slab at 4.0-4.2
  const n = { cell: 1, x0: 0, z0: 0, nx: 1, nz: 1, offs: new Uint32Array([0, 2]), ranges: new Int16Array([-5, 0, 400, 420]), boxes: [], bounds: { min: [0, 0, 0], max: [1, 5, 1] }, spots: { arrive: [0.5, 0.5, 0], leave: [0.5, 0.5], bar: [0.5, 0.5], floor: 0, ceiling: 5 } } as unknown as Nav;
  assert.equal(navGround(n, 0.5, 0.5, 0), 0);
  assert.equal(navGround(n, 0.5, 0.5, 4.2), 4.2);
  assert.equal(navGround(n, 0.5, 0.5, 3.0), 0); // under the mezzanine
  assert.equal(navGround(n, 2, 0.5, 0), null); // outside
});
