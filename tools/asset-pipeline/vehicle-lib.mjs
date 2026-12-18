/**
 * Shared vehicle processing (tools/asset-pipeline/optimize-vehicles.mjs, build-fleet.mjs): loading and
 * normalising a source GLB (metres, nose +Z, up +Y, centred, tyres on y = 0), far-model vertex-colour
 * baking, normals, texture shrinking and budgeted simplification. Source files are only read.
 */
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMaterialsTransmission } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, getBounds, join, meshopt, metalRough, prune, quantize, simplify, transformMesh, weld } from '@gltf-transform/functions';
import draco3d from 'draco3d';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..');
export const SRC = path.join(ROOT, 'assets/source/vehicles');

export const INTERIOR = /(^|[^a-z])(int\d*|interior|seat|leather|carpet|dash|stea|steer|gauge|pedal|eng|engine|wood|cloth|stitch|seatbelt|speaker|radiator|odometer|key|lamps|ceiling|frittes|pent|asr|screens|reflector|rubber|arrow|caliper|calliper|disk|brake|exhaust|chassis_under)(_|[^a-z]|$)/i;

export const io = new NodeIO()
  .setLogger(new Logger(Logger.Verbosity.WARN))
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

export const countTris = (doc) => {
  let n = 0;
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) {
      if (p.getMode() !== 4) continue;
      const idx = p.getIndices();
      n += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3;
    }
  return Math.round(n);
};
export const countPrims = (doc) => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0);

