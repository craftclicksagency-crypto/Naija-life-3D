/**
 * Four mobile levels of detail for a city-fleet vehicle (F08.2-A optimisation pilot, 17 Dec 2026).
 *
 * Usage: node tools/asset-pipeline/build-vehicle-lods.mjs <id> [<id> …]
 *   NAIJA_FLEET_MANIFEST=<copy of cityFleet.json> writes the `lods` record there instead (trial runs).
 *
 * Input: the vehicle's current detailed model (`near` in cityFleet.json, made by rig-city-fleet.mjs from the owner's
 * source). It is already in the game frame (metres, nose +Z, tyres on y = 0) with the wheels as separate pivots, so
 * every level keeps the same origin, wheel hubs and part names. The source upload and the near/far models are only read;
 * the near model stays the one drawn while the car is occupied.
 *
 * Every level is re-baked (tools/asset-pipeline/lod-rebake.mjs): each part welded and simplified as a closed shape
 *   with the vertices that make its extents locked, creased normals, new UVs in one atlas, base colour and
 *   metal/roughness baked from the detailed model (metal/roughness at half the atlas size). No normal map.
 *   LOD 0 (atlas 2048) and LOD 1 (1024) keep the wheels as separate rolling, steering nodes. LOD 2 (512) bakes every
 *   part into one mesh (one draw call). LOD 3 (128; bus 256) is made in two steps (each part to its LOD 2 size, then
 *   the whole car) and is one mesh.
 *   Why re-bake: the owner's Meshy models pack hundreds of UV islands into one atlas, so simplifying while keeping the
 *   seams stops at about a quarter of the triangles and dents panels; crossing the seams tears the texture.
 *   LOD0_METHOD=seams builds a LOD 0 that keeps the original UVs and textures instead (trial; see below).
  * Every level has one material and uses EXT_meshopt_compression, the decoder the game already loads for every vehicle.
 * cityFleet.json gets only a `lods` list for the vehicle; ids, size, wheels, seats and every other field are untouched.
 */
