import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { deriveTile, type TileIndexEntry } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { TOWN_ALLOWED, TOWN_BANK, TOWN_DATA, TOWN_JOINS_OSM_WAY, TOWN_JUNCTION, TOWN_LANE, TOWN_MODEL, TOWN_RECT, TOWN_STREETS, TOWN_TILE, TOWN_Y, inTown, onTownRoad, townGround, townPad, townToWorld, worldToTown, type TownData } from '../../apps/client/src/world/town/townPlan.ts';

/**
 * The owner's town at Adzope Crescent (world/town/townPlan.ts): on free ground, joined to a real road, its streets open, and never in
 * the repository or a release. The checks of the model's own measurements run only where the model is (the owner's machine).
 */
const ROOT = path.resolve(import.meta.dirname, '../..');
const J = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/public', p), 'utf8'));
const entry = (J('/geo/tiles/index.json').tiles as TileIndexEntry[]).find((t) => t.id === TOWN_TILE)!;
const grey = J(entry.base + entry.files.grey), roads = J(entry.base + entry.files.roads);
const bare = deriveTile(entry, grey, roads);
const file = path.join(ROOT, 'apps/client/public', TOWN_DATA), data: TownData | null = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
const here = { skip: data ? false : 'the town model is not on this machine' };
const ring = (grow: number) => { const [a, b, c, d] = TOWN_RECT, out: [number, number][] = []; for (let u = a - grow; u <= c + grow; u += 2) for (let v = b - grow; v <= d + grow; v += 2) out.push(townToWorld(u, v)); return out; };

test('it stands wholly on one built section, and no mapped street or building of the game is under it', () => {
  for (const [x, z] of ring(TOWN_BANK)) assert.ok(bare.inside(x, z), `${x}, ${z}`);
  const hit = ring(0).filter(([x, z]) => bare.drivable(x, z));
  assert.equal(hit.length, 0);
  for (const b of bare.obstacles) for (const [x, z] of b) assert.ok(!inTown(x, z));
});
test('its lane meets the real service road on its OpenStreetMap centreline', () => {
  const w = grey.roads.find((r: { osmId: number }) => r.osmId === TOWN_JOINS_OSM_WAY).points as [number, number][];
  const d = Math.min(...w.slice(1).map((b, i) => { const a = w[i], L = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.max(0, Math.min(1, ((TOWN_JUNCTION[0] - a[0]) * (b[0] - a[0]) + (TOWN_JUNCTION[1] - a[1]) * (b[1] - a[1])) / L)); return Math.hypot(a[0] + (b[0] - a[0]) * t - TOWN_JUNCTION[0], a[1] + (b[1] - a[1]) * t - TOWN_JUNCTION[1]); }));
  assert.ok(d < 0.05, `${d} m`);
  assert.equal(roads.roads.find((r: { osmId: number }) => r.osmId === TOWN_JOINS_OSM_WAY).kerbed, false, 'no kerb to cut');
  assert.ok(Math.abs(worldToTown(...TOWN_JUNCTION)[0] - TOWN_LANE[1]) < 1e-6);
});
test('the ground is level under it and runs back to the real ground without a step', () => {
  for (const [x, z] of ring(0)) assert.equal(townPad(x, z, 3), TOWN_Y);
  const far = townToWorld(TOWN_RECT[2] + TOWN_BANK + 0.1, 0); assert.equal(townPad(far[0], far[1], -4), -4);
  let steep = 0;
  for (let s = -30; s <= 100; s += 1) for (const [a, b] of [[townToWorld(s, 21.6), townToWorld(s + 1, 21.6)]]) steep = Math.max(steep, Math.abs(townPad(...a, bare.T ? bare.groundY(...a) : 0) - townPad(...b, bare.groundY(...b))));
  assert.ok(steep < 0.08, `steepest metre of the street and lane: ${(steep * 100).toFixed(1)} %`);
});
test('it is never in the repository or a release: only a development or private test build with the files on the machine has it', () => {
  assert.equal(TOWN_ALLOWED, false); // (plain node: no Vite, as in a build without the model)
  assert.match(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/town/townPlan.ts'), 'utf8'), /TOWN_ALLOWED = \(!!import\.meta\.env\?\.DEV \|\| import\.meta\.env\?\.MODE === 'android-perf'\) && typeof __TOWN_MODEL__ !== 'undefined' && __TOWN_MODEL__/);
  for (const f of [TOWN_MODEL, TOWN_DATA]) assert.match(f, /^\/models\/dev-only\//);
  assert.match(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8'), /apps\/client\/public\/models\/dev-only\//);
});
test('every street is open: a car’s width along its middle has no solid, no ledge, and no slope over 20 %', here, () => {
  const g = (x: number, z: number) => townGround(data!, x, z, townPad(x, z, bare.groundY(x, z)))!;
  const inside = (p: [number, number][], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
  for (const r of TOWN_STREETS) for (let i = 1; i < r.line.length; i++) {
    const [a, b] = [r.line[i - 1], r.line[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    let last = NaN;
    for (let s = 0; s <= L; s += 0.5) {
      const mid = [a[0] + d[0] * s, a[1] + d[1] * s] as const, y = g(mid[0], mid[1]);
      assert.ok(Number.isFinite(y), `${r.name} at ${s} m has ground`);
      if (s) assert.ok(Math.abs(y - last) <= 0.1 + 1e-6, `${r.name} at ${s} m: ${(Math.abs(y - last) * 200).toFixed(0)} %`);
      last = y;
      for (const o of [-1.2, 0, 1.2]) {
        const x = mid[0] - d[1] * o, z = mid[1] + d[0] * o, [u, v] = worldToTown(x, z);
        assert.ok(onTownRoad(data!, x, z), `${r.name} at ${s} m is drivable (${u.toFixed(1)}, ${v.toFixed(1)})`);
        const q = data!.solids.find((k) => y - TOWN_Y + 0.25 < k.y1 && y - TOWN_Y + 1.6 > k.y0 && inside(k.p, u, v));
        assert.equal(q, undefined, `${r.name} at ${s} m: ${JSON.stringify(q)}`);
      }
    }
  }
});