/** Loads a source, strips strays and skins, and bakes a normalising transform into the geometry. */
export async function loadNormalised(cfg) {
  const doc = await io.read(cfg.srcPath ?? path.join(SRC, cfg.src));
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];

  // Keep only the requested root variants (e.g. the sedan of a sedan+wagon file).
  if (cfg.keepRoots) for (const n of scene.listChildren()) if (!cfg.keepRoots.includes(n.getName())) n.dispose();
  if (cfg.remove) for (const n of root.listNodes()) if (cfg.remove.includes(n.getName())) n.dispose();

  // Static vehicles: drop skinning (rest pose = what getBounds/node transforms show).
  for (const n of root.listNodes()) if (n.getSkin()) n.setSkin(null);
  for (const s of root.listSkins()) s.dispose();
  // and its animations (the 2016 Rolls-Royce Dawn's door and roof clips): the parts they moved are rebuilt, and the
  // keyframes would only weigh down every detail level
  // (samplers and channels first: a disposed animation leaves them, and their keyframe accessors, behind)
  for (const a of root.listAnimations()) {
    for (const c of a.listChannels()) c.dispose();
    for (const s of a.listSamplers()) { s.getInput()?.dispose(); s.getOutput()?.dispose(); s.dispose(); }
    a.dispose();
  }
  for (const m of root.listMeshes())
    for (const p of m.listPrimitives()) for (const sem of p.listSemantics()) if (/^(JOINTS|WEIGHTS)_/.test(sem)) p.setAttribute(sem, null);

  // Meshes referenced by several nodes are cloned so baking per node is safe.
  const users = new Map();
  for (const n of root.listNodes()) if (n.getMesh()) users.set(n.getMesh(), (users.get(n.getMesh()) ?? 0) + 1);
  const seen = new Set();
  for (const n of root.listNodes()) {
    const m = n.getMesh();
    if (!m || users.get(m) < 2) continue;
    if (seen.has(m)) n.setMesh(m.clone());
    else seen.add(m);
  }

  // Half-modelled sources (a mirror modifier not applied before export): every part lying wholly on the +x side
  // gets a mirrored copy across x = 0 (source space). transformMesh reverses the winding (and tangent handedness)
  // of a mirroring matrix itself, so the copy faces outward.
  if (cfg.mirrorX) {
    const halves = [];
    scene.traverse((n) => { if (n.getMesh() && getBounds(n).min[0] > -0.03) halves.push(n); });
    for (const n of halves) {
      const mesh = doc.createMesh(n.getMesh().getName() + '_mirror');
      for (const p of n.getMesh().listPrimitives()) {
        if (p.getMode() !== 4) continue;
        // own accessors: the mirror must not move the original half
        const q = doc.createPrimitive().setMode(4).setMaterial(p.getMaterial());
        for (const sem of p.listSemantics()) q.setAttribute(sem, p.getAttribute(sem).clone());
        if (p.getIndices()) q.setIndices(p.getIndices().clone());
        mesh.addPrimitive(q);
      }
      const W = n.getWorldMatrix();
      transformMesh(mesh, [-W[0], W[1], W[2], W[3], -W[4], W[5], W[6], W[7], -W[8], W[9], W[10], W[11], -W[12], W[13], W[14], W[15]]);
      scene.addChild(doc.createNode(n.getName() + '_mirror').setMesh(mesh));
    }
  }

  // Normalising matrix N = T · Ryaw · S (nose → +Z, real length, centred, tyres on y = 0),
  // composed with each mesh node's original world matrix and baked into the vertices.
  const b0 = getBounds(scene);
  const size0 = b0.max.map((v, i) => v - b0.min[i]);
  const lengthAxis = cfg.front[1] === 'x' ? 0 : 2;
  const scale = cfg.length ? cfg.length / size0[lengthAxis] : 1;
  const yaw = { '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2 }[cfg.front];
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  // Column-major R·S (rotation about +Y).
  const RS = [c * scale, 0, -sn * scale, 0, 0, scale, 0, 0, sn * scale, 0, c * scale, 0, 0, 0, 0, 1];
  const apply = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
  const corners = [];
  for (const x of [b0.min[0], b0.max[0]]) for (const y of [b0.min[1], b0.max[1]]) for (const z of [b0.min[2], b0.max[2]]) corners.push(apply(RS, [x, y, z]));
  const lo = [0, 1, 2].map((k) => Math.min(...corners.map((p) => p[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...corners.map((p) => p[k])));
  const N = RS.slice();
  N[12] = -(lo[0] + hi[0]) / 2;
  N[13] = -lo[1];
  N[14] = -(lo[2] + hi[2]) / 2;
  const mul = (a, b) => {
    const o = new Array(16).fill(0);
    for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) o[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k];
    return o;
  };
  const meshNodes = [];
  scene.traverse((n) => {
    if (!n.getMesh()) return;
    // Keep the ancestor path in the name (interior parts are often grouped, e.g. "int1/Object_218").
    const path = [];
    for (let p = n.getParentNode(); p; p = p.getParentNode()) path.unshift(p.getName());
    n.setName([...path, n.getName()].join('/'));
    meshNodes.push([n, mul(N, n.getWorldMatrix())]);
  });
  for (const [n, world] of meshNodes) {
    transformMesh(n.getMesh(), world);
    n.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    n.detach?.();
    const parent = n.getParentNode();
    if (parent) parent.removeChild(n);
    for (const sc of root.listScenes()) sc.removeChild(n);
    scene.addChild(n);
  }
  // Everything else in the scene graph is now empty structure.
  for (const n of scene.listChildren()) if (!n.getMesh()) n.dispose();
  // A determinant < 0 (mirroring) would flip winding; none of the sources needs it.

  // Triangles only: SketchUp-style edge outlines (LINES/POINTS) would draw as 1 px wireframe.
  let dropped = 0;
  for (const m of root.listMeshes())
    for (const p of m.listPrimitives())
      if (p.getMode() !== 4) {
        p.dispose();
        dropped++;
      }

  // Materials three.js can render, and mobile-friendly glass.
  await doc.transform(metalRough());
  const notes = dropped ? [`dropped ${dropped} line/point primitives (edge outlines)`] : [];
  for (const mat of root.listMaterials()) {
    const tr = mat.getExtension('KHR_materials_transmission');
    if (tr) {
      const c = mat.getBaseColorFactor();
      mat.setBaseColorFactor([c[0], c[1], c[2], Math.min(c[3], 0.35)]).setAlphaMode('BLEND');
      mat.setExtension('KHR_materials_transmission', null);
      notes.push(`transmission→blend: ${mat.getName()}`);
    }
  }
  root.listExtensionsUsed().find((e) => e.extensionName === 'KHR_materials_transmission')?.dispose();
  return { doc, scale, notes };
}

/**
 * Far models: every vertex gets its material's colour (factor × the texture sampled at the
 * vertex's UV) as a vertex colour, then all of them share one opaque material, so a distant car is a
 * single draw call (instanced per vehicle type at runtime). Glass becomes dark tint.
 */
/** Part colours for far models, applied after simplification (see finishFar). */
const partColour = new Map();

export async function bakeToVertexColours(doc) {
  const root = doc.getRoot();
  const decoded = new Map();
  const toLinear = (v) => Math.pow(v / 255, 2.2);
  const decode = async (tex) => {
    if (!decoded.has(tex)) {
      const { data, info } = await sharp(Buffer.from(tex.getImage())).resize(256, 256, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      decoded.set(tex, { data, w: info.width, h: info.height });
    }
    return decoded.get(tex);
  };
  const farMat = doc.createMaterial('far_body').setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0.25).setRoughnessFactor(0.45).setDoubleSided(true);
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const f = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
      const glass = mat?.getAlphaMode() === 'BLEND' || /glass|window/i.test(mat?.getName() ?? '');
      const n = prim.getAttribute('POSITION').getCount();
      const tex = mat?.getBaseColorTexture();
      const uv = prim.getAttribute('TEXCOORD_0');
      const img = tex && uv ? await decode(tex) : null;
      // One colour per part: the texture sampled at its vertices and averaged (atlas-aware).
      let r = 0, g = 0, b = 0;
      const el = [0, 0];
      const step = Math.max(1, Math.floor(n / 4000));
      let samples = 0;
      for (let i = 0; i < n; i += step, samples++) {
        if (!img) continue;
        uv.getElement(i, el);
        const x = ((Math.floor((el[0] - Math.floor(el[0])) * img.w) % img.w) + img.w) % img.w;
        const y = ((Math.floor((el[1] - Math.floor(el[1])) * img.h) % img.h) + img.h) % img.h;
        const o = (y * img.w + x) * 3;
        r += toLinear(img.data[o]);
        g += toLinear(img.data[o + 1]);
        b += toLinear(img.data[o + 2]);
      }
      let rgb = img ? [(f[0] * r) / samples, (f[1] * g) / samples, (f[2] * b) / samples] : [f[0], f[1], f[2]];
      if (glass) rgb = [rgb[0] * 0.15 + 0.012, rgb[1] * 0.15 + 0.014, rgb[2] * 0.15 + 0.018]; // dark tint
      partColour.set(prim, rgb);
      // Position only from here on: parts weld into closed surfaces and simplify cleanly.
      for (const sem of prim.listSemantics()) if (sem !== 'POSITION') prim.setAttribute(sem, null);
      prim.setMaterial(farMat);
    }
  // Nothing else is referenced any more; drop it explicitly (prune keeps some texture types).
  for (const m of root.listMaterials()) if (m !== farMat) m.dispose();
  for (const t of root.listTextures()) t.dispose();
  for (const e of root.listExtensionsUsed()) if (/clearcoat|specular|transmission|emissive_strength/.test(e.extensionName)) e.dispose();
}