import fs from 'node:fs';
import sharp from 'sharp';
import { compactPrimitive, dequantize, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { io } from './vehicle-lib.mjs';
import { bakePart, bakeSource, bakeSourceMerged, dilate, simplifyArrays, simplifyClosed, triangleWeights, unwrap, voxelShell } from './lod-rebake.mjs';

const PUBLIC = 'apps/client/public';
const MANIFEST = process.env.NAIJA_FLEET_MANIFEST ?? 'apps/client/src/world/vehicles/cityFleet.json';

/** Triangle budgets per level (pilot ranges: 25–40k, 8–20k, 3–8k, 0.5–2k). */
const BUDGETS = {
  default: [36000, 14000, 5500, 1500],
  bus_city: [38000, 15000, 6000, 1800],
  bike_sport: [28000, 10000, 4000, 900],
  bike_city: [28000, 10000, 4000, 900],
};
/** Least triangles a wheel (or a bike's fork and tyre) keeps at each level, so it stays round. */
const PART_FLOOR = [1200, 450, 160, 40];
/**
 * Guard against crushed shapes on LOD 0 and 1 (simplifyArrays, shares of a part's size). Every sound part of the first six
 * vehicles reports 0.051 or less, the crushed ones 0.15–0.40, so 0.06 tells them apart and leaves the sound ones exactly
 * as they were. The stop is about 2 cm on a body (4–5 m) and on a wheel (0.7 m) alike. LOD 2 has no guard (F08.2-B.1).
 */
const CRUSH_LIMIT = { body: { detect: 0.06, stop: 0.004 }, part: { detect: 0.06, stop: 0.02 } };
/** LOD 0 texture sizes (original UVs); LOD 1–3 baked atlas size. */
const LOD0_TEXTURES = { base: 2048, normal: 1024, mr: 1024 };
const ATLAS = { default: [2048, 1024, 512, 128], bus_city: [2048, 1024, 512, 256] };
/** Levels that get a baked normal map, at half their atlas size (F08.2-A.1). Below LOD 1 it is under a pixel. */
const NORMAL_LEVELS = (process.env.NORMAL_LEVELS ?? '0,1').split(',').filter(Boolean).map(Number);
/**
 * LOD 0 is re-baked too by default: on the Security Interceptor the seam-keeping LOD 0 stopped at 48k triangles
 * (over the 40k ceiling) and dented the tailgate and a wheel arch, while the re-baked one met 36k cleanly (comparison
 * 17 Dec 2026, test-results/ui-shots/png/f082/cmp). LOD0_METHOD=seams builds the seam-keeping version instead.
 */
const LOD0_REBAKE = process.env.LOD0_METHOD !== 'seams';
/**
 * Far levels made as a closed voxel shell (lod-rebake.mjs voxelShell), from level `from` on: the bus from LOD 2 (its
 * open window frames tear when simplified), cars at LOD 3. The sport bike gets a fine shell at LOD 3 only (F08.2-A.1,
 * 18 Dec 2026): simplified as open frames to ~900 triangles it fell apart into a skeleton; a 1.5 cm shell stays a solid
 * bike. The city bike gets the same shell (F08.2-B.1, 18 Dec 2026). The Onyx Touring and Sahel Trekker get the car
 * shell from LOD 2: simplified part by part, their LOD 2 stalled at 13,839 and 8,807 triangles (budget 5,500, ceiling
 * 8,000) in the first F08.2-B.1 build; so did the Crimson GT (8,634) in the first F08.2-B.2 build.
 * The City Hatch met its budget part by part but came out crushed (99th percentile 180 mm, its LOD 3 58 mm): shell too.
 */
const SHELL = {
  default: { from: 3, voxel: 0.04, close: 0.15 },
  bus_city: { from: 2, voxel: 0.06, close: 0.55 },
  car_4k: { from: 2, voxel: 0.04, close: 0.15 },
  city_jeep: { from: 2, voxel: 0.04, close: 0.15 },
  sport_gt: { from: 2, voxel: 0.04, close: 0.15 },
  city_car: { from: 2, voxel: 0.04, close: 0.15 },
  bike_sport: { from: 3, voxel: 0.015, close: 0.03 },
  bike_city: { from: 3, voxel: 0.015, close: 0.03 },
};
/** Attribute weights for the LOD 0 simplifier: normal xyz, then uv. */
const WEIGHTS = [0.5, 0.5, 0.5, 1.5, 1.5];

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

const floats = (acc) => {
  const n = acc.getCount(), k = acc.getElementSize(), out = new Float32Array(n * k), el = [];
  for (let i = 0; i < n; i++) { acc.getElement(i, el); out.set(el, i * k); }
  return out;
};

/** The meshes with their world matrices, in scene order. */
function meshNodes(doc) {
  const out = [];
  for (const scene of doc.getRoot().listScenes())
    scene.traverse(node => { if (node.getMesh()) out.push({ node, matrix: new THREE.Matrix4().fromArray(node.getWorldMatrix()) }); });
  return out;
}

const trisOf = (prim) => prim.getIndices().getCount() / 3;

/** Lock the vertices within `fraction` of the part's size from any face of its bounding box (its extents). */
function extremeLock(pos, indices, fraction = 0.01) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[i * 3 + c]); hi[c] = Math.max(hi[c], pos[i * 3 + c]); }
  const eps = [0, 1, 2].map(c => (hi[c] - lo[c]) * fraction);
  const lock = new Uint8Array(pos.length / 3);
  for (const i of indices)
    for (let c = 0; c < 3; c++) if (pos[i * 3 + c] - lo[c] < eps[c] || hi[c] - pos[i * 3 + c] < eps[c]) lock[i] = 1;
  return lock;
}

