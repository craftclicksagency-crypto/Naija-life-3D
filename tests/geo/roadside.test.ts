/**
 * Street lights, trees and the game's own traffic lights along Wuse II's roads (tools/geo/build-roadside.ts). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { areas, clearOf, plan, reserved, surfaces } from '../../tools/geo/build-roadside.ts';
import { unpack, type RoadsideFile } from '../../apps/client/src/world/wuse2/roadside/roadsideData.ts';
import { aspectAt, controllingHead, cycleOf, groupSignals, type SignalFeature } from '../../apps/client/src/gameplay/trafficSignals.ts';
import { distToRing } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';

const file = JSON.parse(fs.readFileSync('apps/client/public/geo/fictional/roadside.json', 'utf8')) as RoadsideFile;
const all = areas(), on = surfaces(all);
const sets = all.map((a) => ({ a, s: unpack(file.areas[a.id]) }));
const lights = sets.flatMap(({ s }) => s.lights), trees = sets.flatMap(({ s }) => s.trees);

test('the shipped file is a fresh plan, says it is artistic, and every section has an entry', () => {
  const { report: _, ...fresh } = plan(all);
  assert.deepEqual(JSON.parse(JSON.stringify(fresh)), file);
  assert.match(file.note, /ARTISTIC/);
  assert.match(file.note, /OpenStreetMap contributors/);
  assert.equal(Object.keys(file.areas).length, all.length);
});

test('no post or trunk stands in a road, on a kerb or drain, or (trees) on a pavement, of any section', () => {
  assert.deepEqual(lights.filter((l) => !clearOf(on.road, l.x, l.z, 0.45)), []);
  assert.deepEqual(trees.filter((t) => !clearOf(on.any, t.x, t.z, 0.8)), []);
  for (const { s } of sets) for (const q of s.signals) assert.ok(clearOf(on.road, ...q.pole, 0.5), `signal pole ${q.osmNode}`);
});

test('they keep off buildings, the estate, New Dawn Community, the town and the gate, and stand on their own section', () => {
  for (const { a, s } of sets) {
    for (const p of [...s.lights, ...s.trees]) {
      assert.ok(a.t.inside(p.x, p.z) && !reserved(p.x, p.z), `${a.id} ${p.x},${p.z}`);
      assert.ok(Math.abs(p.y - a.t.ground(p.x, p.z)) < 0.1, `${a.id} ${p.x},${p.z}: off the ground`);
    }
    const near = (p: { x: number; z: number }, r: number) => a.t.grey.buildings.some((b) => distToRing([p.x, p.z], b.footprint as [number, number][]) < r);
    assert.ok(!s.lights.some((l) => near(l, 0.9)) && !s.trees.some((t) => near(t, t.height * 0.4)), a.id);
  }
});

test('every built section with roads has lights and trees', () => {
  for (const { a, s } of sets) {
    const planned = (a.plan?.streets ?? []) as { furniture: { lights: unknown[] }; veg: { trees: unknown[] } }[];
    const L = s.lights.length + planned.reduce((n, x) => n + x.furniture.lights.length, 0), T = s.trees.length + planned.reduce((n, x) => n + x.veg.trees.length, 0);
    assert.ok(L > 5 && T > 5, `${a.id}: ${L} lights, ${T} trees`);
  }
});

test('traffic lights: none near a mapped one; every approach is stopped in turn, and crossing approaches never go together', () => {
  const mapped = all.flatMap((a) => a.features.filter((f: { kind: string }) => f.kind === 'signals').map((f: { world: [number, number] }) => f.world));
  let junctions = 0;
  for (const { s } of sets) for (const j of groupSignals(s.signals as SignalFeature[])) {
    junctions++;
    assert.deepEqual(j.phases, ['cross', 'main']);
    assert.ok(!mapped.some((m: [number, number]) => Math.hypot(m[0] - j.centre[0], m[1] - j.centre[1]) < 100));
    for (let t = 0; t < cycleOf(2); t++) assert.ok(aspectAt(j, 'main', t) === 'red' || aspectAt(j, 'cross', t) === 'red');
    for (const h of j.heads) {
      const q = s.signals.find((x) => x.osmNode === h.osmNode)!, w = q.road.widthM / 4, into = q.road.dir;
      // a car 12 m before the line, in the middle of its own side of the road
      const x = h.x - into[0] * 12 - into[1] * (q.road.oneway ? 0 : w), z = h.z - into[1] * 12 + into[0] * (q.road.oneway ? 0 : w);
      const c = controllingHead(j, x, z, into[0], into[1]);
      assert.equal(c?.head.osmNode, h.osmNode, `head ${h.osmNode}`);
      // past its line (the game allows 1 m over it), no second line holds it in the middle of the junction
      for (let d = 2; d < 50; d += 2) assert.equal(controllingHead(j, h.x + into[0] * d, h.z + into[1] * d, into[0], into[1]), null, `head ${h.osmNode}: held again ${d} m on`);
      // leaving the junction the other way, it is not stopped by it
      assert.notEqual(controllingHead(j, h.x + into[0] * 3, h.z + into[1] * 3, -into[0], -into[1])?.head.osmNode, h.osmNode);
    }
  }
  assert.ok(junctions >= 5, `${junctions} junctions`);
});