/** Recomputes area-weighted vertex normals (vertices split at creases keep their creases). */
export function recomputeNormals(doc, prim) {
  const pos = prim.getAttribute('POSITION');
  const idx = prim.getIndices();
  if (!idx || !prim.getAttribute('NORMAL')) return;
  const n = pos.getCount();
  const nrm = new Float32Array(n * 3);
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  const ia = idx.getArray();
  for (let t = 0; t < ia.length; t += 3) {
    const i0 = ia[t], i1 = ia[t + 1], i2 = ia[t + 2];
    pos.getElement(i0, a); pos.getElement(i1, b); pos.getElement(i2, c);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [i0, i1, i2]) { nrm[i * 3] += nx; nrm[i * 3 + 1] += ny; nrm[i * 3 + 2] += nz; }
  }
  const old = prim.getAttribute('NORMAL');
  const el = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    if (l > 1e-12) { nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
    else { old.getElement(i, el); nrm.set(el, i * 3); }
  }
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(doc.getRoot().listBuffers()[0]));
}

/** Far models after simplification: smooth normals and the part colours as COLOR_0. */
export function finishFar(doc) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      const n = pos.getCount();
      const nrm = new Float32Array(n * 3);
      const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
      const ia = idx ? idx.getArray() : null;
      const tri = ia ? ia.length : n;
      for (let t = 0; t < tri; t += 3) {
        const i0 = ia ? ia[t] : t, i1 = ia ? ia[t + 1] : t + 1, i2 = ia ? ia[t + 2] : t + 2;
        pos.getElement(i0, a); pos.getElement(i1, b); pos.getElement(i2, c);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // area-weighted
        for (const i of [i0, i1, i2]) { nrm[i * 3] += nx; nrm[i * 3 + 1] += ny; nrm[i * 3 + 2] += nz; }
      }
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
        nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
      }
      const rgb = partColour.get(prim) ?? [0.5, 0.5, 0.5];
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set(rgb, i * 3);
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(buffer));
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(col).setBuffer(buffer));
    }
}

