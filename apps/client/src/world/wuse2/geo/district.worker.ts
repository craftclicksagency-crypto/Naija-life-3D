/**
 * Builds the Wuse II district environment off the main thread (dev viewer and game). The plan is
 * precomputed (tools/geo/build-district-plan.ts → wuse2-district-plan.json, checked against a
 * fresh plan by tests/geo/district.test.ts), so the worker only builds the meshes. It posts the plan
 * first (plain data: the game registers the district's colliders from it at once), then the meshes
 * (typed arrays, transferred) when they are built.
 */
import plan from './wuse2-district-plan.json';
import type { TerrainGrid } from './siteFns';
import { districtStats, type DistrictEnv } from './district';
import { buildDistrictMeshes, joinGround, transferList } from './districtMeshes';

self.onmessage = async (e: MessageEvent<{ terrain: TerrainGrid; vehicles?: boolean; planUrl?: string }>) => {
  // an expansion tile's plan is fetched (world/wuse2/tiles); Wuse II's is bundled
  const env = (e.data.planUrl ? await (await fetch(e.data.planUrl)).json() : plan) as unknown as DistrictEnv;
  (self as unknown as Worker).postMessage({ kind: 'env', env, stats: districtStats(env) });
  const t0 = performance.now();
  const meshes = buildDistrictMeshes(env, e.data.terrain, { vehicles: e.data.vehicles });
  joinGround(meshes); // the game draws each cell's props and ground as one mesh
  (self as unknown as Worker).postMessage({ kind: 'meshes', ms: performance.now() - t0, meshes }, transferList(meshes));
};
