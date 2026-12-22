/**
 * Where traffic drives next (apps/client/src/gameplay/trafficRoutes.ts), on the real network of every built section with
 * only the sections around the player loaded, as in play: a car that comes to the end of its route finds more road, all
 * of it loaded, leaving the way it faces; at the edge of the loaded roads it drives as far as they go, and finds more
 * once the next section is there. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { builtNetwork } from '../../tools/geo/wuse2-connectivity.ts';
import { isThrough, onward, onwardLane } from '../../apps/client/src/gameplay/trafficRoutes.ts';

type XZ = [number, number];
type Box = { min: XZ; max: XZ };
const { net } = builtNetwork();
const T = JSON.parse(fs.readFileSync('apps/client/src/world/wuse2/geo/wuse2-benchmark.json', 'utf8')).terrain;
const boxes: Box[] = [
  ...(JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/index.json', 'utf8')).tiles as { bounds: Box }[]).map((t) => t.bounds),
  { min: T.origin, max: [T.origin[0] + T.step * (T.size - 1), T.origin[1] + T.step * (T.heights.length / T.size - 1)] },
];
const off = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.min[0] - x, 0, x - b.max[0]), Math.max(b.min[1] - z, 0, z - b.max[1]));
/** The sections within `r` of the player (GeoTiles loads them at 150 m). */
const loadedAt = (mx: number, mz: number, r = 150) => { const near = boxes.filter((b) => off(b, mx, mz) < r); return (x: number, z: number) => near.some((b) => off(b, x, z) === 0); };
const generator = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x80000000; };

/** Places on the lanes of through roads near a point, with the heading of their traffic. */
function starts(mx: number, mz: number, count: number, within: number, rand: () => number) {
  const edges = net.graph.edges.filter((e) => isThrough(e) && e.points.some((p) => Math.hypot(p[0] - mx, p[1] - mz) < within));
  const out: { x: number; z: number; yaw: number }[] = [];
  for (let k = 0; out.length < count && k < count * 20; k++) {
    const e = edges[Math.floor(rand() * edges.length)], i = Math.floor(rand() * (e.points.length - 1));
    let a = e.points[i], b = e.points[i + 1];
    if (!e.oneway && rand() < 0.5) [a, b] = [b, a];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, side = e.oneway ? 0 : e.widthM / 4;
    const x = (a[0] + b[0]) / 2 - dz * side, z = (a[1] + b[1]) / 2 + dx * side;
    if (Math.hypot(x - mx, z - mz) < within) out.push({ x, z, yaw: Math.atan2(dx, dz) });
  }
  return out;
}

test('traffic near the player finds more road, all of it loaded, the way it faces: in Wuse II and on the road to New Dawn', () => {
  for (const [name, mx, mz] of [['Herbert Macaulay Way', -539, 1063], ['its south end', -330, 1475], ['Wuse II', 0, 0]] as const) {
    const rand = generator(7), drivable = loadedAt(mx, mz), from = starts(mx, mz, 20, 100, rand);
    assert.ok(from.length >= 10, `${name}: ${from.length} places`);
    let found = 0, closes = 0;
    for (const s of from) {
      // as traffic.ts: two tries at a time, again every half second while 90 m are left
      let next: ReturnType<typeof onwardLane> = null;
      for (let look = 0; look < 10 && !next; look++) next = onwardLane(net, s.x, s.z, s.yaw, { tries: 2, near: 80, min: 30, rand, drivable });
      if (!next) {
        // allowed only where the map itself has no way on: facing into a close, or out of the built roads
        const on = net.graph.edges.filter((e) => onward(net.graph).has(e.id));
        if (!on.some((e) => { const p = e.points[e.points.length >> 1], d = Math.hypot(p[0] - s.x, p[1] - s.z); const r = d >= 80 && d <= 900 ? net.route(s.x, s.z, p[0], p[1], 'drive', s.yaw) : null; return !!r && r.endOffset <= 1; })) closes++;
        continue;
      }
      found++;
      assert.ok(next.lane.every(([x, z]) => drivable(x, z)), `${name}: on loaded roads only`);
      assert.ok(Math.hypot(next.lane[0][0] - s.x, next.lane[0][1] - s.z) < 5, `${name}: starts at the car`);
      const b = next.lane.find((p) => Math.hypot(p[0] - next.lane[0][0], p[1] - next.lane[0][1]) > 2)!;
      assert.ok((b[0] - next.lane[0][0]) * Math.sin(s.yaw) + (b[1] - next.lane[0][1]) * Math.cos(s.yaw) > 0, `${name}: the way it faces`);
    }
    assert.equal(found + closes, from.length, `${name}: ${found} of ${from.length} find more road, ${closes} have no way on`);
    assert.ok(found >= from.length * 0.7, `${name}: ${found} of ${from.length}`);
  }
});

test('at the edge of the loaded roads: as far as they go, and on once the next section is loaded', () => {
  const rand = generator(3), [s] = starts(-539, 1063, 1, 100, rand), half = (x: number, z: number) => Math.hypot(x - s.x, z - s.z) < 400;
  const opts = { tries: 10, near: 80, min: 30, rand };
  const short = onwardLane(net, s.x, s.z, s.yaw, { ...opts, drivable: half });
  assert.ok(short && short.lane.every(([x, z]) => half(x, z)), 'a lane up to the edge');
  const end = short.lane.at(-1)!, q = short.lane.at(-2)!, yaw = Math.atan2(end[0] - q[0], end[1] - q[1]);
  assert.equal(onwardLane(net, end[0], end[1], yaw, { ...opts, drivable: () => false }), null, 'nothing loaded: no road');
  assert.ok(onwardLane(net, end[0], end[1], yaw, { ...opts, drivable: () => true }), 'loaded: on it goes');
});

test('the streets traffic is sent to always have a next street, whichever way they are driven: none is a close', () => {
  const on = onward(net.graph), { nodes, edges } = net.graph;
  assert.ok(on.size > edges.length * 0.4, `${on.size} of ${edges.length} streets`);
  for (const id of on) {
    const e = edges[id];
    // a drive from here that comes back to a street it has been on, the same way: it can go round for ever
    for (const n of e.oneway ? [e.to] : [e.from, e.to]) {
      const path = new Set<string>(), ended = new Set<string>();
      const round = (street: number, at: number): boolean => {
        const key = `${street}>${at}`;
        if (path.has(key)) return true;
        if (ended.has(key)) return false;
        path.add(key);
        for (const o of nodes[at].edges) {
          if (o === street || (edges[o].oneway && edges[o].from !== at)) continue;
          if (round(o, edges[o].from === at ? edges[o].to : edges[o].from)) return true;
        }
        path.delete(key); ended.add(key);
        return false;
      };
      assert.ok(round(id, n), `street ${id} leads on`);
    }
  }
});
