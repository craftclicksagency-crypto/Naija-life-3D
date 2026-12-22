/** Engine sound model (apps/client/src/engine/audio/engineSoundCore.ts): every car in the game has an engine that idles, revs and changes gear. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGINES, engineKindOf, nearestCars, revsAt, type EngineKind } from '../../apps/client/src/engine/audio/engineSoundCore.ts';
import { fleetGameInfo } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';

const read = (n: string) => Object.keys(JSON.parse(fs.readFileSync(new URL(`../../apps/client/src/world/vehicles/${n}.json`, import.meta.url), 'utf8')));
const TYPES = [...read('cityFleet'), ...read('uploadedFleet'), 'w201_1982', 'century_1997', 'gr_corolla_2023', 'supra_1987', 'm3_e36', 'firebird_1970'];

test('every car type has an engine; the two electric cars hum, bikes and the bus have their own', () => {
  for (const t of TYPES) { const f = fleetGameInfo(t); assert.ok(f, t); assert.ok(ENGINES[engineKindOf(t, f!.vehicleClass)], t); }
  assert.equal(engineKindOf('eqs_580_2021', 'saloon'), 'electric');
  assert.equal(engineKindOf('bike_sport', fleetGameInfo('bike_sport')!.vehicleClass), 'bike');
  assert.equal(engineKindOf('bus_city', fleetGameInfo('bus_city')!.vehicleClass), 'diesel');
  assert.equal(engineKindOf('w201_1982', 'saloon'), 'four');
});

test('it idles at rest, revs with speed, changes up and down, and never passes the red line', () => {
  for (const k of Object.keys(ENGINES) as EngineKind[]) {
    const e = ENGINES[k];
    let gear = 1, changes = 0;
    assert.equal(revsAt(e, 0, 24, 0).rpm, e.idle);
    for (const load of [1, 0]) {
      const speeds = Array.from({ length: 241 }, (_, i) => i / 10);
      for (const v of load ? speeds : speeds.reverse()) { const r = revsAt(e, v, 24, load, gear); if (r.gear !== gear) changes++; gear = r.gear; assert.ok(r.rpm >= e.idle && r.rpm <= e.redline && r.rise >= 0 && r.rise <= 1, `${k} ${v}`); }
      assert.equal(gear, load ? e.gears : 1, `${k}: ends in the right gear`);
    }
    assert.equal(changes, 2 * (e.gears - 1), `${k}: each gear once up and once down, no hunting`);
    assert.equal(revsAt(e, -4, 24, 0).rpm, revsAt(e, 4, 24, 0).rpm, 'reverse sounds like forward');
  }
  assert.ok(revsAt(ENGINES.four, 10, 24, 1, 2).rpm > revsAt(ENGINES.four, 5, 24, 1, 2).rpm);
});

test("only the nearest cars sound, and always the player's own", () => {
  const cars = Array.from({ length: 20 }, (_, i) => ({ i, d: i * 5, own: i === 19 }));
  assert.deepEqual(nearestCars(cars, 5, 70).map((c) => c.i), [19, 0, 1, 2, 3]);
  assert.deepEqual(nearestCars(cars, 50, 12).map((c) => c.i), [19, 0, 1, 2]);
});