/** Resizes and re-encodes every texture to WebP (lossless for normal/packed data). */
export async function shrinkTextures(doc, maxSize) {
  const root = doc.getRoot();
  const slot = new Map();
  for (const m of root.listMaterials()) {
    if (m.getNormalTexture()) slot.set(m.getNormalTexture(), 'normal');
    if (m.getMetallicRoughnessTexture()) slot.set(m.getMetallicRoughnessTexture(), 'mr');
    if (m.getOcclusionTexture()) slot.set(m.getOcclusionTexture(), 'mr');
  }
  for (const tex of root.listTextures()) {
    const input = Buffer.from(tex.getImage());
    const meta = await sharp(input).metadata();
    const w = Math.min(maxSize, meta.width ?? maxSize);
    const h = Math.max(1, Math.round(((meta.height ?? w) * w) / (meta.width ?? w)));
    // Packed metal/rough/occlusion data stays lossless; colour and normal maps use high-quality lossy WebP.
    const lossless = slot.get(tex) === 'mr';
    const out = await sharp(input).resize(w, h, { kernel: 'lanczos3' }).webp(lossless ? { lossless: true, effort: 5 } : { quality: 85, effort: 5 }).toBuffer();
    tex.setImage(new Uint8Array(out)).setMimeType('image/webp');
    if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.\w+$/, '.webp'));
  }
  if (root.listTextures().length) doc.createExtension(EXTTextureWebP).setRequired(true);
}

/** Rewrites a primitive's indices with every vertex snapped to a grid cell's first vertex. */
export function clusterIndices(prim, srcIdx, cell) {
  const pos = prim.getAttribute('POSITION');
  const rep = new Int32Array(pos.getCount());
  const cells = new Map();
  const el = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, el);
    const key = `${Math.floor(el[0] / cell)},${Math.floor(el[1] / cell)},${Math.floor(el[2] / cell)}`;
    let r = cells.get(key);
    if (r === undefined) cells.set(key, (r = i));
    rep[i] = r;
  }
  const out = [];
  const seen = new Set();
  for (let t = 0; t < srcIdx.length; t += 3) {
    const a = rep[srcIdx[t]], b = rep[srcIdx[t + 1]], c = rep[srcIdx[t + 2]];
    if (a === b || b === c || a === c) continue;
    const k = [a, b, c].sort((x, y) => x - y).join(',');
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(a, b, c);
  }
  prim.getIndices().setArray(pos.getCount() > 65535 ? new Uint32Array(out) : new Uint16Array(out));
}

/**
 * Simplifies until the triangle budget is met. The allowed error (relative to each
 * mesh's size) grows only as needed: small for near models, larger for far ones.
 */