/** LOD 0: simplify in place, keeping every UV seam and the extents. */
function simplifyKeepingSeams(prim, target) {
  const tris = trisOf(prim);
  if (target >= tris) return tris;
  const pos = floats(prim.getAttribute('POSITION'));
  const nrm = floats(prim.getAttribute('NORMAL'));
  const uv = floats(prim.getAttribute('TEXCOORD_0'));
  const n = pos.length / 3, attrs = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { attrs.set(nrm.subarray(i * 3, i * 3 + 3), i * 5); attrs.set(uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const indices = Uint32Array.from(prim.getIndices().getArray());
  const [out] = MeshoptSimplifier.simplifyWithAttributes(indices, pos, 3, attrs, 5, WEIGHTS, extremeLock(pos, indices), target * 3, 1);
  prim.getIndices().setArray(out);
  compactPrimitive(prim);
  return out.length / 3;
}

/** Split a level's triangle budget between the body and the wheels (each wheel keeps its floor). */
function allocate(prims, budget, floor) {
  const total = prims.reduce((s, p) => s + p.tris, 0);
  const parts = prims.filter(p => p.part), body = prims.filter(p => !p.part);
  for (const p of parts) p.target = Math.min(p.tris, Math.max(floor, Math.round(budget * p.tris / total)));
  const left = budget - parts.reduce((s, p) => s + p.target, 0);
  const bodyTotal = body.reduce((s, p) => s + p.tris, 0);
  for (const p of body) p.target = Math.max(64, Math.round(left * p.tris / bodyTotal));
}

/** Bake every mesh into one primitive in the car's frame (POSITION, NORMAL, TEXCOORD_0). */
function mergeAll(doc) {
  const prims = meshNodes(doc).flatMap(({ node, matrix }) => node.getMesh().listPrimitives().map(prim => ({ prim, matrix })));
  const material = prims[0].prim.getMaterial();
  const P = [], N = [], T = [], index = [];
  let base = 0;
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const { prim, matrix } of prims) {
    nm.getNormalMatrix(matrix);
    const pos = floats(prim.getAttribute('POSITION')), nrm = floats(prim.getAttribute('NORMAL')), uv = floats(prim.getAttribute('TEXCOORD_0'));
    const count = pos.length / 3;
    for (let i = 0; i < count; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(matrix); P.push(v.x, v.y, v.z);
      v.fromArray(nrm, i * 3).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      T.push(uv[i * 2], uv[i * 2 + 1]);
    }
    for (const i of prim.getIndices().getArray()) index.push(i + base);
    base += count;
  }
  const buffer = doc.getRoot().listBuffers()[0];
  const acc = (type, arr) => doc.createAccessor().setType(type).setBuffer(buffer).setArray(arr);
  const merged = doc.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', Uint32Array.from(index)))
    .setAttribute('POSITION', acc('VEC3', Float32Array.from(P))).setAttribute('NORMAL', acc('VEC3', Float32Array.from(N)))
    .setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(T)));
  const scene = doc.getRoot().listScenes()[0];
  for (const child of scene.listChildren()) child.dispose();
  for (const mesh of doc.getRoot().listMeshes()) mesh.dispose();
  scene.addChild(doc.createNode('body').setMesh(doc.createMesh('body').addPrimitive(merged)));
}

async function resizeTexture(tex, size, quality) {
  if (!tex) return;
  const meta = await sharp(Buffer.from(tex.getImage())).metadata();
  if (meta.width <= size && meta.height <= size) return; // already small enough: keep the original bytes
  const out = await sharp(Buffer.from(tex.getImage())).resize(size, size, { kernel: 'lanczos3' }).webp({ quality, effort: 6 }).toBuffer();
  tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
}

