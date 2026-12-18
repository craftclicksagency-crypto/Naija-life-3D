/**
 * F08.2-A vehicle optimisation pilot (17 Dec 2026) and F08.2-B.1 batch one (18 Dec 2026): the four levels of every
 * optimised vehicle, and the switching rule.
 * Ranges from the pilot brief: LOD 0 25–40k triangles, LOD 1 8–20k, LOD 2 3–8k, LOD 3 0.5–2k.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOD_BAND, LOD_PX, lodForPixels, projectedPixels } from '../../apps/client/src/world/vehicles/lodSelect.ts';
import { deviation, outerPoints, surface } from '../../tools/asset-pipeline/check-lod-shape.mjs';

const fleet = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
const register = JSON.parse(fs.readFileSync('assets/licences/vehicles.json', 'utf8'));
const PILOTS = ['police_two', 'bus_city', 'bike_sport'];
/** F08.2-B.1, batch one: three ambient traffic types, chosen with VR02. */
const BATCH1 = ['car_4k', 'bike_city', 'city_jeep'];
/** F08.2-B.2, 18 Dec 2026. */
const BATCH2 = ['police_one', 'sport_gt', 'city_car'];
const OPTIMISED = [...PILOTS, ...BATCH1, ...BATCH2];
const RANGES = [[25000, 40000], [8000, 20000], [3000, 8000], [500, 2000]];
const statusOf = (id: string) => {
  for (const list of [register.vehicles, register.ownerMade]) {
    const r = Array.isArray(list) ? list.find((x: { id: string }) => x.id === id) : list?.[id];
    if (r) return r.status;
  }
};

test('each optimised vehicle has four levels within the triangle ranges, files present, extents unchanged', () => {
  for (const id of OPTIMISED) {
    const lods = fleet[id].lods;
    assert.equal(lods?.length, 4, id);
    for (const [i, l] of lods.entries()) {
      assert.ok(l.triangles >= RANGES[i][0] && l.triangles <= RANGES[i][1], `${id} lod${i}: ${l.triangles}`);
      assert.ok(fs.existsSync('apps/client/public' + l.file), l.file);
      assert.equal(l.file, `/models/vehicles/collection/${id}_lod${i}.glb`);
      assert.equal(l.extentDeltaMetres, 0, `${id} lod${i} extents`);
      assert.ok(l.drawCalls <= (i < 2 ? 5 : 1), `${id} lod${i}: ${l.drawCalls} draw calls`);
      assert.ok(l.triangles < fleet[id].near.triangles, `${id} lod${i} lighter than the near model`);
    }
    // the near model (drawn while occupied) and the far model are kept
    assert.ok(fs.existsSync('apps/client/public' + fleet[id].near.file));
    assert.ok(fs.existsSync('apps/client/public' + fleet[id].far.file));
  }
});

test('only the pilots and the approved batches have levels (the rest of the fleet is not optimised yet)', () => {
  const withLods = Object.keys(fleet).filter((id) => fleet[id].lods);
  assert.deepEqual(withLods.sort(), [...OPTIMISED].sort());
});

test('F08.2-A.1: LOD 0 and 1 carry a baked normal map; far levels that tore are voxel shells', () => {
  for (const id of OPTIMISED) {
    const lods = fleet[id].lods;
    assert.equal(lods[0].normalMap, true, `${id} lod0 normal map`);
    assert.equal(lods[1].normalMap, true, `${id} lod1 normal map`);
    assert.equal(lods[3].normalMap, false, `${id} lod3 has no normal map (below a pixel)`);
  }
  assert.equal(fleet.bus_city.lods[2].method, 'voxel shell, re-baked');
  assert.equal(fleet.bus_city.lods[3].method, 'voxel shell, re-baked');
  assert.equal(fleet.bike_sport.lods[3].method, 'voxel shell, re-baked');
  assert.equal(fleet.bike_city.lods[3].method, 'voxel shell, re-baked');
  // simplified part by part, these two stalled over the ceiling (Crimson GT) or crushed (City Hatch): F08.2-B.2
  assert.equal(fleet.sport_gt.lods[2].method, 'voxel shell, re-baked');
  assert.equal(fleet.city_car.lods[2].method, 'voxel shell, re-baked');
});

