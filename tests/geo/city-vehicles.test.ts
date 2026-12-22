import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { fleetSpec, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';
import { validateVehicleSpec } from '../../apps/client/src/world/vehicles/vehicleAdapter.ts';
import { CAR_PRICES, GOVERNMENT_VEHICLES } from '../../apps/client/src/gameplay/vehicleEconomy.ts';
import { formation } from '../../apps/client/src/gameplay/motorcade.ts';
import { serviceStart, stepService, stops, busPose, busSteer, loopLength, inBusPath } from '../../apps/client/src/gameplay/busService.ts';

const root = new URL('../../apps/client/', import.meta.url);
const fleet: Record<string, FleetManifestEntry> = JSON.parse(fs.readFileSync(new URL('src/world/vehicles/cityFleet.json', root), 'utf8'));
test('all 15 uploads are drivable, 12 for sale and the 3 police vehicles government-only, with wheel pivots at both distances', async () => {
  assert.equal(Object.keys(fleet).length, 15);
  assert.deepEqual([...GOVERNMENT_VEHICLES].sort(), ['patrol', 'police_one', 'police_two']);
  assert.equal(Object.keys(fleet).filter((id) => CAR_PRICES[id] > 0).length, 12);
  assert.ok(CAR_PRICES.bus_city > 0, 'the city bus is for sale');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.decoder': MeshoptDecoder});
  for (const entry of Object.values(fleet)) {
    const spec = fleetSpec(entry)!;
    assert.deepEqual(validateVehicleSpec(spec), [], entry.id);
    assert.ok(spec.roles.includes('owned'), entry.id);
    // owner, 22 Dec 2026: police is under government; the city bus stays for sale
    if (GOVERNMENT_VEHICLES.has(entry.id)) assert.equal(CAR_PRICES[entry.id], undefined, `${entry.id} is never for sale`);
    else assert.ok(CAR_PRICES[entry.id] > 0, `${entry.id} is for sale`);
    for (const asset of [entry.near, entry.far]) {
      const data = fs.readFileSync(new URL('public' + asset.file, root));
      assert.equal(data.toString('ascii', 0, 4), 'glTF');
      const doc = await io.readBinary(new Uint8Array(data));
      const scene = doc.getRoot().listScenes()[0];
      const bound = getBounds(scene);
      assert.ok(Math.abs(bound.max[2]-bound.min[2]-entry.size.length) < .16, entry.id);
      assert.ok(Math.abs(bound.min[1]) < .12, entry.id);
      const model = doc.getRoot();
      const bodyMaterial = model.listNodes().find(node => node.getName() === 'body')
        ?.getMesh()?.listPrimitives()[0].getMaterial();
      assert.ok(bodyMaterial?.getBaseColorTexture(), entry.id + ' original paint');
      assert.ok(bodyMaterial?.getNormalTexture(), entry.id + ' surface detail');
      for (const wheel of spec.wheels) {
        const pivot = model.listNodes().find(node => node.getName() === 'wheel_' + wheel.id);
        const wheelMesh = pivot?.listChildren().find(node => node.getMesh())?.getMesh();
        assert.ok(pivot && wheelMesh, entry.id + ' ' + wheel.id);
        assert.equal(wheelMesh.listPrimitives()[0].getMaterial(), bodyMaterial, entry.id + ' original wheel material');
        assert.ok(pivot.getWorldMatrix().slice(12,15).every((v,i)=>Math.abs(v-wheel.hub[i]) < .005), entry.id + ' pivot');
      }
    }
  }
});
test('VIPs use the assigned vehicles and police escort models', () => {
  assert.equal(formation('celebrity').find(v => v.passenger)?.type, 'star_limo');
  for (const vip of ['politician','celebrity','business'] as const) {
    assert.ok(formation(vip).some(v => v.security && ['police_one','police_two','patrol'].includes(v.type)));
  }
});
test('B1 waits for obstructions, dwells at all stops and returns', () => {
  const bus = serviceStart();
  stepService(bus, .1, true);
  assert.deepEqual(bus,serviceStart());
  const arrivals: number[] = [];
  for(let i = 0; i < 3000; i++) {
    const old = busPose(bus.distance);
    stepService(bus, .05, false);
    const p = busPose(bus.distance);
    assert.ok(Math.hypot(old.s-p.s,old.u-p.u) < .49);
    if(bus.dwell === 10) {
      arrivals.push(bus.next);
      assert.equal(bus.distance,stops[bus.next].distance);
      assert.equal(bus.speed,0);
    }
  }
  assert.deepEqual(arrivals.slice(0,5), [0,1,2,3,0]);
});

test('B1 is held only by what reaches past its nose, not by someone beside it', () => {
  // bus heading +z, 10.5 m long; a person is 0.65 m square
  const bus = { x: 0, z: 0, yaw: 0, halfLength: 5.25, speed: 0 };
  const person = (x: number, z: number) => inBusPath(bus, x, z, .65, .65, 0);
  assert.equal(person(0, 5.9), true, 'in the lane just ahead of the nose');
  assert.equal(person(1.5, 5.4), true, 'at the front corner, past the nose');
  assert.equal(person(1.6, 2), false, 'against the side of the front half (waiting at the stop)');
  assert.equal(person(1.6, -3), false, 'against the side of the rear half');
  assert.equal(person(0, -8), false, 'behind the bus');
  assert.equal(person(4, 5.9), false, 'ahead but outside the lane band');
  assert.equal(person(0, 12), false, 'far ahead while stopped');
  assert.equal(inBusPath({ ...bus, speed: 9 }, 0, 11, .65, .65, 0), true, 'the band grows with speed');
});

test('B1 stays lane-aligned in the playable street and turns outside it', () => {
  for(let d=0;d<loopLength;d+=.25) {
    const pose = busPose(d);
    assert.ok(Math.abs(busSteer(d, 4.1)) < .64);
    if(pose.s >= -36 && pose.s <= 146) {
      assert.ok(Math.abs(Math.sin(pose.yaw)) < .005);
      assert.ok(Math.abs(pose.u - .48) < .01 || Math.abs(pose.u + 3.18) < .01);
    }
  }
});
