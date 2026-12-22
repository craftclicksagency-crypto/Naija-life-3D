/**
 * Lighter copies of the shipped models for low-end phones (Galaxy S7 class).
 *
 *   node tools/asset-pipeline/build-low-models.mjs [filter]
 *
 * Reads apps/client/public/models/**.glb, writes apps/client/public/models/low/<same path> and the list the game uses
 * (apps/client/src/engine/scene/lowModels.json). Sources are only read. The originals stay the models of every other device.
 *  - Geometry: meshoptimizer's attribute-aware simplifier (it weighs normals and UVs, so textures stay in place; the
 *    position-only one used by make-npc-character.mjs showed wrong patches below half the triangles).
 *  - Rig, clips, node names and transforms: unchanged. Positions are kept as floats, so no node is rescaled.
 *  - Textures: smaller. People and close-up vehicles keep normal and roughness/metalness maps (keepsDetail); distant
 *    copies keep base colour only.
 * Each file is checked (joints, clips, node names, index ranges); a failed check stops the run.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dequantize, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'apps/client/public/models');
const OUT = path.join(SRC, 'low');
const LIST = path.join(ROOT, 'apps/client/src/engine/scene/lowModels.json');
const filter = process.argv[2];

/** First match wins: [path, target triangles (null = keep all), base colour px]. */
const RULES = [
  [/^characters\/npc\//, 9000, 512],
  [/^characters\//, 22000, 1024],
  [/^outfits\//, null, 1024],
  // worn over the body: fewer triangles would let the body show through
  [/^garments\//, null, 512],
  [/^buildings\/[^/]+$/, 12000, 1024],
  [/^landmarks\/[^/]+$/, 14000, 1024],
  [/^interiors\/[^/]+$/, 14000, 1024],
  [/^props\//, 2500, 512],
  // the level a low-end phone rides (FleetCar): all its triangles, already few
  [/^vehicles\/collection\/bike_.*_lod0\.glb$/, null, 1024],
  [/^(vehicles\/collection|fleet)\/.*_lod0\.glb$/, 14000, 1024],
  [/^(vehicles\/collection|fleet)\/.*_lod1\.glb$/, 8000, 512],
  [/^(vehicles\/collection|fleet)\/.*_(lod2|lod3)\.glb$/, undefined, 0],
  [/^(vehicles\/collection|fleet)\/.*_mid\.glb$/, 12000, 256],
  [/^(vehicles\/collection|fleet)\/.*_far\.glb$/, 5000, 512],
  [/^(vehicles\/collection|fleet)\/.*_near\.glb$/, 24000, 1024],
  // many small open panels: any thinning left holes in the W201's roof, and the others save little
  [/^fleet\/(w201_1982|m3_e36|supra_1987|gr_corolla_2023)\.glb$/, null, 512],
  [/^fleet\//, 24000, 512],
];
/**
 * Seen close up, a car built of many parts, or a bike, may move a surface by 0.4% of its size at most (about 2 cm): at the
 * general 4% the W201 lost part of its roof and wings and the bikes' tyres turned lumpy. Distant copies stay lighter.
 */
const closeVehicle = (f, parts) => /^(vehicles|fleet)\//.test(f) && !/_(far|lod1)\.glb$/.test(f) && (parts > 8 || /bike_/.test(f));
/**
 * People and close-up vehicles keep their normal and metal/roughness maps, at half the colour size (256 to 512 px). The
 * low-end shader has highlights again (GFX-02). Without the maps, faces and cloth were flat and car paint was matte. Worse,
 * characters whose code scales metalness by its map (characterStyle.ts) were drawn as solid metal, so they came out dark.
 * Distant copies (_far, _mid, _lod1) still drop them.
 */
const keepsDetail = (f) => /^(characters|outfits|garments)\//.test(f) || (/^(vehicles\/collection|fleet)\//.test(f) && !/_(far|mid|lod1)\.glb$/.test(f));
const detailPx = (px) => Math.min(512, Math.max(256, px / 2));
const MAX_SOURCE = 20e6; // raw uploads are larger; they never ship

const files = fs.readdirSync(SRC, { recursive: true }).map((f) => f.replace(/\\/g, '/'))
  .filter((f) => f.endsWith('.glb') && !f.startsWith('low/') && !f.startsWith('dev-only/') && fs.statSync(path.join(SRC, f)).size < MAX_SOURCE);

await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const count = (p) => (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;
/** Names of the nodes in a scene (a source can also hold orphans, which prune removes). */
const sceneNodes = (root) => { const out = []; for (const s of root.listScenes()) s.traverse((n) => out.push(n.getName())); return out.sort(); };
const fail = (f, why) => { console.error(`FAIL ${f}: ${why}`); process.exit(1); };

function simplify(prim, ratio, lock, error) {
  const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), uv = prim.getAttribute('TEXCOORD_0');
  const n = pos.getCount(), P = new Float32Array(pos.getArray()), A = new Float32Array(n * 5), e = [];
  for (let i = 0; i < n; i++) {
    if (nor) { nor.getElement(i, e); A[i * 5] = e[0]; A[i * 5 + 1] = e[1]; A[i * 5 + 2] = e[2]; }
    if (uv) { uv.getElement(i, e); A[i * 5 + 3] = e[0]; A[i * 5 + 4] = e[1]; }
  }
  const idx = new Uint32Array(prim.getIndices().getArray());
  const target = Math.max(36, Math.floor((idx.length * ratio) / 3) * 3);
  if (target >= idx.length) return;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 5, [0.5, 0.5, 0.5, 1.5, 1.5], null, target, error, lock ? ['LockBorder'] : []);
  prim.setIndices(prim.getIndices().clone().setArray(out));
  compactPrimitive(prim);
}

const done = new Set(fs.existsSync(LIST) && filter ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : []);
const total = { mbIn: 0, mbOut: 0, trisIn: 0, trisOut: 0 };
for (const f of files) {
  const rule = RULES.find(([re]) => re.test(f));
  if (!rule || rule[1] === undefined || (filter && !f.includes(filter))) continue;
  const [, target, px] = rule;
  const doc = await io.read(path.join(SRC, f)), root = doc.getRoot();
  const names = () => JSON.stringify([sceneNodes(root), root.listSkins().map((s) => s.listJoints().map((j) => j.getName())),
    root.listAnimations().map((a) => [a.getName(), a.listChannels().length])]);
  const before = names();
  await doc.transform(dequantize(), weld());
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
  const trisIn = prims.reduce((t, p) => t + count(p), 0);
  if (target && trisIn > target) for (const p of prims) simplify(p, target / trisIn, prims.length > 8, closeVehicle(f, prims.length) ? 0.004 : 0.04);
  const trisOut = prims.reduce((t, p) => t + count(p), 0);

  const detail = keepsDetail(f);
  for (const m of root.listMaterials()) {
    if (!detail) {
      if (m.getMetallicRoughnessTexture()) m.setMetallicFactor(0).setRoughnessFactor(0.85);
      m.setNormalTexture(null).setMetallicRoughnessTexture(null);
    }
    m.setOcclusionTexture(null);
    for (const x of m.listExtensions()) if (!/unlit|emissive_strength|texture_transform/.test(x.extensionName)) m.setExtension(x.extensionName, null);
  }
  for (const p of prims) p.setAttribute('TANGENT', null); // without them three.js derives the surface direction per pixel
  for (const t of root.listTextures()) {
    const mats = root.listMaterials();
    const used = mats.some((m) => m.getBaseColorTexture() === t || m.getEmissiveTexture() === t || m.getNormalTexture() === t || m.getMetallicRoughnessTexture() === t);
    if (!used) { t.dispose(); continue; }
    const base = mats.some((m) => m.getBaseColorTexture() === t);
    const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata();
    const k = Math.min(1, (base ? px : detailPx(px)) / Math.max(meta.width, meta.height));
    t.setImage(new Uint8Array(await img.resize(Math.max(1, Math.round(meta.width * k)), Math.max(1, Math.round(meta.height * k)), { kernel: 'lanczos3' })
      .webp({ quality: 82, effort: 4 }).toBuffer())).setMimeType('image/webp');
  }
  for (const x of root.listExtensionsUsed()) if (x instanceof EXTMeshoptCompression || x instanceof KHRMeshQuantization) x.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }));

  if (names() !== before) fail(f, 'nodes, joints or clips changed');
  for (const p of prims) {
    const n = p.getAttribute('POSITION').getCount();
    if (!p.getIndices().getArray().every((i) => i < n)) fail(f, 'index out of range');
  }
  const dst = path.join(OUT, f);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  await io.write(dst, doc);
  const a = fs.statSync(path.join(SRC, f)).size / 1e6, b = fs.statSync(dst).size / 1e6;
  total.mbIn += a; total.mbOut += b; total.trisIn += trisIn; total.trisOut += trisOut;
  done.add(f);
  console.log(`${f.padEnd(52)} ${String(Math.round(trisIn)).padStart(7)} -> ${String(Math.round(trisOut)).padStart(6)} tris  ${a.toFixed(1)} -> ${b.toFixed(1)} MB`);
}
fs.writeFileSync(LIST, JSON.stringify([...done].sort(), null, 1) + '\n');
console.log(`\n${done.size} models listed. This run: ${total.mbIn.toFixed(0)} -> ${total.mbOut.toFixed(0)} MB, ${Math.round(total.trisIn)} -> ${Math.round(total.trisOut)} triangles`);
