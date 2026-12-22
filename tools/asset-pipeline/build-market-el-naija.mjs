// Run from the repository root: node tools/asset-pipeline/build-market-el-naija.mjs ["path/to/Market El Naija.glb"]
//
// LOCAL GAME ONLY. "Market El Naija.glb" (the owner's upload, 21 Dec 2026) is a shopping plaza: two-storey shop rows on three
// sides of a car park, a pavilion in the middle. It came as a Sketchfab export and holds four supercars parked off to one side
// (Ferrari and Lamborghini wheel and calliper materials), so, like the twelve uploaded cars, nothing made from it is committed or
// released: the output goes to models/dev-only/ (.gitignore; vite.config.ts ships it only in the owner's private test app).
// The original is only read.
//
// Left out: the four supercars (about 340-430 m off to the side), the palms and the big maple (1.06 M of the 1.63 M triangles; the
// game places its own roadside trees). Then two copies, parts that share a material merged (55 draws instead of 155):
//  - near: models/dev-only/buildings/hq/market-el-naija.glb  (dense parts simplified with locked edges, 1024 px)
//  - far:  models/dev-only/buildings/market-el-naija.glb     (also without the small parts: lamps, signs, kiosks; 512 px)
// Edges stay locked: the model is many separate pieces, and unlocked simplification tore the back wall and the car park lines.
// Also measures the solid blocks (roofs above 8 m: the shop rows, whose 6 m arcades stay open; and the pavilion's roof) as
// boxes in model metres, for colliders: models/dev-only/buildings/market-el-naija.json.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, flatten, getBounds, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.argv[2] ?? 'assets/models/buildings/Market El Naija.glb', DIR = 'apps/client/public/models/dev-only/buildings';
const CARS = /^Circle\.0(75|78|87|93)$/, TREES = /^(Palm Tree|Real Tree)/;
const BIG_PARTS = /^(Cube\.00[12]|Plane(\.00[12])?)$/; // shop rows, arcades, ground, pavilion
await Promise.all([MeshoptSimplifier.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const count = (p) => (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;

/** Read the original and leave out the cars and trees (and, for the far copy, every small part). */
async function load(far) {
  const doc = await io.read(SRC), root = doc.getRoot();
  const top = root.listNodes().find((n) => n.getName() === 'RootNode')?.listChildren() ?? [];
  if (!top.length) throw new Error('no RootNode: not the expected model');
  for (const n of top) if (CARS.test(n.getName()) || TREES.test(n.getName()) || (far && !BIG_PARTS.test(n.getName()))) { n.traverse((c) => c !== n && c.dispose()); n.dispose(); }
  await doc.transform(prune(), dequantize(), weld());
  return doc;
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

async function build(file, { far, target, floor, error, px }) {
  const doc = await load(far), root = doc.getRoot();
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives()), sizes = prims.map(count);
  const trisIn = sizes.reduce((a, b) => a + b, 0);
  // small parts stay whole; big ones are capped at a share (found by bisection) that brings the sum to the target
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
  return { file, trisIn: Math.round(trisIn), trisOut: Math.round(trisOut), draws: root.listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0), mb: +(fs.statSync(`${DIR}/${file}`).size / 1e6).toFixed(1), bounds: b };
}

/** Solid blocks: roof faces (facing up) of the shop rows above ROOF_Y, and of the pavilion above PAVILION_Y, on a 1 m grid,
 *  merged into boxes [x0, z0, x1, z1, top] in model metres (x, z of the model; y up, ground at about 0). */
async function measureSolids() {
  const ROOF_Y = 8, PAVILION_Y = 3.5, STEP = 1;
  const doc = await load(false), cells = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    let top = node; while (top.getParentNode() && top.getParentNode().getName() !== 'RootNode') top = top.getParentNode();
    const part = top.getName(), minY = part.startsWith('Plane.002') ? PAVILION_Y : /^Cube\.00[12]/.test(part) ? ROOF_Y : null;
    if (minY == null) continue;
    const M = node.getWorldMatrix(), w = (v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]];
    for (const p of mesh.listPrimitives()) {
      const P = p.getAttribute('POSITION'), I = p.getIndices()?.getArray(); if (!I) continue;
      const v = [], e = [];
      for (let i = 0; i < I.length; i += 3) {
        for (let k = 0; k < 3; k++) { P.getElement(I[i + k], e); v[k] = w(e); }
        const ux = v[1][0] - v[0][0], uy = v[1][1] - v[0][1], uz = v[1][2] - v[0][2], vx = v[2][0] - v[0][0], vy = v[2][1] - v[0][1], vz = v[2][2] - v[0][2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, L = Math.hypot(nx, ny, nz);
        if (L === 0 || Math.abs(ny / L) < 0.7 || Math.min(v[0][1], v[1][1], v[2][1]) < minY) continue;
        const x0 = Math.floor(Math.min(v[0][0], v[1][0], v[2][0]) / STEP), x1 = Math.ceil(Math.max(v[0][0], v[1][0], v[2][0]) / STEP);
        const z0 = Math.floor(Math.min(v[0][2], v[1][2], v[2][2]) / STEP), z1 = Math.ceil(Math.max(v[0][2], v[1][2], v[2][2]) / STEP);
        const top = Math.max(v[0][1], v[1][1], v[2][1]);
        for (let gx = x0; gx < x1; gx++) for (let gz = z0; gz < z1; gz++) {
          const px = (gx + 0.5) * STEP, pz = (gz + 0.5) * STEP;
          const s = (a, b) => (b[0] - a[0]) * (pz - a[2]) - (b[2] - a[2]) * (px - a[0]);
          const d0 = s(v[0], v[1]), d1 = s(v[1], v[2]), d2 = s(v[2], v[0]);
          if ((d0 < 0 || d1 < 0 || d2 < 0) && (d0 > 0 || d1 > 0 || d2 > 0)) continue;
          const key = gx + ',' + gz; cells.set(key, Math.max(cells.get(key) ?? 0, top));
        }
      }
    }
  }
  // greedy boxes: runs along x in each row, grown along z while the next row has the same run
  const keys = [...cells.keys()].map((k) => k.split(',').map(Number)), used = new Set(), boxes = [];
  keys.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [gx, gz] of keys) {
    if (used.has(gx + ',' + gz)) continue;
    let x1 = gx; while (cells.has(x1 + 1 + ',' + gz) && !used.has(x1 + 1 + ',' + gz)) x1++;
    let z1 = gz;
    const rowFree = (z) => { for (let x = gx; x <= x1; x++) if (!cells.has(x + ',' + z) || used.has(x + ',' + z)) return false; return true; };
    while (rowFree(z1 + 1)) z1++;
    let top = 0;
    for (let x = gx; x <= x1; x++) for (let z = gz; z <= z1; z++) { used.add(x + ',' + z); top = Math.max(top, cells.get(x + ',' + z)); }
    boxes.push([gx * STEP, gz * STEP, (x1 + 1) * STEP, (z1 + 1) * STEP, Math.round(top * 10) / 10]);
  }
  return { cells, boxes };
}