// Counts and extents cannot see a crumpled body: the first Onyx Touring LOD 1 passed both with its roof caved in (99 % of
// the outer surface within 437 mm of the original; the Sahel Trekker's wheels put it at 77 mm). Sound levels: 3–13 mm and 11–28 mm.
test('F08.2-B.1: LOD 0 and 1 keep the shape of the original', async () => {
  for (const id of OPTIMISED) {
    const points = outerPoints(await surface(fleet[id].near.file), 3000);
    for (const [i, limit] of [[0, 0.02], [1, 0.035]]) {
      const { p99 } = deviation(points, await surface(fleet[id].lods[i].file));
      assert.ok(p99 < limit, `${id} lod${i}: 99 % of the surface within ${(p99 * 1000).toFixed(1)} mm (limit ${limit * 1000} mm)`);
    }
  }
});

/** A crushed LOD 2 (City Hatch, first F08.2-B.2 build: 180 mm against 58 mm) stays in budget with exact extents. */
test('F08.2-B.2: LOD 2 is not a worse shape than the simpler LOD 3 (at most twice its error)', async () => {
  for (const id of OPTIMISED) {
    const points = outerPoints(await surface(fleet[id].near.file), 3000);
    const [mid, low] = await Promise.all([2, 3].map(async (i) => deviation(points, await surface(fleet[id].lods[i].file)).p99));
    assert.ok(mid <= low * 2, `${id}: LOD 2 is off by ${(mid * 1000).toFixed(1)} mm, LOD 3 by ${(low * 1000).toFixed(1)} mm`);
  }
});

test('optimisation does not change licence status', () => {
  assert.equal(statusOf('bus_city'), 'unresolved');
  assert.equal(statusOf('police_two'), 'verified');
  assert.equal(statusOf('bike_sport'), 'verified');
  assert.equal(statusOf('car_4k'), 'unresolved');
  assert.equal(statusOf('bike_city'), 'verified');
  assert.equal(statusOf('city_jeep'), 'unresolved');
  assert.equal(statusOf('police_one'), 'verified');
  assert.equal(statusOf('sport_gt'), 'verified');
  assert.equal(statusOf('city_car'), 'unresolved');
});

test('levels follow screen size, with a band against flicker', () => {
  assert.equal(lodForPixels(500, 3), 0);
  assert.equal(lodForPixels(1, 0), 3);
  // inside the band around the LOD 0 / LOD 1 boundary a car keeps the level it has
  const edge = LOD_PX[0];
  assert.equal(lodForPixels(edge * 1.05, 1), 1);
  assert.equal(lodForPixels(edge * 0.95, 0), 0);
  // beyond the band it changes
  assert.equal(lodForPixels(edge * LOD_BAND * 1.01, 1), 0);
  assert.equal(lodForPixels(edge / LOD_BAND * 0.99, 0), 1);
  // one level per call is not required: a car far beyond several boundaries goes straight there
  assert.equal(lodForPixels(LOD_PX[2] / 2, 0), 3);
});

test('switch distances on a 720-pixel view with the game camera are as documented', () => {
  const at = (radius: number, px: number) => (radius * 720 / 2) / (px * Math.tan((50 * Math.PI) / 360));
  const r = (id: string) => 0.5 * Math.hypot(fleet[id].size.length, fleet[id].size.width, fleet[id].size.height);
  const car = LOD_PX.map((px) => Math.round(at(r('police_two'), px)));
  assert.ok(car[0] > 25 && car[0] < 40 && car[2] > 140 && car[2] < 200, JSON.stringify(car));
  assert.ok(Math.abs(projectedPixels(r('police_two'), at(r('police_two'), LOD_PX[0]), 50, 720) - LOD_PX[0]) < 1e-6);
});
