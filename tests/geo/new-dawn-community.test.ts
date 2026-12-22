import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isInside, toStreet } from '../../apps/client/src/world/buildings/enterable.ts';
import { HOME_STATIONS } from '../../apps/client/src/world/buildings/starterHome.ts';
import { SHOP_STATIONS } from '../../apps/client/src/world/buildings/mamaChidi.ts';
import { RESTAURANT_STATIONS } from '../../apps/client/src/world/buildings/restaurant.ts';
import { COMMUNITY_BUILDINGS, COMMUNITY_TILES, EARTH_H, FOOT_LANES, FORECOURT, PLOT, STREETS, communityBuildingAt, communityColliders, communityGround, communityStreetPoint, onCommunityStreet, plotToWorld, toWorld } from '../../apps/client/src/world/community/communityPlan.ts';
import { COMMUNITY_START, PARCEL_DESK_POINT, communityCounter } from '../../apps/client/src/world/community/communityPlan.ts';
import { communityJobPoint } from '../../apps/client/src/world/community/jobPoint.ts';
import { buildCommunityResidents } from '../../apps/client/src/world/community/residents.ts';
import { CROSSING, KERBS, LIGHTS, PAINT, STREET_LAYERS, TREES, mayPlant } from '../../apps/client/src/world/community/streetscape.ts';
import { PAVEMENT } from '../../apps/client/src/world/community/communityPlan.ts';
import { PART_SIZE, SHANTY, wallRect } from '../../apps/client/src/world/community/shanty.ts';
import { LANE_END, LANE_HEAD_OPENING, LANE_HEAD_R } from '../../apps/client/src/world/link/newDawnLane.ts';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const tiles = COMMUNITY_TILES.map((id) => makeGroundY(JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public/geo/tiles', id, 'tile.json'), 'utf8')).terrain));
const SEAM = -1605.137 + 5 * 600;
const terrain = (x: number, z: number) => tiles[z < SEAM ? 0 : 1](x, z);
const [shop, kitchen, home] = COMMUNITY_BUILDINGS;
type R = { x0: number; z0: number; x1: number; z1: number };
const worldRect = ([a, b, c, d]: number[]): R => ({ x0: PLOT.x0 + a, z0: PLOT.z0 + b, x1: PLOT.x0 + c, z1: PLOT.z0 + d });
const apart = (a: R, b: R, gap: number) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.z0 - a.z1, a.z0 - b.z1) >= gap - 1e-6;
const buildingRect = (b: typeof shop): R => ({ x0: b.at[0] - b.def.width / 2, z0: b.at[1] - b.def.depth / 2, x1: b.at[0] + b.def.width / 2, z1: b.at[1] + b.def.depth / 2 });

test('the access lane runs on into the community, for cars and on foot', () => {
  assert.ok(onCommunityStreet(LANE_END[0] - LANE_HEAD_R + 0.4, LANE_END[1]), 'the street starts inside the turning circle');
  assert.deepEqual([PLOT.z0 + STREETS[0][1], PLOT.z0 + STREETS[0][3]].map((v) => v.toFixed(3)), LANE_HEAD_OPENING.map((v) => v.toFixed(3)), 'and fills its opening');
  const seen = new Set([0]), all = [...STREETS, FORECOURT, ...FOOT_LANES].map(worldRect);
  for (let grew = true; grew;) { grew = false; all.forEach((r, i) => { if (!seen.has(i) && [...seen].some((j) => !apart(r, all[j], 0.01))) { seen.add(i); grew = true; } }); }
  assert.equal(seen.size, all.length, 'every street and foot lane is joined to the access lane');
});

test('a point in a community building is the same point of the estate building', () => {
  for (const [b, p] of [[shop, SHOP_STATIONS.counter], [kitchen, RESTAURANT_STATIONS.counter], [home, HOME_STATIONS.storage], [home, HOME_STATIONS.bed], [home, HOME_STATIONS.lightSwitch]] as const) {
    const at = communityStreetPoint(...toWorld(b, p.x, p.z))!, want = toStreet(b.def, p.x, p.z);
    assert.ok(Math.hypot(at.s - want.s, at.u - want.u) < 1e-9);
    assert.ok(isInside(b.def, at.s, at.u));
  }
  assert.equal(communityStreetPoint(...plotToWorld(111, 48)), null, 'the street is not in a building');
  assert.equal(communityStreetPoint(0, 0), null);
});

test('every building has an open doorway from the forecourt and solid walls', () => {
  for (const b of COMMUNITY_BUILDINGS) {
    const boxes = communityColliders(b), hit = (x: number, z: number, r = 0.3) => boxes.find((c) => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r);
    const door = b.def.openings.find((o) => o.kind === 'door')!, dz = (door.z0 + door.z1) / 2;
    for (let x = -b.def.width / 2 - 2; x <= -b.def.width / 2 + 1; x += 0.1) { const [X, Z] = toWorld(b, x, dz); assert.equal(hit(X, Z)?.label, undefined, `${b.def.id}: the doorway is open`); }
    for (let z = -b.def.depth / 2 + 0.1; z <= b.def.depth / 2 - 0.1; z += 0.25) { const [X, Z] = toWorld(b, b.def.width / 2 - 0.1, z); assert.ok(hit(X, Z, 0), `${b.def.id}: the back wall is closed`); }
  }
});

test('floors are level, just over the ground, and no step is too high to walk', () => {
  for (const b of COMMUNITY_BUILDINGS) {
    const r = buildingRect(b);
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
      const x = r.x0 + ((r.x1 - r.x0) * i) / 10, z = r.z0 + ((r.z1 - r.z0) * j) / 10, over = b.floorY - terrain(x, z);
      assert.ok(over > 0.03 && over + -EARTH_H < 0.25, `${b.def.id}: floor ${over.toFixed(3)} m over the terrain`);
      assert.equal(communityGround(x, z, terrain(x, z)), b.floorY);
    }
  }
  assert.equal(communityGround(PLOT.x0 - 1, PLOT.z0, 5), null, 'nothing changes outside the plot');
});

