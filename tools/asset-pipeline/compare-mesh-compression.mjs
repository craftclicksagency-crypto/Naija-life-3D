/**
 * Mesh-compression comparison (F08.2-A, 17 Dec 2026). Evaluation only: it writes nothing into the repository.
 *
 * For each GLB it writes three variants to memory and reports their sizes:
 *   meshopt  — the file as shipped (EXT_meshopt_compression + quantization, decoded by drei's bundled meshopt decoder)
 *   none     — the same scene with no geometry compression
 *   draco    — KHR_draco_mesh_compression (draco3d 1.5.7 encoder, default gltf-transform settings, edgebreaker)
 * plus the time to decode the geometry of the meshopt and Draco variants in Node (one run, single thread; a
 * browser decodes in WASM workers, so treat the times as relative).
 * Textures are identical in all three, so the table also gives geometry bytes (file minus images).
 *
 * Usage: node tools/asset-pipeline/compare-mesh-compression.mjs <file.glb>... [--json out.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRDracoMeshCompression } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import draco3d from 'draco3d';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'draco3d.decoder': await draco3d.createDecoderModule(),
});

const argv = process.argv.slice(2);
const jsonOut = argv.includes('--json') ? argv[argv.indexOf('--json') + 1] : null;
const files = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--json');

const imageBytes = (doc) => doc.getRoot().listTextures().reduce((s, t) => s + (t.getImage()?.byteLength ?? 0), 0);
async function timedRead(bytes) {
  const t = performance.now();
  await io.readBinary(bytes);
  return performance.now() - t;
}

const rows = [];
for (const file of files) {
  const shipped = fs.readFileSync(file);
  const doc = await io.readBinary(shipped);
  const img = imageBytes(doc);

  for (const e of doc.getRoot().listExtensionsUsed())
    if (e instanceof EXTMeshoptCompression || e instanceof KHRDracoMeshCompression) e.dispose();
  const none = await io.writeBinary(doc);

  await doc.transform(draco({ method: 'edgebreaker' }));
  const dracoBytes = await io.writeBinary(doc);

  // Decode times: a texture-free copy of each variant, so only geometry decoding is timed.
  const geometryOnly = async (bytes) => {
    const d = await io.readBinary(bytes);
    for (const t of d.getRoot().listTextures()) t.dispose();
    return io.writeBinary(d);
  };
  const meshoptGeom = await geometryOnly(shipped);
  const dracoGeom = await geometryOnly(dracoBytes);
  await timedRead(meshoptGeom); await timedRead(dracoGeom); // warm up
  const row = {
    file: path.basename(file),
    imagesKB: Math.round(img / 1024),
    meshoptKB: Math.round(shipped.length / 1024),
    noneKB: Math.round(none.byteLength / 1024),
    dracoKB: Math.round(dracoBytes.byteLength / 1024),
    geometryKB: {
      meshopt: Math.round((shipped.length - img) / 1024),
      none: Math.round((none.byteLength - img) / 1024),
      draco: Math.round((dracoBytes.byteLength - img) / 1024),
    },
    decodeMs: { meshopt: +(await timedRead(meshoptGeom)).toFixed(1), draco: +(await timedRead(dracoGeom)).toFixed(1) },
  };
  rows.push(row);
  console.log(
    `${row.file.padEnd(22)} file KB: meshopt ${row.meshoptKB}, none ${row.noneKB}, draco ${row.dracoKB} | ` +
      `geometry KB: meshopt ${row.geometryKB.meshopt}, none ${row.geometryKB.none}, draco ${row.geometryKB.draco} | ` +
      `decode ms: meshopt ${row.decodeMs.meshopt}, draco ${row.decodeMs.draco}`,
  );
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 2) + '\n');
