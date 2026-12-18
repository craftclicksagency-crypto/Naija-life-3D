// F08.2-A.1 item 7: KTX2 evaluation, offline only. Not part of the build.
//
// Reads a vehicle LOD GLB (WebP textures) and writes KTX2 variants next to it,
// so the dev fleet preview can render them through three's local Basis transcoder
// (&suffix=...). Prints the file size of each variant and the GPU memory each
// texture would take as RGBA8 (the WebP path, with mipmaps) versus a 4-bit or
// 8-bit-per-texel compressed format after transcoding.
//
//   node tools/asset-pipeline/compare-ktx2.mjs <in.glb> [<in.glb> ...]
//
// Variants, written as <name>_ktxu.glb and <name>_ktxe.glb:
//   ktxu  every texture UASTC + Zstandard (8 bpp on the GPU: ASTC 4x4 / BC7 / ETC2-RGBA)
//   ktxe  base colour and metal-rough ETC1S (4 bpp on the GPU: ETC1/ETC2-RGB / BC1 / BC7),
//         normal map UASTC (normal maps break up badly in ETC1S)
//
// Colour data is perceptual sRGB; metal-rough and normal are linear.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';
import { io } from './vehicle-lib.mjs';

const decode = async (buf) => {
  const { data, info } = await sharp(Buffer.from(buf)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
};

const slotOf = (doc, tex) => {
  for (const m of doc.getRoot().listMaterials()) {
    if (m.getBaseColorTexture() === tex) return 'base';
    if (m.getMetallicRoughnessTexture() === tex) return 'mr';
    if (m.getNormalTexture() === tex) return 'normal';
    if (m.getEmissiveTexture() === tex) return 'emissive';
    if (m.getOcclusionTexture() === tex) return 'mr';
  }
  return 'base';
};

const options = (variant, slot) => {
  const linear = slot === 'mr' || slot === 'normal';
  const common = { imageDecoder: decode, generateMipmap: true, isPerceptual: !linear, isSetKTX2SRGBTransferFunc: !linear };
  if (variant === 'ktxu' || slot === 'normal') {
    return { ...common, isUASTC: true, needSupercompression: true, uastcLDRQualityLevel: 2, isNormalMap: slot === 'normal' };
  }
  return { ...common, isUASTC: false, qualityLevel: 230, compressionLevel: 2 };
};

// Bytes on the GPU for a full mip chain (4/3 of level 0).
const gpu = (w, h, bpp) => Math.round((w * h * bpp) / 8 * 4 / 3);

const results = [];
for (const file of process.argv.slice(2)) {
  for (const variant of ['ktxu', 'ktxe']) {
    const doc = await io.read(file);
    const rows = [];
    const t0 = performance.now();
    for (const tex of doc.getRoot().listTextures()) {
      const img = tex.getImage();
      const meta = await sharp(Buffer.from(img)).metadata();
      const slot = slotOf(doc, tex);
      const opts = options(variant, slot);
      const t = performance.now();
      const out = await encodeToKTX2(img, opts);
      rows.push({
        slot, size: [meta.width, meta.height], webpBytes: img.byteLength, ktx2Bytes: out.byteLength,
        mode: opts.isUASTC ? 'UASTC' : 'ETC1S', encodeMs: Math.round(performance.now() - t),
        gpuRGBA8: gpu(meta.width, meta.height, 32), gpuCompressed: gpu(meta.width, meta.height, opts.isUASTC ? 8 : 4),
      });
      tex.setImage(out).setMimeType('image/ktx2');
    }
    for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'EXT_texture_webp') e.dispose();
    const { KHRTextureBasisu } = await import('@gltf-transform/extensions');
    doc.createExtension(KHRTextureBasisu).setRequired(true);
    const outFile = file.replace(/\.glb$/, `_${variant}.glb`);
    await io.write(outFile, doc);
    results.push({
      file: path.basename(file), variant, out: path.basename(outFile),
      glbBytesBefore: fs.statSync(file).size, glbBytesAfter: fs.statSync(outFile).size,
      encodeMs: Math.round(performance.now() - t0), textures: rows,
    });
    const r = results.at(-1);
    console.log(`${r.out}: ${(r.glbBytesBefore / 1e6).toFixed(2)} MB -> ${(r.glbBytesAfter / 1e6).toFixed(2)} MB, ` +
      `GPU ${(rows.reduce((s, x) => s + x.gpuRGBA8, 0) / 1e6).toFixed(1)} MB -> ${(rows.reduce((s, x) => s + x.gpuCompressed, 0) / 1e6).toFixed(1)} MB, ` +
      `encode ${(r.encodeMs / 1000).toFixed(1)} s`);
  }
}
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(results, null, 2));