test('the rooms leave the lanes, the path and the streets clear, and do not overlap', () => {
  const ways = [...FOOT_LANES, ...STREETS, FORECOURT].map(worldRect), rooms = SHANTY.filter((p) => !PART_SIZE[p.part].round);
  assert.ok(rooms.length >= 60);
  rooms.forEach((p, i) => {
    const r = wallRect(p);
    assert.ok(r.x0 > PLOT.x0 && r.z0 > PLOT.z0 && r.x1 < PLOT.x1 && r.z1 < PLOT.z1);
    ways.forEach((w, k) => assert.ok(apart(r, w, 0.9), `room ${i} keeps 0.9 m from way ${k}`));
    COMMUNITY_BUILDINGS.forEach((b) => assert.ok(apart(r, buildingRect(b), 3)));
    for (let j = 0; j < i; j++) assert.ok(apart(r, wallRect(rooms[j]), 2.4), `rooms ${i} and ${j} leave a gap to walk`);
  });
  // a barrel stands in a gap: a person (0.35 m radius) must still get past on one side, or around by the lanes
  for (const p of SHANTY.filter((q) => PART_SIZE[q.part].round)) { const c = { x0: p.x - 0.5, z0: p.z - 0.5, x1: p.x + 0.5, z1: p.z + 0.5 }; ways.forEach((w) => assert.ok(apart(c, w, 0))); }
});

