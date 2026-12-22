// Run from the repository root: node tools/asset-pipeline/build-slum-kit.mjs
//
// DEVELOPMENT ONLY. "Ghetto slum.glb" (the owner's upload) has no verified source or licence, so nothing made from it may
// be released: the output goes to models/dev-only/, which vite.config.ts leaves out of every build and .gitignore keeps
// out of the repository, and the game shows it in development only (world/community/NewDawnCommunity.tsx).
//
// The upload is 411 separate parts. This takes the few that are complete on every side (most of its huts are stage fronts
// with no back wall), moves each to its own origin (x and z centred on its walls, base at y = 0, original size and
// orientation), and shrinks the textures. It prints each part's measured sizes for world/community/shanty.ts.
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';

const SRC = 'assets/source/buildings/Ghetto slum.glb', OUT_DIR = 'apps/client/public/models/dev-only', OUT = `${OUT_DIR}/slum-kit.glb`;
const PARTS = { zinc: 'Scene.005', plank: 'Scene.038', plankTall: 'Scene.048', barrel: 'Scene.002', crate: 'Scene.004', tyres: 'Scene.051' };
const TEXTURE_PX = 1024;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const src = await io.read(SRC), out = new Document();
out.createExtension(EXTTextureWebP).setRequired(true);
const buffer = out.createBuffer(), scene = out.createScene('slum-kit'), materials = new Map(), sizes = {};

async function material(m) {
  if (materials.has(m)) return materials.get(m);
  const t = m.getBaseColorTexture(), image = await sharp(Buffer.from(t.getImage())).resize(TEXTURE_PX, TEXTURE_PX, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  // the upload blends every material; a cut-out draws the same holes without sorting errors
  const n = out.createMaterial(m.getName()).setBaseColorTexture(out.createTexture(m.getName()).setMimeType('image/webp').setImage(image)).setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true).setRoughnessFactor(1).setMetallicFactor(0);
  materials.set(m, n);
  return n;
}

for (const [id, name] of Object.entries(PARTS)) {
  const node = src.getRoot().listNodes().find((n) => n.getMesh()?.getName() === name);
  if (!node) throw new Error(`${name} is not in ${SRC}`);
  const M = node.getWorldMatrix(), prims = node.getMesh().listPrimitives();
  const at = (p, i) => { const a = p.getAttribute('POSITION').getElement(i, []); return [0, 1, 2].map((r) => M[r] * a[0] + M[4 + r] * a[1] + M[8 + r] * a[2] + M[12 + r]); };
  const all = prims.flatMap((p) => Array.from({ length: p.getAttribute('POSITION').getCount() }, (_, i) => at(p, i)));
  const box = (pts) => [0, 1, 2].map((k) => [Math.min(...pts.map((q) => q[k])), Math.max(...pts.map((q) => q[k]))]);
  const full = box(all), y0 = full[1][0], walls = box(all.filter((q) => q[1] < y0 + 1)); // walls at the ground, not the eaves
  const c = [(walls[0][0] + walls[0][1]) / 2, y0, (walls[2][0] + walls[2][1]) / 2];
  const mesh = out.createMesh(id);
  for (const p of prims) {
    const n = p.getAttribute('POSITION').getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0');
    for (let i = 0; i < n; i++) {
      at(p, i).forEach((q, k) => { pos[i * 3 + k] = q - c[k]; });
      const a = N.getElement(i, []), r = [0, 1, 2].map((k) => M[k] * a[0] + M[4 + k] * a[1] + M[8 + k] * a[2]), L = Math.hypot(...r) || 1;
      r.forEach((q, k) => { nor[i * 3 + k] = q / L; });
      uv.set(U.getElement(i, []), i * 2);
    }
    const I = p.getIndices(), idx = I ? Uint16Array.from(I.getArray()) : Uint16Array.from({ length: n }, (_, i) => i);
    mesh.addPrimitive(out.createPrimitive().setMaterial(await material(p.getMaterial()))
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer)).setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(nor).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer)).setIndices(out.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buffer)));
  }
  scene.addChild(out.createNode(id).setMesh(mesh));
  const r = (v) => +v.toFixed(2);
  sizes[id] = { wall: [r(walls[0][1] - walls[0][0]), r(walls[2][1] - walls[2][0])], roof: [r(full[0][0] - c[0]), r(full[0][1] - c[0]), r(full[2][0] - c[2]), r(full[2][1] - c[2])], height: r(full[1][1] - y0), triangles: prims.reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0) };
}
fs.mkdirSync(OUT_DIR, { recursive: true });
await io.write(OUT, out);
console.log(JSON.stringify(sizes, null, 1), `\n${OUT}: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
