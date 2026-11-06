/**
 * Precomputes the Wuse II district environment plan (geo/district.ts is deterministic) so the game
 * does not spend 4–40 s planning on load; the worker then only builds meshes.
 *   node tools/geo/build-district-plan.ts   → apps/client/src/world/wuse2/geo/wuse2-district-plan.json
 * tests/geo/district.test.ts fails if the shipped plan differs from a fresh plan (stale data).
 */
import fs from 'node:fs';
import path from 'node:path';
import { makeGroundY, makeRoadDistance } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { makeLayerTest } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { planDistrictEnv } from '../../apps/client/src/world/wuse2/geo/district.ts';
import { OUT } from './lib.mjs';

// GEO_TILE=<id>: an expansion tile's plan (tools/geo/tiles.mjs), next to its data in public/geo/tiles
const at = (f: string) => path.join(OUT.dir, f);
const D = JSON.parse(fs.readFileSync(at(OUT.grey), 'utf8'));
const R = JSON.parse(fs.readFileSync(at(OUT.roads), 'utf8'));
const t = D.terrain;
const bounds = { min: [t.origin[0], t.origin[1]] as [number, number], max: [t.origin[0] + t.step * (t.size - 1), t.origin[1] + t.step * (t.heights.length / t.size - 1)] as [number, number] };
const t0 = Date.now();
const env = planDistrictEnv({ roads: D.roads, roadMeta: R.roads, buildings: D.buildings, groundY: makeGroundY(D.terrain), roadDistance: makeRoadDistance(D.roads), onLayer: makeLayerTest(R.layers), bounds });
const out = JSON.stringify({ ...env, ms: null });
fs.writeFileSync(at(OUT.plan), out);
console.log(`planned in ${Date.now() - t0} ms; wrote ${out.length} bytes`);