const near = await build('hq/market-el-naija.glb', { far: false, target: 60000, floor: 300, error: 0.01, px: 1024 });
const far = await build('market-el-naija.glb', { far: true, target: 40000, floor: 150, error: 0.04, px: 512 });
const { cells, boxes } = await measureSolids();
const r1 = (v) => Math.round(v * 10) / 10;
const data = { note: 'Model metres (x, z; y up). Boxes [x0, z0, x1, z1, top]: the solid blocks, for colliders.', bounds: { min: near.bounds.min.map(r1), max: near.bounds.max.map(r1) }, boxes };
fs.writeFileSync(`${DIR}/market-el-naija.json`, JSON.stringify(data));
if (process.env.MAP) {
  const xs = [...cells.keys()].map((k) => +k.split(',')[0]), zs = [...cells.keys()].map((k) => +k.split(',')[1]);
  for (let z = Math.min(...zs); z <= Math.max(...zs); z += 2) { let s = ''; for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) s += cells.has(x + ',' + z) ? '#' : '.'; console.log(s); }
}
for (const r of [near, far]) console.log(`${r.file}: ${r.trisIn} -> ${r.trisOut} triangles, ${r.draws} draws, ${r.mb} MB`);
console.log(`colliders: ${boxes.length} boxes from ${cells.size} cells; model bounds ${JSON.stringify(data.bounds)}`);