/** Painted body panels: glossy, so simplification artefacts show; near models leave them intact. */
export const PAINT = /paint|carpaint|^body|colored|maincolor|secon[ad]+ry|car_paint/i;

/** Simplifies the given primitives directly with meshoptimizer (borders locked). */
export function simplifyPrims(prims, ratio, error) {
  for (const prim of prims) {
    const idx = prim.getIndices();
    const pos = prim.getAttribute('POSITION');
    if (!idx || prim.getMode() !== 4 || idx.getCount() < 300) continue;
    const positions = new Float32Array(pos.getCount() * 3);
    const el = [0, 0, 0];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, el);
      positions.set(el, i * 3);
    }
    const target = Math.max(3, Math.floor((idx.getCount() * ratio) / 3) * 3);
    const [out] = MeshoptSimplifier.simplify(new Uint32Array(idx.getArray()), positions, 3, target, error, ['LockBorder']);
    if (out.length >= idx.getCount()) continue;
    idx.setArray(pos.getCount() > 65535 ? new Uint32Array(out) : new Uint16Array(out));
    compactPrimitive(prim);
  }
}

export async function simplifyTo(doc, budget, lod) {
  const before = countTris(doc);
  if (before <= budget) return { before, after: before };
  if (lod === 'near') {
    // Keep painted panels; simplify everything else (tyres, rims, chrome, interior) to fit.
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
    const paint = prims.filter((p) => PAINT.test(p.getMaterial()?.getName() ?? ''));
    const rest = prims.filter((p) => !paint.includes(p));
    const triOf = (list) => list.reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    for (const error of [0.0005, 0.001, 0.002, 0.004, 0.008]) {
      const room = budget - triOf(paint);
      const cur = triOf(rest);
      if (cur <= Math.max(room, 0) * 1.05) break;
      simplifyPrims(rest, Math.max(0.02, Math.max(room, budget * 0.25) / cur), error);
    }
    // Still over: simplify paint gently too, then rebuild its normals from the new surface
    // (stale normals on collapsed vertices are what makes glossy paint look crumpled).
    if (countTris(doc) > budget * 1.1) {
      const target = Math.max(budget * 0.6, budget - triOf(rest));
      for (const error of [0.0005, 0.001, 0.002]) {
        const cur = triOf(paint);
        if (cur <= target * 1.05) break;
        simplifyPrims(paint, Math.max(0.15, target / cur), error);
      }
      for (const p of paint) recomputeNormals(doc, p);
    }
    return { before, after: countTris(doc) };
  }
  const errors = lod === 'near' ? [0.0005, 0.001, 0.002, 0.004] : [0.002, 0.004, 0.008, 0.016, 0.03, 0.06, 0.12];
  for (const error of errors) {
    const cur = countTris(doc);
    if (cur <= budget * 1.05) break;
    // Near models keep open panel borders locked (no cracks or folded panels); far ones may collapse them.
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.max(0.005, budget / cur), error, lockBorder: lod === 'near' }));
  }
  // Far models only: UV/normal seams can stop topology-preserving simplification, so fall
  // back to vertex clustering (snap to a grid, drop collapsed triangles). It ignores
  // topology, which is fine at distance; attributes and textures are kept.
  if (lod === 'far' && countTris(doc) > budget * 1.5) {
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => p.getIndices() && p.getMode() === 4);
    const original = new Map(prims.map((p) => [p, p.getIndices().getArray().slice()]));
    for (const cell of [0.02, 0.03, 0.045, 0.065, 0.09, 0.12, 0.16]) {
      for (const p of prims) clusterIndices(p, original.get(p), cell);
      if (countTris(doc) <= budget * 1.5) break;
    }
    for (const p of prims) {
      if (p.getIndices().getCount() === 0) p.dispose();
      else compactPrimitive(p);
    }
    for (const m of doc.getRoot().listMeshes()) if (!m.listPrimitives().length) m.dispose();
  }
  return { before, after: countTris(doc) };
}

