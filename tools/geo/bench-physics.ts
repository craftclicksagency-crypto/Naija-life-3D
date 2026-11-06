/**
 * Micro-benchmark of Wuse II collision and ground queries (Node, same modules as the game):
 * registers the building prisms and the district plan's colliders, then times player-sized
 * collision resolves, free-space queries, camera raycasts and ground samples at random walkable
 * points.   node tools/geo/bench-physics.ts
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

const root = new URL('../../apps/client/src/world/wuse2/geo/', import.meta.url);
const D = JSON.parse(fs.readFileSync(new URL('wuse2-benchmark.json', root), 'utf8'));
const R = JSON.parse(fs.readFileSync(new URL('wuse2-roads.json', root), 'utf8'));
const env = JSON.parse(fs.readFileSync(new URL('wuse2-district-plan.json', root), 'utf8'));
const gy = makeGroundY(D.terrain), onLayer = makeLayerTest(R.layers);
const ORDER = ['stoneKerb', 'sidewalk', 'edgeKerb', 'drain', 'gutter', 'markings', 'asphalt'];
const ground = (x: number, z: number) => { const g = gy(x, z); for (const n of ORDER) if (onLayer(n, x, z)) return g + R.layers[n].height; return g - 0.1; };

const w = new PhysicsWorld();
w.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 };
for (const b of D.buildings) w.addPolygon(`b${b.osmId}`, b.footprint, -50, 50, 'Building');
for (const st of env.streets) {
  for (const c of [...st.furniture.lights, ...st.furniture.poles, ...st.furniture.signs]) w.addCircle('p', c.x, c.z, 0.16, -50, 50);
  for (const t of st.veg.trees) w.addCircle('t', t.x, t.z, 0.3, -50, 50);
  for (const h of st.veg.hedges) w.addSegment('h', [h.a[0], h.a[2]], [h.b[0], h.b[2]], h.width, -50, 50);
}
for (const c of env.compounds) { for (const [a, b] of c.walls) w.addSegment('w', a, b, 0.26, -50, 50); for (const p of c.pillars) w.addCircle('pl', p[0], p[1], 0.3, -50, 50); }
for (const v of env.vehicles) w.addCircle('v', v.x, v.z, 1.2, -50, 50);
console.log('grid colliders', w.gridCount);

const pts: [number, number][] = [];
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
while (pts.length < 20000) { const x = -1900 + rnd() * 500, z = -1560 + rnd() * 500; if (onLayer('sidewalk', x, z) || onLayer('asphalt', x, z)) pts.push([x, z]); }
const time = (label: string, n: number, f: (i: number) => void) => { const t0 = performance.now(); for (let i = 0; i < n; i++) f(i); const us = ((performance.now() - t0) * 1000) / n; console.log(`${label}: ${us.toFixed(2)} µs per call`); return us; };
const p = new THREE.Vector3();
time('resolveObstacleCollision (player, r 0.35)', 20000, (i) => { p.set(pts[i][0], 0, pts[i][1]); w.resolveObstacleCollision(p, 0.35, 1.8); });
time('resolveObstacleCollision (car circle, r 0.85)', 20000, (i) => { p.set(pts[i][0], 0, pts[i][1]); w.resolveObstacleCollision(p, 0.85, 1.4); });
time('isSpaceFree', 20000, (i) => { w.isSpaceFree(pts[i][0], 0, pts[i][1], 0.35, 1.8); });
const o = new THREE.Vector3(), d = new THREE.Vector3();
time('camera raycast (5 m)', 20000, (i) => { o.set(pts[i][0], 1.5, pts[i][1]); d.set(Math.cos(i), 0.3, Math.sin(i)).normalize(); w.raycast(o, d, 5); });
time('ground sample (terrain + GEO-3A layers)', 20000, (i) => { ground(pts[i][0], pts[i][1]); });
// per frame: player (ground ×2, resolve) + camera raycast + driving (2 circles + ground + 2 drivable tests)
const perFrameUs = time('frame budget (player + camera + car)', 5000, (i) => {
  const [x, z] = pts[i];
  ground(x, z); ground(x, z); p.set(x, 0, z); w.resolveObstacleCollision(p, 0.35, 1.8);
  o.set(x, 1.5, z); d.set(1, 0.3, 0).normalize(); w.raycast(o, d, 5);
  p.set(x, 0, z); w.resolveObstacleCollision(p, 0.85, 1.4); p.set(x + 2, 0, z); w.resolveObstacleCollision(p, 0.85, 1.4); ground(x, z); onLayer('asphalt', x, z); onLayer('asphalt', x + 2, z);
});
console.log(`≈ ${(perFrameUs / 1000).toFixed(3)} ms per frame for collision and ground (of 16.7 ms)`);
