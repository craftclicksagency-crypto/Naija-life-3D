/**
 * Read-only inspection of supplied vehicle GLBs: size, bounds, axes, meshes, triangle
 * counts, materials, textures, named parts (wheels, doors, seats, interior),
 * animations and any licence/copyright metadata.
 *
 * Usage: node tools/asset-pipeline/inspect-vehicles.mjs <file.glb> [...more]
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import draco3d from 'draco3d';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
await MeshoptDecoder.ready;

const PART = /wheel|tyre|tire|rim|door|seat|interior|steer|dash|glass|window|light|mirror|wipe|engine|hood|bonnet|trunk|boot|brake|caliper|exhaust/i;

for (const file of process.argv.slice(2)) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const json = JSON.parse(new TextDecoder().decode((await io.writeBinary(doc)).slice(20, 20 + new DataView((await io.writeBinary(doc)).buffer).getUint32(12, true))));
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const b = getBounds(scene);
  const size = b.max.map((v, i) => +(v - b.min[i]).toFixed(3));
  let tris = 0;
  let prims = 0;
  for (const mesh of root.listMeshes())
    for (const p of mesh.listPrimitives()) {
      prims++;
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      const mode = p.getMode();
      if (mode === 4) tris += idx ? idx.getCount() / 3 : pos.getCount() / 3;
    }
  // Instanced uses of meshes in the scene graph
  let meshNodes = 0;
  scene.traverse((n) => n.getMesh() && meshNodes++);
  const texInfo = [];
  let texBytes = 0;
  for (const t of root.listTextures()) {
    const img = t.getImage();
    texBytes += img?.byteLength ?? 0;
    let dims = '?';
    try {
      const m = await sharp(Buffer.from(img)).metadata();
      dims = `${m.width}x${m.height}`;
    } catch {}
    texInfo.push(`${t.getMimeType()} ${dims}`);
  }
  const texSummary = Object.entries(texInfo.reduce((a, k) => ((a[k] = (a[k] ?? 0) + 1), a), {})).map(([k, n]) => `${n}× ${k}`);
  const mats = root.listMaterials().map((m) => `${m.getName() || '(unnamed)'}${m.getAlphaMode() !== 'OPAQUE' ? `[${m.getAlphaMode()}]` : ''}`);
  const parts = new Set();
  scene.traverse((n) => {
    const name = n.getName();
    if (PART.test(name)) parts.add(name);
  });
  const partsByKind = {};
  for (const n of parts) {
    const k = (n.match(PART) ?? ['?'])[0].toLowerCase();
    (partsByKind[k] ??= []).push(n);
  }
  const extUsed = json.extensionsUsed ?? [];
  const asset = json.asset ?? {};
  console.log(`\n=== ${path.basename(file)} (${(fs.statSync(file).size / 1e6).toFixed(2)} MB)`);
  console.log(`generator: ${asset.generator ?? '-'} | copyright: ${asset.copyright ?? '-'} | extras: ${JSON.stringify(asset.extras ?? {}).slice(0, 300)}`);
  console.log(`extensions: ${extUsed.join(', ') || '-'}`);
  console.log(`bounds min ${b.min.map((v) => v.toFixed(2))} max ${b.max.map((v) => v.toFixed(2))} size ${size}`);
  console.log(`nodes ${root.listNodes().length} | meshes ${root.listMeshes().length} | mesh nodes ${meshNodes} | primitives ${prims} | triangles ${Math.round(tris)}`);
  console.log(`materials ${mats.length}: ${mats.slice(0, 40).join(', ')}${mats.length > 40 ? ' …' : ''}`);
  console.log(`textures ${root.listTextures().length} (${(texBytes / 1e6).toFixed(2)} MB): ${texSummary.join(', ') || '-'}`);
  console.log(`animations ${root.listAnimations().length} | skins ${root.listSkins().length}`);
  for (const [k, names] of Object.entries(partsByKind)) console.log(`  ${k}: ${names.length} → ${names.slice(0, 8).join(' | ')}${names.length > 8 ? ' …' : ''}`);
  const top = scene.listChildren().map((n) => `${n.getName()} s=${n.getScale().map((v) => +v.toFixed(3))} r=${n.getRotation().map((v) => +v.toFixed(3))}`);
  console.log(`root nodes: ${top.slice(0, 5).join(' ; ')}`);
}
