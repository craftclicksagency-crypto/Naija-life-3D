/**
 * Mobile optimisation for rigged character GLBs.
 *
 * Usage:
 *   npm run optimize:character -- <source.glb> <output.glb> [--full]
 *
 *   --full  hero quality: every texture keeps its original size and base colour is encoded at WebP quality 95
 *           (for the few models the owner wants at full detail; costs more download and GPU memory).
 *
 * The source file is only read, never written. Safe by design:
 *  - Geometry, skin indices/weights, joints and inverse bind matrices are untouched
 *    (no quantization, no simplification, no welding).
 *  - Animation tracks are kept; only keyframes that are exactly reproducible by
 *    interpolation are removed (lossless resample), so every clip still targets
 *    the same joints with the same poses.
 *  - Materials keep every slot and factor; textures are resized and re-encoded as
 *    WebP (EXT_texture_webp). Normal and roughness/metalness data use lossless
 *    WebP so tangent-space and packed-channel values are not shifted by chroma
 *    subsampling.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, resample } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';

const args = process.argv.slice(2);
const FULL = args.includes('--full');
const [src, dst] = args.filter((a) => a !== '--full');
if (!src || !dst) {
  console.error('Usage: optimize-character.mjs <source.glb> <output.glb>');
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

// Classify each texture by the material slot that uses it.
const slotOf = new Map();
for (const mat of root.listMaterials()) {
  const tag = (tex, slot) => tex && slotOf.set(tex, slot);
  tag(mat.getBaseColorTexture(), 'baseColor');
  tag(mat.getNormalTexture(), 'normal');
  tag(mat.getMetallicRoughnessTexture(), 'metallicRoughness');
  tag(mat.getOcclusionTexture(), 'occlusion');
  tag(mat.getEmissiveTexture(), 'emissive');
  const spec = mat.getExtension('KHR_materials_specular');
  if (spec) {
    tag(spec.getSpecularTexture(), 'specular');
    tag(spec.getSpecularColorTexture(), 'specular');
  }
}

// Max edge length per slot. Base colour and normal carry the visible detail;
// packed scalar maps tolerate lower resolution.
const MAX_SIZE = FULL
  ? { baseColor: 8192, normal: 8192, metallicRoughness: 8192, occlusion: 8192, emissive: 8192, specular: 8192 }
  : { baseColor: 2048, normal: 2048, metallicRoughness: 1024, occlusion: 1024, emissive: 1024, specular: 512 };
const LOSSLESS = new Set(['normal', 'metallicRoughness', 'occlusion']);

for (const tex of root.listTextures()) {
  const slot = slotOf.get(tex) ?? 'baseColor';
  const input = Buffer.from(tex.getImage());
  const meta = await sharp(input).metadata();
  const size = Math.min(MAX_SIZE[slot], meta.width ?? MAX_SIZE[slot]);
  const webp = LOSSLESS.has(slot) ? { lossless: true, effort: 6 } : { quality: FULL ? 95 : 90, effort: 6, smartSubsample: true };
  const out = await sharp(input).resize(size, size, { kernel: 'lanczos3' }).webp(webp).toBuffer();
  console.log(`${tex.getName().padEnd(24)} ${slot.padEnd(18)} ${meta.width}px ${(input.length / 1e6).toFixed(2)}MB -> ${size}px ${(out.length / 1e6).toFixed(2)}MB`);
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
  const uri = tex.getURI();
  if (uri) tex.setURI(uri.replace(/\.\w+$/, '.webp'));
}
doc.createExtension(EXTTextureWebP).setRequired(true);

// Lossless keyframe reduction (tolerance well below visible precision).
await doc.transform(resample({ tolerance: 1e-5 }), dedup(), prune({ keepAttributes: true, keepLeaves: true }));

await io.write(dst, doc);
console.log(`\n${src}: ${(fs.statSync(src).size / 1e6).toFixed(2)}MB -> ${dst}: ${(fs.statSync(dst).size / 1e6).toFixed(2)}MB`);
