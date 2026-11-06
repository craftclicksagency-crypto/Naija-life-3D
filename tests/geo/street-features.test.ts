/**
 * Street features mapped in OpenStreetMap (tools/geo/build-street-features.mjs → public/geo/features):
 * only OSM nodes, inside their area's square, of the kinds the game draws, with the road they stand on
 * for placing the pole at the kerb; nothing invented (no signal timing, no names shown). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

type XZ = [number, number];
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const W = read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json').terrain;
const wuse = { min: [W.origin[0], W.origin[1]] as XZ, max: [W.origin[0] + W.step * (W.size - 1), W.origin[1] + W.step * (W.heights.length / W.size - 1)] as XZ };
const index = read('apps/client/public/geo/tiles/index.json').tiles as { id: string; bounds: { min: XZ; max: XZ } }[];
const areas = [{ id: 'wuse-2', bounds: wuse }, ...index.map((t) => ({ id: t.id, bounds: t.bounds }))];

test('street features: OSM nodes only, inside their area, kinds the game draws, licence recorded', () => {
  const raw = new Map<string, Set<number>>([['wuse-2', new Set(read('data/geo/raw/osm-benchmark.json').elements.filter((e: { type: string }) => e.type === 'node').map((n: { id: number }) => n.id))]]);
  for (const t of index) { const f = `data/geo/tiles/${t.id}/raw/osm-benchmark.json`; if (fs.existsSync(f)) raw.set(t.id, new Set(read(f).elements.filter((e: { type: string }) => e.type === 'node').map((n: { id: number }) => n.id))); }
  let total = 0;
  for (const a of areas) {
    const j = read(`apps/client/public/geo/features/${a.id}.json`);
    assert.match(j.licence, /ODbL/);
    for (const f of j.features) {
      total++;
      assert.ok(['signals', 'crossing', 'bus_stop', 'calming'].includes(f.kind));
      if (raw.has(a.id)) assert.ok(raw.get(a.id)!.has(f.osmNode), `${a.id}: node ${f.osmNode} is in the OSM download`);
      const [x, z] = f.world, b = a.bounds;
      assert.ok(x >= b.min[0] - 0.01 && x <= b.max[0] + 0.01 && z >= b.min[1] - 0.01 && z <= b.max[1] + 0.01, `${a.id}: ${f.osmNode} inside`);
      if (f.kind === 'signals') assert.ok(f.road && Math.abs(Math.hypot(f.road.dir[0], f.road.dir[1]) - 1) < 1e-3, 'a signal knows its road');
      assert.equal(f.tags.state, undefined, 'no invented signal state');
    }
  }
  assert.ok(total >= 2, `features ${total}`);
  // the signalised junction of Aminu Kano Crescent and Kashim Ibrahim Way in the east tile (four OSM signal nodes)
  const east = read('apps/client/public/geo/features/wuse2-e1.json').features.filter((f: { kind: string }) => f.kind === 'signals');
  assert.equal(east.length, 4);
  assert.ok(east.every((f: { road: { name: string } }) => ['Aminu Kano Crescent', 'Kashim Ibrahim Way'].includes(f.road.name)));
});
