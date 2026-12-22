import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';

/** The motorcycles' rubber turns with the wheel (tools/asset-pipeline/split-bike-tyres.mjs): it is part of `wheel_*`, not of the fork or body. */
const fleet = JSON.parse(fs.readFileSync('apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

/** Distances from the hub (share of the tyre radius) of a part's points in the lowest part of the wheel, near its middle. */
function lowPoints(node: Node, hub: number[], radius: number) {
  const m = new THREE.Matrix4().fromArray(node.getWorldMatrix()), p = node.getMesh()!.listPrimitives()[0].getAttribute('POSITION')!, v = new THREE.Vector3(), e: number[] = [], out: number[] = [];
  for (let i = 0; i < p.getCount(); i++) {
    v.fromArray(p.getElement(i, e)).applyMatrix4(m);
    const x = v.x - hub[0], y = v.y - hub[1], z = v.z - hub[2], r = Math.hypot(y, z);
    if (Math.abs(x) < 0.05 && y < -0.8 * r) out.push(r / radius);
  }
  return out;
}

for (const id of ['bike_city', 'bike_sport']) test(`${id}: the tyres turn with their wheels at every level that has wheels`, async () => {
  await MeshoptDecoder.ready;
  const entry = fleet[id];
  for (const rec of [entry.near, entry.far, entry.lods[0], entry.lods[1]]) {
    const doc = await io.read('apps/client/public' + rec.file), node = (name: string) => doc.getRoot().listNodes().find((n) => n.getName() === name && n.getMesh())!;
    for (const [w, still] of [[entry.wheels[0], 'front_fork_and_tyre'], [entry.wheels[1], 'body']] as const) {
      const turning = lowPoints(node(`rim_${w.id}`), w.hub, w.radius), fixed = lowPoints(node(still), w.hub, w.radius);
      assert.ok(Math.max(...turning) > 0.95, `${rec.file} ${w.id}: the turning part reaches the road (${Math.max(...turning).toFixed(2)} of the radius)`);
      assert.ok(fixed.filter((r) => r > 0.85 && r < 1.1).length < 4, `${rec.file} ${w.id}: no rubber left on the ${still}`);
      assert.equal(node(`rim_${w.id}`).getMesh()!.listPrimitives().length, 1, 'one draw call per wheel');
    }
  }
});
