/**
 * Where a drive ends (world/wuse2/geo/routing.ts): a destination on a road is reached on that road; one off the roads may
 * end on a road up to END_CLOSE further than the nearest. 22 Dec 2026: Auto Drive to Iya Bisi's Kitchen, started facing
 * away, ended on Back Lane 37 m off, behind the estate's wall.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildAbujaNetwork } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { estateYawToAbuja } from '../../apps/client/src/world/link/abujaLink.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/' + p, import.meta.url), 'utf8'));
const streets = read('streets/wuse-2.json');
const net = buildAbujaNetwork(streets.roads, read('tiles/index.json').tiles.map((t: { bounds: unknown }) => t.bounds));

test("Auto Drive to Iya Bisi's Kitchen from Mama Chidi's, facing away: it turns round and ends on the main street", () => {
  // the journey's route end at the restaurant (on the main street) and the car as it stood in play, facing away
  const end = [486.79, 473.53], car = [467.41, 424.11], yaw = estateYawToAbuja(-0.0085);
  const r = net.route(car[0], car[1], end[0], end[1], 'drive', yaw);
  assert.ok(r, 'a route');
  assert.ok(r!.endOffset < 1, `ends at the destination (${r!.endOffset.toFixed(1)} m off)`);
  assert.equal(r!.streets.at(-1), 'Abuja Estate main street');
  assert.ok(!r!.streets.includes('Back Lane') || r!.streets.at(-1) !== 'Back Lane');
});

test('every drive to a point on a road ends on it, from either way the car faces', () => {
  const edges = net.graph.edges.filter((e) => e.widthM >= 6 && e.length > 30);
  let n = 0;
  for (let i = 0; i < edges.length && n < 40; i += Math.max(1, Math.floor(edges.length / 40))) {
    const e = edges[i], p = e.points[Math.floor(e.points.length / 2)];
    const s = edges[(i * 7 + 13) % edges.length], q = s.points[Math.floor(s.points.length / 2)];
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const r = net.route(q[0], q[1], p[0], p[1], 'drive', yaw);
      if (!r) continue;
      n++;
      assert.ok(r.endOffset < 1, `to ${p.map((v) => v.toFixed(0))} facing ${yaw.toFixed(2)}: ends ${r.endOffset.toFixed(1)} m off`);
    }
  }
  assert.ok(n >= 40, `${n} drives`);
});

test('a destination off the roads may still end on a road a little further, as before (within END_CLOSE of the nearest)', () => {
  let n = 0;
  for (const p of streets.pois as { x: number; z: number; name: string }[]) {
    const nearest = Math.min(...net.graph.edges.map((e) => { let d = Infinity; for (let i = 1; i < e.points.length; i++) { const [ax, az] = e.points[i - 1], dx = e.points[i][0] - ax, dz = e.points[i][1] - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / L2)); d = Math.min(d, Math.hypot(ax + dx * t - p.x, az + dz * t - p.z)); } return d; }));
    if (nearest < 1 || nearest > 60) continue;
    const r = net.route(0, 0, p.x, p.z, 'drive');
    if (!r) continue;
    n++;
    assert.ok(r.endOffset <= nearest + 40 + 0.01, `${p.name}: ${r.endOffset.toFixed(1)} vs nearest ${nearest.toFixed(1)}`);
  }
  assert.ok(n >= 5, `${n} places`);
});
