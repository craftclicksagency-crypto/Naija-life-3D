/**
 * Vehicle asset pipeline: supplied GLBs (assets/source/vehicles, read-only) →
 * game-ready copies in apps/client/public/models/vehicles plus a manifest.
 *
 * Usage: node tools/asset-pipeline/optimize-vehicles.mjs [vehicleId ...]
 *
 * Per vehicle, two files:
 *   <id>.glb      near detail: full exterior + interior, simplified to a triangle budget,
 *                 textures ≤ 1024 px WebP
 *   <id>_far.glb  far detail: exterior only, heavily simplified, textures ≤ 256 px
 * Both are normalised (metres, front = +Z, up = +Y, centred on X/Z, tyres on y = 0),
 * merged by material (few draw calls) and meshopt-compressed (decoder ships with
 * three-stdlib; no external services).
 *
 * Material changes (reported in the manifest):
 *  - KHR_materials_pbrSpecularGlossiness → metal/rough (three.js no longer reads spec/gloss)
 *  - KHR_materials_transmission → alpha-blended glass (transmission costs an extra full
 *    render pass, too expensive for mobile)
 */
import { getBounds, dedup, join, meshopt, prune, quantize, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';
import { INTERIOR, bakeToVertexColours, countPrims, countTris, finishFar, io, loadNormalised, shrinkTextures, simplifyTo } from './vehicle-lib.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..');
const SRC = path.join(ROOT, 'assets/source/vehicles');
const OUT = path.join(ROOT, 'apps/client/public/models/vehicles');
const MANIFEST = path.join(ROOT, 'apps/client/src/world/vehicles/vehicleManifest.json');

/**
 * Per-model settings. `front` is the source-space direction the car's nose points
 * (checked visually in ?vehiclePreview). `length` is the real car's length in metres
 * (null = keep native scale). `remove` drops stray objects by node name.
 */
export const VEHICLES = [
  { id: 'toyota_corolla_e100', name: 'Toyota Corolla (E100 sedan)', src: 'corolla.glb', keepRoots: ['body_sedan'], front: '+z', length: 4.27, nearTris: 12000, farTris: 2500 },
  { id: 'toyota_hiace', name: 'Toyota Hiace (H200)', src: 'Hiace.glb', front: '+x', length: 4.7, nearTris: 12000, farTris: 2500 },
  { id: 'bmw_e36_m3', name: 'BMW E36 M3', src: 'bmw_e36_m3.glb', remove: ['Object_18'], front: '+z', length: 4.43, nearTris: 30000, farTris: 11000 },
  { id: 'toyota_supra_a70', name: '1987 Toyota Supra Turbo', src: '1987_toyota_supra_turbo.glb', front: '-z', length: 4.62, nearTris: 30000, farTris: 3500 },
  { id: 'toyota_century_g50', name: '1997 Toyota Century', src: '1997_toyota_century.glb', front: '+z', length: 5.27, nearTris: 40000, farTris: 7000 },
  { id: 'toyota_gr_corolla', name: '2023 Toyota GR Corolla', src: '2023_toyota_gr_corolla (1).glb', front: '-x', length: 4.41, nearTris: 40000, farTris: 4000 },
  { id: 'pontiac_firebird_1970', name: '1970 Pontiac Firebird Trans Am', src: '1970_pontiac_firebird_trans_am.glb', front: '-x', length: 4.87, nearTris: 40000, farTris: 4000 },
  { id: 'mercedes_w201', name: '1982 Mercedes-Benz W201', src: '1982_mercedes_w201.glb', front: '+z', length: 4.42, nearTris: 45000, farTris: 4000 },
  { id: 'buick_riviera_1963', name: 'Buick Riviera (1963-65)', src: 'buick_riviera_1963-1965__www.vecarz.com.glb', front: '+z', length: 5.3, nearTris: 40000, farTris: 4000 },
];

/** Interior / hidden parts dropped from far models (material or node names). */
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
const only = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });

for (const cfg of VEHICLES) {
  if (only.length && !only.includes(cfg.id)) continue;
  const srcBytes = fs.statSync(path.join(SRC, cfg.src)).size;
  const srcJson = JSON.parse(fs.readFileSync(path.join(SRC, cfg.src)).subarray(20, 20 + fs.readFileSync(path.join(SRC, cfg.src)).readUInt32LE(12)).toString('utf8'));
  const extras = srcJson.asset?.extras ?? {};
  const out = { id: cfg.id, name: cfg.name, source: cfg.src, sourceMB: +(srcBytes / 1e6).toFixed(2), licence: extras.license ?? null, author: extras.author ?? null, sourceUrl: extras.source ?? null };

  for (const lod of ['near', 'far']) {
    const { doc, scale, notes } = await loadNormalised(cfg);
    const root = doc.getRoot();
    if (lod === 'far') {
      // Exterior only: drop interior/mechanical parts by material or node name.
      for (const n of root.listNodes()) {
        const mesh = n.getMesh();
        if (!mesh) continue;
        for (const p of mesh.listPrimitives()) if (INTERIOR.test(p.getMaterial()?.getName() ?? '') || INTERIOR.test(n.getName())) p.dispose();
        if (!mesh.listPrimitives().length) n.dispose();
      }
      for (const m of root.listMaterials()) {
        // Clearcoat is invisible at distance.
        m.setExtension('KHR_materials_clearcoat', null);
      }
    }
    let s;
    if (lod === 'far') {
      await bakeToVertexColours(doc);
      await doc.transform(dedup(), prune(), weld());
      s = await simplifyTo(doc, cfg.farTris, lod);
      finishFar(doc);
      await doc.transform(join({ keepNamed: false }));
    } else {
      await doc.transform(dedup(), prune(), weld(), join({ keepNamed: false }));
      s = await simplifyTo(doc, cfg.nearTris, lod);
      await shrinkTextures(doc, 1024);
    }
    await doc.transform(prune(), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const b = getBounds(root.getDefaultScene() ?? root.listScenes()[0]);
    const file = path.join(OUT, `${cfg.id}${lod === 'far' ? '_far' : ''}.glb`);
    await io.write(file, doc);
    out[lod] = {
      file: `/models/vehicles/${path.basename(file)}`,
      MB: +(fs.statSync(file).size / 1e6).toFixed(3),
      triangles: countTris(doc),
      sourceTriangles: s.before,
      primitives: countPrims(doc),
      materials: root.listMaterials().length,
      textures: root.listTextures().length,
    };
    if (lod === 'near') out.size = { length: +(b.max[2] - b.min[2]).toFixed(3), width: +(b.max[0] - b.min[0]).toFixed(3), height: +(b.max[1] - b.min[1]).toFixed(3) };
    out.scaleApplied = +scale.toFixed(5);
    out.materialNotes = notes;
    console.log(`${cfg.id.padEnd(24)} ${lod.padEnd(4)} tris ${String(s.before).padStart(7)} → ${String(countTris(doc)).padStart(6)}  prims ${String(countPrims(doc)).padStart(3)}  ${out[lod].MB} MB  size L${out.size.length} W${out.size.width} H${out.size.height}`);
  }
  manifest[cfg.id] = { ...manifest[cfg.id], ...out };
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest → ${path.relative(ROOT, MANIFEST)}`);
