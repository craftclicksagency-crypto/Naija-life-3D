/**
 * Street-NPC version of a rigged character GLB (lighter geometry and textures, same rig and clips).
 *
 * Usage:
 *   node tools/asset-pipeline/make-npc-character.mjs <character.glb> <output_npc.glb> [targetTriangles=half]
 *
 * The playable model is never changed: the player keeps the full model; only NPCs (street residents, counter
 * staff, NPC drivers and passengers) load the output. The source is only read.
 *  - Geometry: identical vertices are welded, then meshoptimizer simplifies each primitive towards the target
 *    triangle count (default: half the source), stopping earlier if the shape would change by more than 0.5% of
 *    the model's size. Kept vertices keep their exact position, UV, normal and skin weights.
 *    Why only half: meshoptimizer here simplifies by position alone. Compared on 15 Dec 2026 (Driver, character
 *    creation close-up): at ~20% of the triangles (2% error) faces and jeans showed patches of the wrong texture
 *    and faceted shading, with or without the normal map; at 50% (0.5% error) the result matched the full mesh.
 *  - Skeleton, inverse bind matrices and animation clips are copied unchanged.
 *  - Textures: at most 1024 px. Base colour WebP q85; normal and roughness maps WebP q90 (lossy is fine at NPC
 *    viewing distances and keeps the file small).
 * The script checks its own output (same joints, same clips and channels, skin attributes on every primitive)
 * and exits non-zero if a check fails.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';

const [, , src, dst, targetArg] = process.argv;
if (!src || !dst) {
  console.error('Usage: make-npc-character.mjs <character.glb> <output_npc.glb> [targetTriangles=half]');
  process.exit(1);
}
// .native resolves the on-disk name: on Windows "gost.glb" and "Gost.glb" are the same file.
if (fs.existsSync(dst) && fs.realpathSync.native(dst) === fs.realpathSync.native(src)) {
  console.error('Refusing to overwrite the source asset.');
  process.exit(1);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
const tris = (d) => d.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
const before = tris(doc);
const jointsBefore = root.listSkins().map((s) => s.listJoints().map((j) => j.getName()).join(','));
const clipsBefore = root.listAnimations().map((a) => `${a.getName()}:${a.listChannels().length}`);
const TARGET = Number(targetArg ?? Math.round(before / 2));

// Geometry
await MeshoptSimplifier.ready;
const ratio = Math.min(1, TARGET / before);
if (ratio < 1) await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.005, lockBorder: true }));

// Textures
const slotOf = new Map();
for (const mat of root.listMaterials()) {
  if (mat.getBaseColorTexture()) slotOf.set(mat.getBaseColorTexture(), 'baseColor');
  if (mat.getNormalTexture()) slotOf.set(mat.getNormalTexture(), 'normal');
  if (mat.getMetallicRoughnessTexture()) slotOf.set(mat.getMetallicRoughnessTexture(), 'metallicRoughness');
  if (mat.getOcclusionTexture()) slotOf.set(mat.getOcclusionTexture(), 'occlusion');
  if (mat.getEmissiveTexture()) slotOf.set(mat.getEmissiveTexture(), 'emissive');
}
for (const tex of root.listTextures()) {
  const slot = slotOf.get(tex) ?? 'baseColor';
  const input = Buffer.from(tex.getImage());
  const meta = await sharp(input).metadata();
  const size = Math.min(1024, meta.width ?? 1024);
  const out = await sharp(input).resize(size, size, { kernel: 'lanczos3' })
    .webp({ quality: slot === 'baseColor' ? 85 : 90, effort: 6, smartSubsample: true }).toBuffer();
  console.log(`${(tex.getName() || 'texture').padEnd(16)} ${slot.padEnd(18)} ${meta.width}px ${(input.length / 1e6).toFixed(2)}MB -> ${size}px ${(out.length / 1e6).toFixed(2)}MB`);
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
  const uri = tex.getURI();
  if (uri) tex.setURI(uri.replace(/\.\w+$/, '.webp'));
}
doc.createExtension(EXTTextureWebP).setRequired(true);
await doc.transform(prune({ keepAttributes: true, keepLeaves: true }));

// Self-checks
let failures = 0;
const check = (ok, label) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); if (!ok) failures++; };
const after = tris(doc);
check(after > 0 && (ratio >= 1 || after < before), `triangles ${before} -> ${after} (target ${TARGET}${after > TARGET * 1.1 ? '; stopped earlier at the 0.5% shape limit' : ''})`);
check(root.listSkins().map((s) => s.listJoints().map((j) => j.getName()).join(',')).join('|') === jointsBefore.join('|'), 'skeleton joints unchanged');
check(root.listAnimations().map((a) => `${a.getName()}:${a.listChannels().length}`).join('|') === clipsBefore.join('|'), `clips unchanged (${clipsBefore.join(', ')})`);
for (const p of root.listMeshes().flatMap((m) => m.listPrimitives())) {
  check(Boolean(p.getAttribute('JOINTS_0') && p.getAttribute('WEIGHTS_0')), 'skin weights present on primitive');
  const n = p.getAttribute('POSITION').getCount();
  check(p.getIndices().getArray().every((i) => i < n), `indices within ${n} vertices`);
}
if (failures) { console.error(`${failures} check(s) failed; nothing written.`); process.exit(1); }
await io.write(dst, doc);
console.log(`\n${src}: ${(fs.statSync(src).size / 1e6).toFixed(2)}MB, ${before} tris -> ${dst}: ${(fs.statSync(dst).size / 1e6).toFixed(2)}MB, ${after} tris`);
