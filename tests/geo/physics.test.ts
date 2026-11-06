/**
 * Physics extensions for geographic worlds (apps/client/src/engine/physics/collision.ts): rotated
 * footprint polygons, wall segments and circles in a spatial grid; raycasts and free-space
 * queries see them; box and cylinder colliders (Abuja Estate) behave exactly as before.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PhysicsWorld } from '../../apps/client/src/engine/physics/collision.ts';

const world = () => { const w = new PhysicsWorld(); w.worldBounds = { minX: -1e5, maxX: 1e5, minZ: -1e5, maxZ: 1e5 }; return w; };
// a 10 × 4 m building rotated 30°
const rot = (x: number, z: number, a = Math.PI / 6): [number, number] => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
const footprint = [rot(-5, -2), rot(5, -2), rot(5, 2), rot(-5, 2)];

test('rotated polygon: a player walking into it is pushed out to the surface, never inside', () => {
  const w = world();
  w.addPolygon('b1', footprint, 0, 9, 'Building');
  for (let k = 0; k < 200; k++) {
    const p = new THREE.Vector3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 10);
    w.resolveObstacleCollision(p, 0.35, 1.8);
    // after resolution the centre is outside the footprint by at least the radius (to 1 mm)
    const inside = (() => { let r = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, zi] = footprint[i], [xj, zj] = footprint[j]; if (zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi) + xi) r = !r; } return r; })();
    assert.equal(inside, false);
    let d = Infinity;
    for (let i = 0; i < 4; i++) { const a = footprint[i], b = footprint[(i + 1) % 4]; const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(p.x - a[0] - dx * t, p.z - a[1] - dz * t)); }
    assert.ok(d >= 0.35 - 1e-3, `distance ${d}`);
  }
});

test('walls and posts: segment thickness and circles; low objects can be stepped over', () => {
  const w = world();
  w.addSegment('wall1', [0, 0], [10, 0], 0.2, 0, 2.4, 'Compound wall');
  w.addCircle('post1', 20, 0, 0.15, 0, 8, 'Streetlight');
  w.addSegment('kerb', [0, 5], [10, 5], 0.2, 0, 0.15, 'Kerb');
  const p = new THREE.Vector3(5, 0, 0.2);
  assert.equal(w.resolveObstacleCollision(p, 0.35, 1.8).collided, true);
  assert.ok(Math.abs(p.z) >= 0.45 - 1e-6);
  const q = new THREE.Vector3(20.2, 0, 0);
  w.resolveObstacleCollision(q, 0.35, 1.8);
  assert.ok(Math.hypot(q.x - 20, q.z) >= 0.5 - 1e-6);
  const k = new THREE.Vector3(5, 0, 5);
  assert.equal(w.resolveObstacleCollision(k, 0.35, 1.8).collided, false, 'a 0.15 m kerb is a step, not a wall');
});

test('raycast hits polygon sides and walls at the right height; isSpaceFree and removeById', () => {
  const w = world();
  w.addPolygon('b1', footprint, 0, 9);
  w.addSegment('wall', [-20, 10], [20, 10], 0.2, 0, 2.4);
  const origin = new THREE.Vector3(0, 1.5, -10), dir = new THREE.Vector3(0, 0, 1);
  const hit = w.raycast(origin, dir, 30);
  assert.ok(hit > 6 && hit < 9.5, `hit ${hit}`);
  const high = w.raycast(new THREE.Vector3(0, 3, 5), dir, 10);
  assert.equal(high, 10, 'ray above the wall top passes');
  assert.equal(w.isSpaceFree(0, 0, 0, 0.35, 1.8), false);
  assert.equal(w.isSpaceFree(0, 0, -6, 0.35, 1.8), true);
  w.removeById('b1');
  assert.equal(w.isSpaceFree(0, 0, 0, 0.35, 1.8), true);
  assert.equal(w.gridCount, 1);
  w.clear();
  assert.equal(w.gridCount, 0);
  assert.equal(w.cameraFloor, null);
});

test('box and cylinder colliders behave exactly as before (Abuja Estate path)', () => {
  const w = new PhysicsWorld();
  w.addBox('box', [0, 1, 0], [2, 2, 2]);
  w.addCylinder('cyl', 5, 0, 0.3, 0, 3);
  const a = new THREE.Vector3(1.2, 0, 0);
  w.resolveObstacleCollision(a, 0.35, 1.8);
  assert.ok(Math.abs(a.x - 1.35) < 1e-9 && a.z === 0, `${a.x}`);
  const b = new THREE.Vector3(5.5, 0, 0);
  w.resolveObstacleCollision(b, 0.35, 1.8);
  assert.ok(Math.abs(b.x - 5.65) < 1e-9);
  assert.equal(w.getGroundHeight(5, 0), 0.18);
  assert.ok(w.raycast(new THREE.Vector3(-5, 1, 0), new THREE.Vector3(1, 0, 0), 10) - 4 < 1e-9);
});
