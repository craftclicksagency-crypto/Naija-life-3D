/** Extract shop tops and bottoms from the normalized versions of the nine supplied clothing samples. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, prune } from '@gltf-transform/functions';

const normalizedDir = process.argv[2] ?? 'test-results/garment-templates';
const output = 'apps/client/public/models/garments';
fs.mkdirSync(output, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const waists = [.99, 1.008, 1.012, .907, .993, .986, 1.047, 1.084, 1.067];

for (let sample = 1; sample <= 9; sample++) {
  for (const slot of ['top', 'bottom']) {
    const doc = await io.read(path.join(normalizedDir, 'wear' + sample + '.glb'));
    const root = doc.getRoot();
    const source = root.listNodes().find(node => node.getMesh());
    const primitive = source.getMesh().listPrimitives()[0];
    const positions = primitive.getAttribute('POSITION').getArray();
    const indices = primitive.getIndices().getArray();
    const selected = [];
    const waist = waists[sample - 1];
    const shortSleeves = [3,4,6,9].includes(sample);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const x = (positions[a] + positions[b] + positions[c]) / 3;
      const y = (positions[a+1] + positions[b+1] + positions[c+1]) / 3;
      const sleeve = Math.abs(x) > .246 && y > (shortSleeves ? 1.19 : .963);
      const top = y >= waist || sleeve;
      const ankle = sample === 5 ? .45 : [4, 6].includes(sample) ? .129 : .178;
      const bottom = y < waist && Math.abs(x) < .28 && y >= ankle && !sleeve;
      if (slot === 'top' ? top : bottom) selected.push(indices[i], indices[i+1], indices[i+2]);
    }
    if (selected.length < 300) throw new Error('Empty garment ' + sample + ' ' + slot);
    primitive.getIndices().setArray(new Uint32Array(selected));
    compactPrimitive(primitive);
    source.setName('garment-' + slot);
    root.listAnimations().forEach(clip => clip.dispose());
    await doc.transform(prune({ keepAttributes: true }));
    await io.write(path.join(output, sample + '-' + slot + '.glb'), doc);
    console.log(sample, slot, selected.length / 3);
  }
}
