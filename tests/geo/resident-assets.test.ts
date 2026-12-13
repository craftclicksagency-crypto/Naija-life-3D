import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const models = new URL('../../apps/client/public/models/', import.meta.url);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

for (const id of ['rider', 'street_guy', 'boy9', 'boy10', 'boy13', 'girl7', 'girl9', 'girl12']) {
  test(id + ' has a portrait, a weighted rig and locomotion clips', async () => {
    assert.ok(statSync(new URL('looks/' + id + '.webp', models)).size > 0);
    const doc = await io.read(fileURLToPath(new URL('characters/' + id + '.glb', models)));
    const root = doc.getRoot();
    const names = root.listAnimations().map(clip => clip.getName());
    assert.ok(names.includes(id.startsWith('girl') ? 'Walking_Woman' : 'Walking'));
    assert.ok(names.includes('Running'));
    const node = root.listNodes().find(n => n.getSkin());
    assert.ok(node);
    const skin = node.getSkin()!;
    const bones = skin.listJoints().length;
    assert.equal(skin.getInverseBindMatrices()?.getCount(), bones);
    for (const prim of node.getMesh()!.listPrimitives()) {
      const joints = prim.getAttribute('JOINTS_0')!.getArray()!;
      const weights = prim.getAttribute('WEIGHTS_0')!.getArray()!;
      assert.equal(weights.length, prim.getAttribute('POSITION')!.getCount() * 4);
      assert.ok(joints.every(j => j < bones));
      for (let i = 0; i < weights.length; i += 4) {
        const sum = weights[i] + weights[i+1] + weights[i+2] + weights[i+3];
        assert.ok(Math.abs(sum - 1) < 0.001);
      }
      assert.ok(prim.getMaterial()?.getBaseColorTexture());
    }
  });
}