// 19 Dec 2026: the owner allowed the rooms in their private Android test app (--mode android-perf), and nowhere else.
test('the unlicensed model is kept out of the repository and of every build but the private test app', () => {
  const config = fs.readFileSync(path.join(ROOT, 'apps/client/vite.config.ts'), 'utf8');
  assert.match(config, /const TEST_APP_MODE = 'android-perf';/);
  assert.match(config, /if \(mode !== TEST_APP_MODE\) originals\.add\(path\.join\(source,\s*'models',\s*'dev-only'\)\);/);
  const scripts = JSON.stringify([JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts, JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/package.json'), 'utf8')).scripts]);
  assert.ok(!scripts.includes('android-perf'), 'no normal or release script makes the test app');
  assert.match(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/community/shanty.ts'), 'utf8'), /ROOMS_ALLOWED = !!import\.meta\.env\?\.DEV \|\| import\.meta\.env\?\.MODE === 'android-perf';/);
  const ignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.match(ignore, /^\/Ghetto slum\.glb$/m);
  assert.match(ignore, /^apps\/client\/public\/models\/dev-only\/$/m);
  const src = fs.readFileSync(path.join(ROOT, 'apps/client/src/world/community/NewDawnCommunity.tsx'), 'utf8');
  for (const use of ['<Rooms />', 'SHANTY.forEach']) assert.ok(src.split('\n').filter((l) => l.includes(use)).every((l) => l.includes('ROOMS_ALLOWED')), `${use} is for development and the test app only`);
});

test('only one building answers for a doorstep', () => {
  assert.equal(communityBuildingAt(...toWorld(shop, -3.6, 1.8))?.def.id, 'mama_chidi');
  assert.equal(communityBuildingAt(...toWorld(home, -5, -1.4))?.def.id, 'starter_home');
});

/** Clear of every wall and every room by `r` metres. */
const clear = (x: number, z: number, r: number) => {
  const solid = [...COMMUNITY_BUILDINGS.flatMap(communityColliders), ...SHANTY.map((p) => (PART_SIZE[p.part].round ? { x0: p.x - 0.5, z0: p.z - 0.5, x1: p.x + 0.5, z1: p.z + 0.5 } : wallRect(p)))];
  return solid.every((c) => Math.max(c.x0 - x, x - c.x1, c.z0 - z, z - c.z1) >= r);
};

test('a new player starts outdoors on the main street, near home, with nothing in the way', () => {
  const { x, y, z } = COMMUNITY_START;
  assert.ok(onCommunityStreet(x, z) && !communityBuildingAt(x, z));
  assert.ok(Math.abs(communityGround(x, z, terrain(x, z))! - y) < 0.5, 'the stored height is about the ground there');
  assert.ok(clear(x, z, 1.5));
  assert.ok(Math.hypot(x - home.at[0], z - home.at[1]) < 20);
});

test('the first job runs from the shop counter to the parcel desk, both in the community', () => {
  const [cx, cz] = communityCounter();
  assert.equal(communityBuildingAt(cx, cz, 0)?.def.id, 'mama_chidi');
  assert.deepEqual(communityJobPoint('accepted'), { x: cx, z: cz, indoors: true });
  assert.deepEqual(communityJobPoint('collected'), { ...PARCEL_DESK_POINT, indoors: false });
  for (const s of ['available', 'delivered', 'cancelled', undefined] as const) assert.equal(communityJobPoint(s), null);
  assert.ok(clear(PARCEL_DESK_POINT.x, PARCEL_DESK_POINT.z, 1));
  assert.ok(communityStreetPoint(PARCEL_DESK_POINT.x, PARCEL_DESK_POINT.z) === null, 'no shop answers at the desk');
  const walk = Math.hypot(PARCEL_DESK_POINT.x - cx, PARCEL_DESK_POINT.z - cz);
  assert.ok(walk > 60 && walk < 120, `a short walk: ${walk.toFixed(0)} m`);
});

test('three or more residents, whose walks stay on the plot, off the car street and clear of walls', () => {
  const people = buildCommunityResidents();
  assert.ok(people.length >= 3, 'a child can greet three neighbours here');
  assert.equal(new Set(people.map((p) => p.id)).size, people.length);
  for (const p of people) p.stops.forEach((from, i) => {
    let a = { x: from.x, z: from.z };
    for (const b of p.legPaths[i]) {
      for (let k = 0; k <= 40; k++) {
        const x = a.x + ((b.x - a.x) * k) / 40, z = a.z + ((b.z - a.z) * k) / 40;
        assert.ok(communityGround(x, z, 0) !== null && !onCommunityStreet(x, z) && clear(x, z, 0.45), `${p.name} from ${from.id} at plot (${(x - PLOT.x0).toFixed(1)}, ${(z - PLOT.z0).toFixed(1)})`);
      }
      a = b;
    }
  });
});

test('the kerbs follow the streets and leave every lane mouth, crossing and the access lane open', () => {
  const streets = STREETS.map(worldRect);
  for (const k of KERBS.map(worldRect)) streets.forEach((s) => assert.ok(apart(k, s, 0), 'no kerb stands on the asphalt'));
  for (const l of FOOT_LANES) KERBS.map(worldRect).forEach((k) => assert.ok(apart(k, worldRect(l), 0), 'no kerb crosses a lane'));
  for (const z of [(CROSSING[0] + CROSSING[1]) / 2]) for (const x of [107.9, 115.1]) assert.ok(KERBS.every((k) => !(x > k[0] && x < k[2] && z > k[1] && z < k[3])));
  for (const p of PAINT) assert.ok(STREETS.some((s) => p[0] >= s[0] && p[1] >= s[1] && p[2] <= s[2] && p[3] <= s[3]), 'paint lies on the asphalt');
  for (const l of Object.values(STREET_LAYERS)) for (let t = 0; t < l.idx.length; t += 3) {
    const [a, b, c] = [l.idx[t], l.idx[t + 1], l.idx[t + 2]].map((i) => [l.pos[i * 2], l.pos[i * 2 + 1]]);
    assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0, 'wound as build-roads.mjs winds them (faces the sky)');
  }
});

test('street lights and trees stand clear of streets, lanes, walls, doors and the start', () => {
  const ways = [...STREETS, ...FOOT_LANES, FORECOURT, ...PAVEMENT].map(worldRect);
  const check = (px: number, pz: number, r: number, name: string) => {
    const [x, z] = plotToWorld(px, pz), p = { x0: x - r, z0: z - r, x1: x + r, z1: z + r };
    assert.ok(px > 0 && pz > 0 && px < 150 && pz < 150, name);
    ways.forEach((w) => assert.ok(apart(p, w, 0.1), name + ' is off the ways'));
    assert.ok(clear(x, z, 0.6), name + ' is clear of walls');
    assert.ok(Math.hypot(x - COMMUNITY_START.x, z - COMMUNITY_START.z) > 3, name);
  };
  LIGHTS.forEach(([x, z], i) => check(x, z, 0.2, `light ${i}`));
  TREES.forEach((t, i) => { check(t.px, t.pz, 0.25, `tree ${i} (${t.px.toFixed(1)}, ${t.pz.toFixed(1)})`); assert.ok(mayPlant(t.px, t.pz), `tree ${i}`); });
  assert.ok(LIGHTS.length >= 15 && TREES.length >= 35, `${LIGHTS.length} lights, ${TREES.length} trees`);
  // every street and lane is lit: no point of one is more than 32 m from a lamp
  for (const [x0, z0, x1, z1] of [...STREETS, ...FOOT_LANES]) for (let k = 0; k <= 10; k++) { const x = x0 + ((x1 - x0) * k) / 10, z = z0 + ((z1 - z0) * k) / 10; assert.ok(LIGHTS.some((l) => Math.hypot(l[0] - x, l[1] - z) < 32), `(${x}, ${z}) is lit`); }
});
