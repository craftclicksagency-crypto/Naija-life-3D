/**
 * Audit served vehicle models (F08.2-A, 17 Dec 2026): per GLB, file size, triangles, vertices, draw calls
 * (primitives), materials, every texture (size, format, bytes) and an estimate of the GPU memory the file takes
 * once three.js has uploaded it.
 *
 * GPU estimate: vertex and index buffers as stored (GLTFLoader keeps quantized attributes quantized), plus each
 * texture decoded to RGBA8 with a full mip chain (×4/3), which is what WebGL does with PNG/JPEG/WebP images.
 * It is an estimate from the file, not a driver measurement.
 *
 * Usage: node tools/asset-pipeline/audit-vehicle-lods.mjs <file.glb | vehicle id> [...] [--json out.json]
 *   A vehicle id audits every level listed for it in cityFleet.json (near, far and, when present, lods[]).
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { io } from './vehicle-lib.mjs';

const PUBLIC = 'apps/client/public';
const manifest = JSON.parse(fs.readFileSync(process.env.NAIJA_FLEET_MANIFEST ?? 'apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
const argv = process.argv.slice(2);
const jsonOut = argv.includes('--json') ? argv[argv.indexOf('--json') + 1] : null;
const targets = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--json');

function filesFor(target) {
  const m = manifest[target];
  if (!m) return [[target, target]];
  const out = [[`${target} near`, PUBLIC + m.near.file], [`${target} far`, PUBLIC + m.far.file]];
  for (const [i, l] of (m.lods ?? []).entries()) out.push([`${target} lod${i}`, PUBLIC + l.file]);
  return out;
}

export async function auditFile(file) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  let triangles = 0, vertices = 0, drawCalls = 0, bufferBytes = 0;
  const seen = new Set();
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      drawCalls++;
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      triangles += (idx ? idx.getCount() : pos.getCount()) / 3;
      vertices += pos.getCount();
      for (const acc of [idx, ...prim.listAttributes()]) {
        if (!acc || seen.has(acc)) continue;
        seen.add(acc);
        bufferBytes += acc.getArray().byteLength;
      }
    }
  const textures = [];
  let textureBytes = 0;
  for (const tex of root.listTextures()) {
    const image = tex.getImage();
    const meta = image ? await sharp(Buffer.from(image)).metadata() : { width: 0, height: 0 };
    const slots = root.listMaterials().flatMap(m => [
      m.getBaseColorTexture() === tex && 'baseColor', m.getNormalTexture() === tex && 'normal',
      m.getMetallicRoughnessTexture() === tex && 'metallicRoughness', m.getOcclusionTexture() === tex && 'occlusion',
      m.getEmissiveTexture() === tex && 'emissive',
    ].filter(Boolean));
    const gpu = Math.round(meta.width * meta.height * 4 * 4 / 3);
    textureBytes += gpu;
    textures.push({ slot: slots.join('+') || 'unused', size: `${meta.width}x${meta.height}`, mime: tex.getMimeType(), fileKB: Math.round((image?.byteLength ?? 0) / 1024), gpuMB: +(gpu / 1e6).toFixed(2) });
  }
  return {
    file: path.relative('.', file).replace(/\\/g, '/'),
    MB: +(fs.statSync(file).size / 1e6).toFixed(3),
    triangles: Math.round(triangles), vertices, drawCalls,
    materials: root.listMaterials().length,
    vertexColours: root.listMeshes().some(m => m.listPrimitives().some(p => p.getAttribute('COLOR_0'))),
    compression: root.listExtensionsUsed().map(e => e.extensionName).filter(n => /meshopt|draco|quantiz|webp|basisu/i.test(n)),
    textures,
    gpuMB: { buffers: +(bufferBytes / 1e6).toFixed(2), textures: +(textureBytes / 1e6).toFixed(2), total: +((bufferBytes + textureBytes) / 1e6).toFixed(2) },
  };
}

if (import.meta.url.endsWith(path.basename(process.argv[1] ?? ''))) {
  const rows = [];
  for (const t of targets)
    for (const [label, file] of filesFor(t)) {
      const r = { label, ...(await auditFile(file)) };
      rows.push(r);
      console.log(`${label.padEnd(18)} ${String(r.triangles).padStart(7)} tris ${String(r.vertices).padStart(7)} verts ${r.drawCalls} draws ${r.materials} mat ` +
        `${r.MB.toFixed(2)} MB file  GPU ~${r.gpuMB.total} MB (buffers ${r.gpuMB.buffers}, textures ${r.gpuMB.textures})  ` +
        r.textures.map(x => `${x.slot} ${x.size}`).join(', ') + (r.vertexColours ? '  vertex colours' : ''));
    }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(rows, null, 2) + '\n');
}