const rgba = async (tex) => {
  if (!tex) return null;
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

/** LOD 1–3: weld, simplify, unwrap, bake (see lod-rebake.mjs). */
async function rebake(doc, entry, level, budgets) {
  const material = doc.getRoot().listMaterials()[0];
  const images = { base: await rgba(material.getBaseColorTexture()), mr: await rgba(material.getMetallicRoughnessTexture()), normal: await rgba(material.getNormalTexture()) };
  const size = (ATLAS[entry.id] ?? ATLAS.default)[level];
  let prims = meshNodes(doc).flatMap(({ node, matrix }) => node.getMesh().listPrimitives().map(prim => ({ prim, matrix, tris: trisOf(prim), part: node.getName() !== 'body' })));
  // LOD 3 in two steps: each part first to its LOD 2 size, then the whole car as one shape. Going from the detailed
  // model straight to ~1,500 triangles tore the shape apart (Security Interceptor trial, 17 Dec 2026).
  allocate(prims, budgets[Math.min(level, 2)], PART_FLOOR[Math.min(level, 2)]);
  const shell = SHELL[entry.id] === undefined ? SHELL.default : SHELL[entry.id];
  if (shell && level >= shell.from) {
    const source = bakeSourceMerged(prims);
    const P = [], I = [], v = new THREE.Vector3();
    for (const p of prims) {
      const pos = floats(p.prim.getAttribute('POSITION')), base = P.length / 3;
      for (let i = 0; i < pos.length / 3; i++) { v.fromArray(pos, i * 3).applyMatrix4(p.matrix); P.push(v.x, v.y, v.z); }
      for (const i of p.prim.getIndices().getArray()) I.push(i + base);
    }
    const low = voxelShell(Float32Array.from(P), Uint32Array.from(I), shell, budgets[level]);
    mergeAll(doc);
    const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    prims = [{ prim, source, ...low }];
  } else if (level === 3) {
    const source = bakeSourceMerged(prims);
    const P = [];
    for (const p of prims) {
      const { geometry } = simplifyClosed(p.prim, p.target);
      geometry.applyMatrix4(p.matrix);
      P.push(...geometry.attributes.position.array);
    }
    const pos = Float32Array.from(P);
    const low = simplifyArrays(pos, Uint32Array.from({ length: pos.length / 3 }, (_, i) => i), budgets[3], 0.004);
    mergeAll(doc); // one node, one primitive (replaced below)
    const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
    prims = [{ prim, source, ...low }];
  } else {
    for (const p of prims) {
      p.source = bakeSource(p.prim);
      Object.assign(p, simplifyClosed(p.prim, p.target, 0.01, level < 2 ? CRUSH_LIMIT[p.part ? 'part' : 'body'] : null));
    }
  }
  // texels where the original has them, fewer for surfaces hidden inside the body
  if (process.env.UNIFORM_DENSITY !== '1') for (const p of prims) p.weights = triangleWeights(p, p.source);
  unwrap(prims, size, level === 3 ? 1 : 2);
  const withNormal = NORMAL_LEVELS.includes(level);
  const targets = { base: new Uint8Array(size * size * 4), mr: new Uint8Array(size * size * 4), ...(withNormal ? { normal: new Uint8Array(size * size * 4) } : {}) };
  const covered = new Uint8Array(size * size);
  let missedRays = 0, texels = 0;
  const isShell = !!(shell && level >= shell.from);
  let glassTexels = 0;
  for (const p of prims) {
    const r = bakePart(p, p.source, images, size, targets, covered, isShell ? { glass: { depth: shell.voxel * 2.5 } } : {});
    missedRays += r.misses; texels += r.texels; glassTexels += r.glass;
  }
  dilate([targets.base, targets.mr, ...(withNormal ? [targets.normal] : [])], covered, size, level === 3 ? 4 : 8);
  const buffer = doc.getRoot().listBuffers()[0];
  const acc = (type, arr) => doc.createAccessor().setType(type).setBuffer(buffer).setArray(arr);
  let triangles = 0;
  for (const p of prims) {
    const g = mergeVertices(p.geometry);
    for (const s of p.prim.listSemantics()) p.prim.setAttribute(s, null);
    p.prim.setAttribute('POSITION', acc('VEC3', Float32Array.from(g.attributes.position.array)))
      .setAttribute('NORMAL', acc('VEC3', Float32Array.from(g.attributes.normal.array)))
      .setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(g.attributes.uv.array)))
      .setIndices(acc('SCALAR', Uint32Array.from(g.index.array)));
    triangles += g.index.count / 3;
  }
  const encode = (data, quality) => sharp(Buffer.from(data.buffer), { raw: { width: size, height: size, channels: 4 } }).removeAlpha().webp({ quality, effort: 6 }).toBuffer();
  material.getBaseColorTexture().setImage(new Uint8Array(await encode(targets.base, 90))).setMimeType('image/webp');
  const mr = material.getMetallicRoughnessTexture();
  // metal/roughness is low in detail: half the atlas size (a quarter of its memory)
  if (mr) mr.setImage(new Uint8Array(await sharp(await encode(targets.mr, 100)).resize(size / 2, size / 2, { kernel: 'lanczos3' }).webp({ quality: 90, effort: 6 }).toBuffer())).setMimeType('image/webp');
  if (withNormal && material.getNormalTexture()) {
    // WebP q92: near-lossless measured closer to the original (mean pixel difference 0.76 vs 0.83 on the police side view) but
    // 2.3× the bytes (1,070 KB vs 467 KB at 1024²); q92 keeps ~70% of the improvement over no normal map (F08.2-A.1 report)
    const nrm = await sharp(Buffer.from(targets.normal.buffer), { raw: { width: size, height: size, channels: 4 } }).removeAlpha().resize(size / 2, size / 2, { kernel: 'lanczos3' }).webp({ quality: Number(process.env.NORMAL_QUALITY ?? 92), effort: 6, smartSubsample: true }).toBuffer();
    material.getNormalTexture().setImage(new Uint8Array(nrm)).setMimeType('image/webp');
    material.setNormalScale(1);
  } else material.setNormalTexture(null);
  if (level === 2 && !(shell && level >= shell.from)) mergeAll(doc);
  return { triangles, texels, missedRays, glassTexels };
}

function bounds(doc) {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (const { node, matrix } of meshNodes(doc))
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = floats(prim.getAttribute('POSITION'));
      for (const i of prim.getIndices().getArray()) box.expandByPoint(v.fromArray(pos, i * 3).applyMatrix4(matrix));
    }
  return box;
}

