import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { prepareCabin, prepareDistantCar } from '../../apps/client/src/world/vehicles/prepareCabin.ts';

const fleet = JSON.parse(readFileSync('apps/client/src/world/vehicles/fleetManifest.json', 'utf8'));
// Decode the actual mesh and material factors without requiring a browser image decoder.
async function load(file: string) {
  const bytes = readFileSync('apps/client/public' + file);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser => {
    parser.loadTexture = async () => new THREE.Texture();
    return { name: 'EXT_texture_webp', loadTexture: parser.loadTexture };
  });
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  scene.updateMatrixWorld(true);
  return scene;
}

for (const id of Object.keys(fleet)) {
  test(id + ': front seats behind clear glazing and four distant wheels', async () => {
    const car = fleet[id];
    const near = await load(car.near.file);
    prepareCabin(near, id);
    for (const side of [-1, 1]) {
      const x = side * Math.abs(car.steering.centre[0]);
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.04, 3), new THREE.Vector3(0, 0, -1));
      const hits = ray.intersectObject(near);
      const pane = hits.find(h => (h.object as THREE.Mesh).material.transparent);
      assert.ok(pane && (pane.object as THREE.Mesh).material.opacity <= 0.2, 'clear windscreen');
      assert.ok(!hits.some(h => !(h.object as THREE.Mesh).material.transparent && Math.abs(h.point.z - pane.point.z) < 0.025), 'no opaque window backing');
      ray.ray.origin.set(x, 0.91, car.steering.centre[2] - 0.18);
      const seat = ray.intersectObject(near)[0];
      assert.ok(seat && seat.distance < 1, 'front seat back');
      if (id === 'm3_e36') assert.ok((seat.object as THREE.Mesh).geometry.attributes.color.getX(seat.face!.a) > 0.01);
    }
    const far = await load(car.far.file);
    prepareDistantCar(far, id);
    for (const { hub, radius } of car.wheels) {
      const ray = new THREE.Raycaster(new THREE.Vector3(hub[0], hub[1], hub[2]), new THREE.Vector3(0, -1, 0));
      const tyre = ray.intersectObject(far);
      assert.ok(tyre.some(h => Math.abs(h.distance - radius) < 0.025), 'round tyre at hub');
    }
  });
}
