// Run from the repository root: node tools/asset-pipeline/build-naijalyfe-hotel.mjs ["path/to/NaijaLyfe apartment buillding Exterior.glb"]
//
// LOCAL GAME ONLY. "NaijaLyfe apartment buillding Exterior.glb" (the owner's upload, 21 Dec 2026; the owner: it is the hotel) is a
// 47 x 20 m, four-storey block. It came as a Sketchfab export, so (as Market El Naija) nothing made from it is committed or
// released: the output goes to models/dev-only/buildings (.gitignore; vite.config.ts ships it only in the owner's private test app).
// The original is only read.
//
// Left out: the potted plants, small trees and flowers (most of its 446 k triangles; the game places its own roadside trees).
// The model is moved so that its footprint's middle is at x = z = 0 and its lowest point at y = 0. Two copies:
//  - near: models/dev-only/buildings/hq/naijalyfe-hotel.glb (dense parts simplified with locked edges, 1024 px)
//  - far:  models/dev-only/buildings/naijalyfe-hotel.glb    (512 px, fewer triangles)
// and its extent: models/dev-only/buildings/naijalyfe-hotel.json.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, flatten, getBounds, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.argv[2] ?? 'assets/models/buildings/NaijaLyfe apartment buillding Exterior.glb', DIR = 'apps/client/public/models/dev-only/buildings', ID = 'naijalyfe-hotel';
const PLANTS = /potted_plant|tree_small|Flower/i;
await Promise.all([MeshoptSimplifier.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const count = (p) => (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;

async function load() {
  const doc = await io.read(SRC), root = doc.getRoot();
  let dropped = 0;
  for (const n of root.listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    const prims = m.listPrimitives();
    if (prims.length && prims.every((p) => PLANTS.test(p.getMaterial()?.getName() ?? ''))) { dropped += prims.reduce((a, p) => a + count(p), 0); n.setMesh(null); }
  }
  await doc.transform(prune(), dequantize(), weld());
  // footprint middle to x = z = 0, lowest point to y = 0 (the scene's top node carries the offset)
  const scene = root.listScenes()[0], b = getBounds(scene), wrap = doc.createNode('Placed');
  for (const c of scene.listChildren()) { scene.removeChild(c); wrap.addChild(c); }
  scene.addChild(wrap);
  wrap.setTranslation([-(b.min[0] + b.max[0]) / 2, -b.min[1], -(b.min[2] + b.max[2]) / 2]);
  return { doc, dropped };
}

function simplify(prim, target, error) {
  const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0');
  const n = pos.getCount(), P = new Float32Array(pos.getArray()), A = new Float32Array(n * 5), e = [];
  for (let i = 0; i < n; i++) {
    if (nor) { nor.getElement(i, e); A[i * 5] = e[0]; A[i * 5 + 1] = e[1]; A[i * 5 + 2] = e[2]; }
    if (uv) { uv.getElement(i, e); A[i * 5 + 3] = e[0]; A[i * 5 + 4] = e[1]; }
  }
  const idx = new Uint32Array(prim.getIndices().getArray());
  const t = Math.max(36, Math.floor(target) * 3); if (t >= idx.length) return;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 5, [0.5, 0.5, 0.5, 1.5, 1.5], null, t, error, ['LockBorder']);
  prim.setIndices(prim.getIndices().clone().setArray(out)); compactPrimitive(prim);
}

async function build(file, { target, floor, error, px }) {
  const { doc, dropped } = await load(), root = doc.getRoot();
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives()), sizes = prims.map(count);
  const trisIn = sizes.reduce((a, b) => a + b, 0);
  const total = (r) => sizes.reduce((a, s) => a + Math.min(s, Math.max(floor, s * r)), 0);
  let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (total(m) > target) hi = m; else lo = m; }
  prims.forEach((p, i) => simplify(p, Math.min(sizes[i], Math.max(floor, sizes[i] * lo)), error));
  const trisOut = prims.reduce((t, p) => t + count(p), 0);
  for (const m of root.listMaterials()) {
    m.setOcclusionTexture(null);
    for (const x of m.listExtensions()) if (!/unlit|emissive_strength|texture_transform/.test(x.extensionName)) m.setExtension(x.extensionName, null);
  }
  for (const p of prims) p.setAttribute('TANGENT', null);
  await doc.transform(prune({ keepAttributes: true }));
  for (const t of root.listTextures()) {
    const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata(), k = Math.min(1, px / Math.max(meta.width, meta.height));
    t.setImage(new Uint8Array(await img.resize(Math.round(meta.width * k), Math.round(meta.height * k), { kernel: 'lanczos3' }).webp({ quality: 82 }).toBuffer())).setMimeType('image/webp');
  }
  for (const x of root.listExtensionsUsed()) if (x instanceof EXTMeshoptCompression || x instanceof KHRMeshQuantization) x.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(dedup(), flatten(), join({ keepNamed: false }), prune());
  fs.mkdirSync(`${DIR}/hq`, { recursive: true });
  await io.write(`${DIR}/${file}`, doc);
  const b = getBounds(root.listScenes()[0]);
  return { file, dropped: Math.round(dropped), trisIn: Math.round(trisIn), trisOut: Math.round(trisOut), draws: root.listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0), mb: +(fs.statSync(`${DIR}/${file}`).size / 1e6).toFixed(1), bounds: b };
}

const near = await build(`hq/${ID}.glb`, { target: 50000, floor: 200, error: 0.01, px: 1024 });
const far = await build(`${ID}.glb`, { target: 20000, floor: 100, error: 0.04, px: 512 });
const r1 = (v) => Math.round(v * 10) / 10;
fs.writeFileSync(`${DIR}/${ID}.json`, JSON.stringify({ note: 'Model metres (x, z; y up), footprint middle at 0, ground at y = 0.', bounds: { min: near.bounds.min.map(r1), max: near.bounds.max.map(r1) } }));
for (const r of [near, far]) console.log(`${r.file}: plants left out ${r.dropped}; ${r.trisIn} -> ${r.trisOut} triangles, ${r.draws} draws, ${r.mb} MB`);
console.log('bounds', JSON.stringify({ min: near.bounds.min.map(r1), max: near.bounds.max.map(r1) }));
