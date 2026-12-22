// Run from the repository root: node tools/asset-pipeline/build-furniture.mjs [download folder]
//
// Interior furniture from Poly Haven (CC0 1.0: any use, no attribution needed; the authors are recorded anyway). The download
// folder (default .local/downloads/polyhaven, made by its get.mjs through the public Poly Haven API: one folder per asset, the
// glTF at 1k and the asset's info.json) is only read. Each asset becomes one small GLB for the game:
//   apps/client/public/models/furniture/<id>.glb   textures 512 px WebP, parts sharing a material merged,
//                                                   standing on y = 0, centred on x = z = 0, metres
// and apps/client/public/models/furniture/LICENCES.json records every asset: name, authors, licence, source page, size.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, flatten, getBounds, join, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.argv[2] ?? '../../downloads/polyhaven', OUT = 'apps/client/public/models/furniture', PX = 512;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const ids = fs.readdirSync(SRC).filter((d) => fs.existsSync(path.join(SRC, d, 'info.json'))).sort();
fs.mkdirSync(OUT, { recursive: true });
const record = [];
// assets with many more triangles than a room piece needs, used many times over (the market's stalls, 22 Dec 2026): simplified
// to about this share of their triangles (meshoptimizer, error at most 1 % of their size). The others are left as they come.
const SIMPLIFY = { bananas: 0.05, wheelchair_01: 0.15, wicker_basket_01: 0.2, plastic_crate_01: 0.12, wooden_stool_01: 0.4, yellow_onion: 0.12, food_apple_01: 0.1, sweet_potato: 0.4 };
await MeshoptSimplifier.ready;
const r2 = (v) => Math.round(v * 100) / 100;
for (const id of ids) {
  const dir = path.join(SRC, id), gltf = fs.readdirSync(dir).find((f) => f.endsWith('.gltf')), info = JSON.parse(fs.readFileSync(path.join(dir, 'info.json'), 'utf8'));
  if (!gltf) { console.log(id, 'no glTF: skipped'); continue; }
  const doc = await io.read(path.join(dir, gltf)), root = doc.getRoot();
  for (const t of root.listTextures()) {
    const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata(), k = Math.min(1, PX / Math.max(meta.width, meta.height));
    t.setImage(new Uint8Array(await img.resize(Math.round(meta.width * k), Math.round(meta.height * k)).webp({ quality: 82 }).toBuffer())).setMimeType('image/webp');
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);
  // stand on y = 0, centred on x = z = 0
  const scene = root.listScenes()[0], b = getBounds(scene), wrap = doc.createNode(id);
  for (const c of scene.listChildren()) { scene.removeChild(c); wrap.addChild(c); }
  scene.addChild(wrap);
  wrap.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
  await doc.transform(weld(), dedup(), flatten(), join({ keepNamed: false }), prune());
  if (SIMPLIFY[id]) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: SIMPLIFY[id], error: 0.01 }), prune());
  const name = id.toLowerCase(), file = `${OUT}/${name}.glb`;
  await io.write(file, doc);
  const nb = getBounds(root.listScenes()[0]);
  const size = [0, 1, 2].map((i) => r2(nb.max[i] - nb.min[i]));
  const tris = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  record.push({ id: name, name: info.name, authors: Object.keys(info.authors ?? {}), licence: 'CC0 1.0', source: `https://polyhaven.com/a/${id}`, size, kb: Math.round(fs.statSync(file).size / 1024), triangles: Math.round(tris), ...(SIMPLIFY[id] ? { modified: `simplified to about ${SIMPLIFY[id] * 100} % of its triangles` } : {}) });
  console.log(name.padEnd(28), size.join(' x ').padEnd(20), `${Math.round(fs.statSync(file).size / 1024)} KB`, Math.round(tris), 'triangles');
}
fs.writeFileSync(`${OUT}/LICENCES.json`, JSON.stringify({ note: 'Poly Haven assets, CC0 1.0 (public domain dedication). Made by tools/asset-pipeline/build-furniture.mjs. Size: x, y, z in metres.', assets: record }, null, 1));
