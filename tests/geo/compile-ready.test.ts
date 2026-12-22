/** Waiting for shaders goes on when scenery is removed in the meantime (engine/scene/warmScene.ts). Run: npm run test:geo */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compileOutlivesRemoval } from '../../apps/client/src/engine/scene/warmScene.ts';

for (const parallel of [true, false]) test(`a material removed while it compiles does not hold up the rest (parallel compile ${parallel})`, async () => {
  const kept = new THREE.MeshBasicMaterial(), removed = new THREE.MeshBasicMaterial();
  let keptReady = false, removedHere = true;
  const gl = {
    compile: () => new Set([kept, removed]),
    extensions: { has: () => parallel },
    properties: { get: (m: THREE.Material) => (m === removed && !removedHere ? {} : { currentProgram: { isReady: () => m === kept && keptReady } }) },
  } as unknown as THREE.WebGLRenderer;
  compileOutlivesRemoval(gl);
  const scene = new THREE.Scene();
  let done = false;
  const wait = gl.compileAsync(scene, new THREE.PerspectiveCamera()).then((s) => { done = true; return s; });
  await new Promise((r) => setTimeout(r, 40));
  removedHere = false; // the section went away
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(done, false, 'still waits for the material that is there');
  keptReady = true;
  assert.equal(await wait, scene);
});