async function buildLevel(entry, level) {
  const doc = await io.read(PUBLIC + entry.near.file);
  await doc.transform(dequantize());
  const before = bounds(doc);
  const budgets = BUDGETS[entry.id] ?? BUDGETS.default;
  let triangles, extra = {};
  if (level === 0 && !LOD0_REBAKE) {
    const prims = meshNodes(doc).flatMap(({ node }) => node.getMesh().listPrimitives().map(prim => ({ prim, tris: trisOf(prim), part: node.getName() !== 'body' })));
    allocate(prims, budgets[0], PART_FLOOR[0]);
    triangles = prims.reduce((s, p) => s + simplifyKeepingSeams(p.prim, p.target), 0);
    if (triangles > budgets[0] * 1.03) extra.seamLimited = true;
    const m = doc.getRoot().listMaterials()[0];
    await resizeTexture(m.getBaseColorTexture(), LOD0_TEXTURES.base, 90);
    await resizeTexture(m.getNormalTexture(), LOD0_TEXTURES.normal, 92);
    await resizeTexture(m.getMetallicRoughnessTexture(), LOD0_TEXTURES.mr, 90);
  } else {
    const r = await rebake(doc, entry, level, budgets);
    triangles = r.triangles;
    extra = { texels: r.texels, missedRays: r.missedRays, ...(r.glassTexels ? { glassTexels: r.glassTexels } : {}) };
  }
  const after = bounds(doc);
  await doc.transform(prune({ keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = `/models/vehicles/collection/${entry.id}_lod${level}${process.env.LOD_SUFFIX ?? ''}.glb`;
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(PUBLIC + file + '.tmp', glb);
  fs.renameSync(PUBLIC + file + '.tmp', PUBLIC + file);
  const drawCalls = doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0);
  const textures = await Promise.all(doc.getRoot().listTextures().map(async t => (await sharp(Buffer.from(t.getImage())).metadata()).width));
  const extentDelta = Math.max(...[0, 1, 2].flatMap(i => [Math.abs(before.min.getComponent(i) - after.min.getComponent(i)), Math.abs(before.max.getComponent(i) - after.max.getComponent(i))]));
  return {
    file, MB: +(glb.byteLength / 1e6).toFixed(5), triangles: Math.round(triangles), budget: budgets[level], drawCalls,
    textures, normalMap: doc.getRoot().listMaterials().some(m => m.getNormalTexture()), method: level === 0 && !LOD0_REBAKE ? 'original UVs, seams kept' : (SHELL[entry.id] === undefined ? SHELL.default : SHELL[entry.id]) && level >= (SHELL[entry.id] ?? SHELL.default).from ? 'voxel shell, re-baked' : 're-baked atlas', extentDeltaMetres: +extentDelta.toFixed(4), ...extra,
  };
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const ids = process.argv.slice(2);
if (!ids.length) throw new Error('Name the vehicles: node tools/asset-pipeline/build-vehicle-lods.mjs <id> …');
for (const id of ids) if (!manifest[id]) throw new Error('Unknown vehicle ' + id);
const measured = (e) => JSON.stringify({ size: e.size, wheels: e.wheels, wheelBase: e.wheelBase, track: e.track, near: e.near, far: e.far });
for (const id of ids) {
  const entry = manifest[id];
  const keep = measured(entry);
  const lods = [];
  const levels = process.env.LEVELS ? process.env.LEVELS.split(",").map(Number) : [0, 1, 2, 3];
  for (const level of levels) {
    const r = await buildLevel(entry, level);
    lods.push(r);
    console.log(`${id} lod${level}: ${r.triangles} tris (budget ${r.budget}${r.seamLimited ? ', limited by UV seams' : ''}), ${r.drawCalls} draw call(s), textures ${JSON.stringify(r.textures)}, ${r.MB.toFixed(2)} MB, extents moved ${r.extentDeltaMetres} m` +
      (r.missedRays !== undefined ? `, ${r.missedRays}/${r.texels} texels by closest point` : ''));
  }
  if (process.env.LOD_SUFFIX) continue; // trial build: no manifest record
  // re-read so a concurrent edit of another vehicle is not lost; change only this entry's `lods`
  const fresh = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  if (measured(fresh[id]) !== keep) throw new Error(id + ': the measured fields changed while building; nothing written');
  // LEVELS=1 rebuilds only that level: the other levels keep their files and records
  if (levels.length !== 4 && fresh[id].lods?.length !== 4) throw new Error(id + ': build all four levels first');
  fresh[id].lods = levels.length === 4 ? lods : fresh[id].lods.map((l, i) => lods[levels.indexOf(i)] ?? l);
  const tmp = `${MANIFEST}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(fresh, null, 2) + '\n');
  fs.renameSync(tmp, MANIFEST);
}
