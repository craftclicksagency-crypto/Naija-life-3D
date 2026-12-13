/** Rebuild distant cars from the shipped, wheel-centred near models. Run from repo root. */
import { CylinderGeometry } from 'three';
import fs from 'node:fs';
import { compactPrimitive, dequantize, join, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { io, clusterIndices, bakeToVertexColours, finishFar, countTris, countPrims } from './vehicle-lib.mjs';

const manifest = 'apps/client/src/world/vehicles/fleetManifest.json';
const fleet = JSON.parse(fs.readFileSync(manifest, 'utf8'));
const base = 'apps/client/public';
for (const car of Object.values(fleet)) {
  const doc = await io.read(base + car.near.file);
  const root = doc.getRoot();
  await doc.transform(dequantize());
  // Opaque vertex colours lack the reflective paint material of the near car.
  for (const mat of root.listMaterials()) {
    if (mat.getAlphaMode() === 'BLEND') continue;
    const [r, g, b, a] = mat.getBaseColorFactor();
    const shade = 1 - 0.89 * mat.getMetallicFactor();
    mat.setBaseColorFactor([r * shade, g * shade, b * shade, a]);
  }
  // The detailed spokes and tyres collapse into holes under aggressive
  // simplification. Keep a round silhouette and a separate rim at each hub.
  const buffer = root.listBuffers()[0];
  for (const wheel of car.wheels) {
    const node = root.listNodes().find(n => n.getName() === 'wheel_' + wheel.id);
    const mesh = node.getMesh();
    for (const p of mesh.listPrimitives()) p.dispose();
    node.setTranslation(wheel.hub).setScale([1, 1, 1]);
    for (const [scale, width, shade] of [[1, 1, 0.012], [0.62, 1.04, 0.22]]) {
      const radius = wheel.radius * scale;
      const shape = new CylinderGeometry(radius, radius, wheel.width * width, 16).rotateZ(Math.PI / 2);
      mesh.addPrimitive(doc.createPrimitive()
        .setMaterial(doc.createMaterial().setBaseColorFactor([shade, shade, shade, 1]))
        .setAttribute('POSITION', doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(shape.attributes.position.array))
        .setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(shape.index.array)));
    }
  }
  await bakeToVertexColours(doc);
  await doc.transform(prune(), weld());
  // Protect large panels and windows. Dense small details (rims, cabin trim)
  // shouldn't consume the triangle budget at the expense of the silhouette.
  const parts = [];
  for (const node of root.listNodes()) {
    if (node.getName().startsWith('wheel_')) continue;
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const pos = prim.getAttribute('POSITION');
      const size = pos.getMax([]).map((v, i) => (v - pos.getMin([])[i]) * node.getScale()[i]);
      const count = prim.getIndices().getCount() / 3;
      const weight = Math.hypot(...size) * Math.sqrt(count) * (node.getName() === 'body' ? 1 : 0.55);
      parts.push({ prim, weight });
    }
  }
  const total = parts.reduce((sum, p) => sum + p.weight, 0);
  for (const { prim, weight } of parts) {
    const idx = prim.getIndices();
    const target = Math.max(3, Math.floor(3500 * weight / total) * 3);
    if (idx.getCount() <= target) continue;
    const original = new Uint32Array(idx.getArray());
    let reduced = original;
    for (let cell = 0.0005; cell < 3 && reduced.length > target; cell *= 1.45) {
      clusterIndices(prim, original, cell);
      if (!idx.getCount()) { reduced = []; break; }
      [reduced] = MeshoptSimplifier.simplify(new Uint32Array(idx.getArray()),
        prim.getAttribute('POSITION').getArray(), 3, Math.min(target, idx.getCount()), 1);
    }
    if (!reduced.length) { prim.dispose(); continue; }
    idx.setArray(reduced);
    compactPrimitive(prim);
  }
  finishFar(doc);
  await doc.transform(join({ keepNamed: false }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const data = await io.writeBinary(doc);
  console.log(car.id, countTris(doc), data.length, countPrims(doc));
  if (countTris(doc) > 4100 || data.length >= 100000 || countPrims(doc) !== 1) throw Error(car.id);
  fs.writeFileSync(base + car.far.file, data);
  Object.assign(car.far, { MB: +(data.length / 1e6).toFixed(3), triangles: countTris(doc), sourceTriangles: car.near.triangles });
}
fs.writeFileSync(manifest, JSON.stringify(fleet, null, 2) + '\n');
