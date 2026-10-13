/**
 * Read-only: lists every mesh node of a GLB with its world-space bounds, triangle count
 * and materials, to find stray objects (ground/shadow planes, duplicate variants) and
 * vehicle parts (wheels, doors, seats, steering wheel, interior).
 *
 * Usage: node tools/asset-pipeline/vehicle-parts.mjs <file.glb> [minTris]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import draco3d from 'draco3d';
import { MeshoptDecoder } from 'meshoptimizer';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
await MeshoptDecoder.ready;

const [file, minTrisArg] = process.argv.slice(2);
const minTris = Number(minTrisArg ?? 0);
const doc = await io.read(file);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
const rows = [];
scene.traverse((n) => {
  const mesh = n.getMesh();
  if (!mesh) return;
  let tris = 0;
  for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices();
    tris += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
  }
  const b = getBounds(n);
  const parentNames = [];
  let p = n.getParentNode();
  while (p && parentNames.length < 2) {
    parentNames.push(p.getName());
    p = p.getParentNode();
  }
  rows.push({
    name: n.getName(),
    parent: parentNames.join(' < '),
    tris: Math.round(tris),
    min: b.min.map((v) => +v.toFixed(2)),
    size: b.max.map((v, i) => +(v - b.min[i]).toFixed(2)),
    mats: [...new Set(mesh.listPrimitives().map((pr) => pr.getMaterial()?.getName()))].join(','),
  });
});
rows.sort((a, b) => b.tris - a.tris);
for (const r of rows.filter((r) => r.tris >= minTris))
  console.log(`${String(r.tris).padStart(7)}  ${r.name.slice(0, 34).padEnd(34)} min[${r.min}] size[${r.size}]  {${r.mats.slice(0, 60)}}  <${r.parent.slice(0, 40)}>`);
console.log(`(${rows.length} mesh nodes, ${rows.filter((r) => r.tris < minTris).length} under ${minTris} tris hidden)`);
