/**
 * Builds the approved vehicle collection (fleet-config.mjs) for play:
 *   apps/client/public/models/fleet/<id>.glb      near: body + interior, four wheel nodes (pivot at the hub)
 *                                                 and a steering-wheel node (pivot on its column) when found
 *   apps/client/public/models/fleet/<id>_far.glb  far: exterior only, one material (vertex colours)
 *   apps/client/src/world/vehicles/fleetManifest.json  measured specs per car (registry input)
 *
 * Sources (assets/source/vehicles, byte-identical to the user's E:\NAIJA LIFE\3D CARS files; checked by
 * SHA-256) are only read. Every car is normalised (metres, nose +Z, up +Y, tyres on y = 0), centred on
 * its wheel midline, split into parts by vehicle-detect.mjs, simplified to its triangle budget, and its
 * textures resized (≤ 1024 px WebP). Usage: node tools/asset-pipeline/build-fleet.mjs [id ...]
 *
 * With --uploaded: the owner's uploaded cars (uploaded-cars-config.mjs) instead, built the same way into
 * apps/client/public/models/vehicles/collection/<id>_near|_mid|_far.glb and world/vehicles/uploadedFleet.json.
 */
import { dedup, getBounds, join, meshopt, prune, quantize, transformMesh, weld, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { FLEET } from './fleet-config.mjs';
import { UPLOADED } from './uploaded-cars-config.mjs';
import { detectParts } from './vehicle-detect.mjs';
import { INTERIOR, PAINT, SRC, bakeToVertexColours, clusterIndices, countPrims, countTris, finishFar, io, loadNormalised, recomputeNormals, shrinkTextures, simplifyTo } from './vehicle-lib.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..');
const UPLOADS = process.argv.includes('--uploaded');
const CARS = UPLOADS ? UPLOADED : FLEET;
const URL_DIR = UPLOADS ? '/models/vehicles/collection' : '/models/fleet';
const OUT = path.join(ROOT, 'apps/client/public', URL_DIR);
const MANIFEST = path.join(ROOT, 'apps/client/src/world/vehicles', UPLOADS ? 'uploadedFleet.json' : 'fleetManifest.json');
/** Near file name: the collection folder's convention (<id>_near) for uploads, the fleet's (<id>) otherwise. */
const NEAR_SUFFIX = UPLOADS ? '_near' : '';
/** Triangle budget per wheel (round enough up close; four of them fit the near budget). */
const WHEEL_TRIS = 2800;
/** Mid detail (exterior only, 12–60 m): triangle budget per car. */
const MID_TRIS = 16000;
const PART_NAMES = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR', 'steering_wheel'];

const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** A copy of `prim` holding only the triangles whose label is `label` (own accessors, unused vertices dropped). */
function subPrim(doc, prim, labels, label) {
  const idx = prim.getIndices();
  const src = idx ? idx.getArray() : Uint32Array.from({ length: prim.getAttribute('POSITION').getCount() }, (_, i) => i);
  const keep = [];
  for (let t = 0; t < labels.length; t++) if (labels[t] === label) keep.push(src[t * 3], src[t * 3 + 1], src[t * 3 + 2]);
  if (!keep.length) return null;
  const np = doc.createPrimitive().setMode(4).setMaterial(prim.getMaterial());
  const buffer = doc.getRoot().listBuffers()[0];
  for (const sem of prim.listSemantics()) np.setAttribute(sem, prim.getAttribute(sem).clone());
  const n = prim.getAttribute('POSITION').getCount();
  np.setIndices(doc.createAccessor().setType('SCALAR').setArray(n > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep)).setBuffer(buffer));
  compactPrimitive(np);
  return np;
}

/** Splits a normalised car into body / wheels / steering wheel nodes; returns the measured parts (car frame). */
function splitParts(doc, cfg = {}) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const det = detectParts(doc, { steering: cfg.steeringAt ? false : undefined });
  if (det.wheels.length !== 4) throw new Error(`found ${det.wheels.length} wheels, expected 4`);
  // centre on the wheels' midline (side mirrors and trim skew the bounding box)
  const midX = det.wheels.reduce((s, w) => s + w.hub[0], 0) / 4;
  const meshes = { body: doc.createMesh('body') };
  PART_NAMES.forEach((n) => (meshes[n] = doc.createMesh(n)));
  const oldNodes = [];
  scene.traverse((node) => { if (node.getMesh()) oldNodes.push(node); });
  for (const node of oldNodes) {
    for (const prim of node.getMesh().listPrimitives()) {
      const labels = det.assign.get(prim);
      if (!labels) continue; // non-triangle primitive (already removed by loadNormalised)
      for (const [label, name] of [[-1, 'body'], [0, 'wheel_FL'], [1, 'wheel_FR'], [2, 'wheel_RL'], [3, 'wheel_RR'], [4, 'steering_wheel']]) {
        const np = subPrim(doc, prim, labels, label);
        if (np) meshes[name].addPrimitive(np);
      }
    }
  }
  for (const node of oldNodes) node.dispose();
  for (const m of root.listMeshes()) if (!Object.values(meshes).includes(m)) m.dispose();
  // body at the car origin; each part's geometry around its own pivot, the node placed at the pivot
  transformMesh(meshes.body, translate(-midX, 0, 0));
  scene.addChild(doc.createNode('body').setMesh(meshes.body));
  const wheels = det.wheels.map((w, i) => {
    const hub = [w.hub[0] - midX, w.hub[1], w.hub[2]];
    const name = PART_NAMES[i];
    transformMesh(meshes[name], translate(-w.hub[0], -w.hub[1], -w.hub[2]));
    scene.addChild(doc.createNode(name).setMesh(meshes[name]).setTranslation(hub));
    return { id: w.id, hub, radius: w.radius, width: w.width };
  });
  let steering = null;
  if (det.steering && meshes.steering_wheel.listPrimitives().length) {
    const c = det.steering.centre;
    transformMesh(meshes.steering_wheel, translate(-c[0], -c[1], -c[2]));
    scene.addChild(doc.createNode('steering_wheel').setMesh(meshes.steering_wheel).setTranslation([c[0] - midX, c[1], c[2]]));
    steering = { centre: [c[0] - midX, c[1], c[2]], axis: det.steering.axis, radius: det.steering.radius, side: det.steering.side };
  } else meshes.steering_wheel.dispose();
  // hand-measured (cfg.steeringAt, normalised frame before the wheel-midline centring): a wheel fused to the
  // dashboard stays part of the body (it does not turn), but the driver sits behind it with hands on its rim
  if (cfg.steeringAt) {
    const { centre: c, axis, radius } = cfg.steeringAt;
    steering = { centre: [c[0] - midX, c[1], c[2]], axis, radius, side: Math.sign(c[0]), measured: 'by hand' };
  }
  return { wheels, steering, midX, report: det.report };
}

/**
 * Far detail drops interior parts by name, but a wheel's parts may carry such a name too (a tyre material called
 * "Rubber tire", a brake caliper): of a primitive about to be dropped, keep the triangles inside a measured wheel
 * (its tyre cylinder, plus discs inboard); dispose of it if none remain.
 */
function keepWheelTriangles(doc, prim, wheels) {
  const idx = prim.getIndices(), pos = prim.getAttribute('POSITION');
  if (!idx || !pos) { prim.dispose(); return; }
  const src = idx.getArray(), keep = [], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  for (let t = 0; t < src.length; t += 3) {
    pos.getElement(src[t], a); pos.getElement(src[t + 1], b); pos.getElement(src[t + 2], c);
    const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3, z = (a[2] + b[2] + c[2]) / 3;
    if (wheels.some((w) => Math.abs(x - w.hub[0]) < w.width / 2 + 0.12 && Math.hypot(y - w.hub[1], z - w.hub[2]) < w.radius * 1.08)) keep.push(src[t], src[t + 1], src[t + 2]);
  }
  if (!keep.length) { prim.dispose(); return; }
  idx.setArray(pos.getCount() > 65535 ? Uint32Array.from(keep) : Uint16Array.from(keep));
  compactPrimitive(prim);
}

/** Near detail keeps textured borders locked; mid detail lets meshoptimizer collapse along UV seams. */
const LOCK_TEXTURED = { on: true };
const triOf = (prims) => prims.reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);

/**
 * meshoptimizer on a set of primitives toward `target` triangles; borders free unless `lock`. Textured
 * parts always keep their borders: UV seams are borders, and collapsing across one maps triangles onto the
 * wrong part of a texture atlas (dark patches).
 */
function reduce(prims, target, errors, lock, lockTextured = LOCK_TEXTURED.on) {
  for (const error of errors) {
    const cur = triOf(prims);
    if (cur <= target * 1.05) return;
    for (const prim of prims) {
      const idx = prim.getIndices();
      if (!idx || idx.getCount() < 60) continue;
      const pos = prim.getAttribute('POSITION');
      const P = new Float32Array(pos.getCount() * 3);
      const el = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, el); P.set(el, i * 3); }
      const want = Math.max(3, Math.floor((idx.getCount() * Math.max(0.01, target / cur)) / 3) * 3);
      const textured = !!(prim.getMaterial()?.getBaseColorTexture() || prim.getMaterial()?.getNormalTexture());
      const [o] = MeshoptSimplifier.simplify(new Uint32Array(idx.getArray()), P, 3, want, error, lock || (textured && lockTextured) ? ['LockBorder'] : []);
      if (o.length < idx.getCount() && o.length >= 3) { idx.setArray(pos.getCount() > 65535 ? new Uint32Array(o) : new Uint16Array(o)); compactPrimitive(prim); }
    }
  }
}
/** Last resort for small parts (wheels, interior): snap vertices to a grid of growing cell size. */
function cluster(prims, target, cells) {
  // untextured parts only (snapping would scramble texture coordinates)
  const orig = new Map(prims.filter((p) => p.getIndices() && !p.getMaterial()?.getBaseColorTexture() && !p.getMaterial()?.getNormalTexture()).map((p) => [p, p.getIndices().getArray().slice()]));
  for (const cell of cells) {
    if (triOf(prims) <= target * 1.05) break;
    for (const [p, src] of orig) clusterIndices(p, src, cell);
  }
  for (const p of orig.keys()) if (p.getIndices().getCount() === 0) p.dispose(); else compactPrimitive(p);
}

/**
 * Near-model triangle budget, without visible damage: wheels first (their own budget, borders free;
 * vertex clustering only for extreme sources, e.g. 90k-triangle tyres), then the body: non-paint parts
 * (borders locked, then free at small errors), painted panels gently with borders locked, and clustering
 * for interior parts only. Rebuilt normals only on reduced painted panels. A car may end above its target
 * rather than look broken.
 */
function fitBudget(doc, o) {
  const root = doc.getRoot();
  const nodes = root.listNodes().filter((n) => n.getMesh());
  const wheelPrims = nodes.filter((n) => /^wheel_/.test(n.getName())).map((n) => n.getMesh().listPrimitives());
  for (const prims of wheelPrims) {
    reduce(prims, o.wheelTris, [0.001, 0.002, 0.004, 0.008], false);
    if (triOf(prims) > o.wheelTris * 3) cluster(prims, o.wheelTris * 1.5, [0.003, 0.004, 0.006, 0.008, 0.01]);
  }
  const steer = nodes.find((n) => n.getName() === 'steering_wheel')?.getMesh().listPrimitives() ?? [];
  reduce(steer, 900, [0.001, 0.002, 0.004], false);
  if (triOf(steer) > 2500) cluster(steer, 900, [0.003, 0.005]);
  const body = nodes.find((n) => n.getName() === 'body').getMesh().listPrimitives();
  const target = o.budget - wheelPrims.reduce((s, p) => s + triOf(p), 0) - triOf(steer);
  const paint = body.filter((p) => PAINT.test(p.getMaterial()?.getName() ?? ''));
  const rest = body.filter((p) => !paint.includes(p));
  const room = () => Math.max(target * 0.3, target - triOf(paint));
  const before = new Map(body.map((p) => [p, p.getIndices()?.getCount() ?? 0]));
  // errors are relative to a part's size (a 4.4 m panel: 0.0004 ≈ 2 mm). Exterior trim is layered a few
  // millimetres over the body, so it only gets tiny errors; the interior (seen from inside only) more
  const inner = rest.filter((p) => INTERIOR.test(p.getMaterial()?.getName() ?? ''));
  const outer = rest.filter((p) => !inner.includes(p));
  reduce(inner, Math.max(1500, triOf(inner) * 0.35), [0.0005, 0.001, 0.002, 0.004], true);
  reduce(inner, Math.max(1500, triOf(inner) * 0.6), [0.001, 0.002, 0.004], false);
  reduce(outer, Math.max(target * 0.3, target - triOf(paint) - triOf(inner)), o.outerLocked, true);
  reduce(outer, Math.max(target * 0.3, target - triOf(paint) - triOf(inner)), o.outerFree, false);
  if (triOf(body) > target * 1.05) reduce(paint, Math.max(target * 0.55, target - triOf(rest)), o.paint, true);
  // mid detail only: seen from 12 m and more, the whole body may move by a few centimetres
  if (o.lod === 'mid' && triOf(body) > target * 1.1) reduce(body, target, [0.003, 0.005, 0.008, 0.012], false, false);
  if (triOf(body) > target * 1.1 && inner.length) cluster(inner, Math.max(800, triOf(inner) - (triOf(body) - target)), [0.004, 0.006, 0.009]);
  // painted panels only: their glossy reflections show stale normals; other parts keep the authored
  // normals (some sources wind double-sided panels inconsistently, and rebuilt normals would face inward)
  for (const p of paint) if ((p.getIndices()?.getCount() ?? 0) !== before.get(p)) recomputeNormals(doc, p);
  return { target, body: triOf(body) };
}

/**
 * Texture budget: the `max` textures used by the most triangles stay; every other one is replaced by
 * its average colour (multiplied into the material's base colour), so small interior decals cost no
 * texture memory. Identical materials are merged afterwards (dedup).
 */
async function fitTextures(doc, max) {
  const root = doc.getRoot();
  const use = new Map();
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    const mat = p.getMaterial();
    if (!mat) continue;
    const t = (p.getIndices()?.getCount() ?? 0) / 3;
    for (const tex of [mat.getBaseColorTexture(), mat.getNormalTexture(), mat.getMetallicRoughnessTexture(), mat.getOcclusionTexture(), mat.getEmissiveTexture()]) if (tex) use.set(tex, (use.get(tex) ?? 0) + t);
  }
  // specular / clearcoat / sheen textures (and their extensions) are dropped: little visible gain, real memory
  for (const mat of root.listMaterials()) for (const e of ['KHR_materials_specular', 'KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_iridescence']) mat.setExtension(e, null);
  for (const e of root.listExtensionsUsed()) if (/specular|clearcoat|sheen|iridescence/.test(e.extensionName)) e.dispose();
  // cut-out (MASK) textures can't be averaged: always kept
  const forced = new Set(root.listMaterials().filter((m) => m.getAlphaMode() === 'MASK' && m.getBaseColorTexture()).map((m) => m.getBaseColorTexture()));
  const keep = new Set([...forced, ...[...use.entries()].filter(([t]) => !forced.has(t)).sort((a, b) => b[1] - a[1]).slice(0, Math.max(0, max - forced.size)).map(([t]) => t)]);
  let replaced = 0;
  for (const mat of root.listMaterials()) {
    const base = mat.getBaseColorTexture();
    if (base && !keep.has(base)) {
      // average colour and opacity (glass and reflections keep their transparency through the alpha)
      const { data } = await sharp(Buffer.from(base.getImage())).resize(16, 16, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const n = data.length / 4;
      const avg = [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < data.length; i += 4) s += Math.pow(data[i] / 255, 2.2); return s / n; });
      let a = 0; for (let i = 3; i < data.length; i += 4) a += data[i] / 255;
      const f = mat.getBaseColorFactor();
      mat.setBaseColorFactor([f[0] * avg[0], f[1] * avg[1], f[2] * avg[2], mat.getAlphaMode() === 'BLEND' ? f[3] * (a / n) : f[3]]).setBaseColorTexture(null);
      replaced++;
    }
    if (mat.getNormalTexture() && !keep.has(mat.getNormalTexture())) mat.setNormalTexture(null);
    if (mat.getMetallicRoughnessTexture() && !keep.has(mat.getMetallicRoughnessTexture())) mat.setMetallicRoughnessTexture(null);
    if (mat.getOcclusionTexture() && !keep.has(mat.getOcclusionTexture())) mat.setOcclusionTexture(null);
    if (mat.getEmissiveTexture() && !keep.has(mat.getEmissiveTexture())) mat.setEmissiveTexture(null);
  }
  await doc.transform(dedup(), prune());
  return replaced;
}

/**
 * Material consolidation (draw calls): untextured opaque materials with similar metalness, roughness
 * and sidedness become one material, their colours carried per vertex (COLOR_0). Textured, blended
 * (glass) and emissive materials are left as they are. join() then merges each part's primitives.
 */
function consolidateMaterials(doc) {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0];
  const groups = new Map();
  let merged = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const m = prim.getMaterial();
    if (!m || m.getAlphaMode() !== 'OPAQUE' || m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture() || m.getEmissiveTexture() || m.getEmissiveFactor().some((v) => v > 0.01)) continue;
    if (prim.getAttribute('COLOR_0')) continue;
    const key = `${Math.round(m.getMetallicFactor() * 4)}|${Math.round(m.getRoughnessFactor() * 4)}|${m.getDoubleSided()}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = doc.createMaterial(`merged_${key.replace(/\|/g, '_')}`).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(Math.round(m.getMetallicFactor() * 4) / 4).setRoughnessFactor(Math.max(0.15, Math.round(m.getRoughnessFactor() * 4) / 4)).setDoubleSided(m.getDoubleSided())));
    const f = m.getBaseColorFactor();
    const n = prim.getAttribute('POSITION').getCount();
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([f[0], f[1], f[2]], i * 3);
    prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(col).setBuffer(buffer));
    prim.setMaterial(g);
    merged++;
  }
  return merged;
}


/** Near (interior, moving parts) or mid (exterior, moving wheels) detail of one car; fills out[lod]. */
async function buildDetailed(cfg, o, out) {
    const { doc, scale, notes } = await loadNormalised(cfg);
    const sourceTris = countTris(doc);
    // see-through windows from the driver's seat: untextured glass that is opaque or nearly so in the
    // source (converted game meshes) becomes tinted glass; reported in the manifest
    for (const m of doc.getRoot().listMaterials()) {
      const nm = m.getName();
      if (!/glass|^windows?$|windscreen|windshield/i.test(nm) || /black|frame|trim|seal|rubber/i.test(nm) || m.getBaseColorTexture()) continue;
      const c = m.getBaseColorFactor();
      if (m.getAlphaMode() !== 'BLEND' || c[3] > 0.6) { m.setAlphaMode('BLEND').setBaseColorFactor([c[0], c[1], c[2], 0.35]).setDoubleSided(true); notes.push(`glass made see-through (alpha 0.35): ${m.getName()}`); }
    }
    const parts = splitParts(doc, cfg);
    const root = doc.getRoot();
    if (!o.interior) {
      // mid detail: exterior only (the cabin is never seen from beyond the near range)
      for (const n of root.listNodes()) {
        if (n.getName() === 'steering_wheel') { n.dispose(); continue; }
        // wheels keep every part, whatever its material is called (e.g. a tyre material named "Rubber tire")
        if (/^wheel_/.test(n.getName())) continue;
        const mesh = n.getMesh();
        if (mesh) for (const p of mesh.listPrimitives()) if (INTERIOR.test(p.getMaterial()?.getName() ?? '')) p.dispose();
      }
    }
    await doc.transform(dedup(), prune(), weld(), join({ keepNamed: true }));
    // some sources model every tyre tread at 90k triangles: wheels get their own budget
    LOCK_TEXTURED.on = o.lod === 'near';
    const s = process.env.FLEET_NO_BUDGET ? { target: o.budget } : fitBudget(doc, o);
    s.after = countTris(doc);
    const texReplaced = await fitTextures(doc, o.maxTextures);
    const matsMerged = consolidateMaterials(doc);
    await doc.transform(prune(), join({ keepNamed: true }));
    await shrinkTextures(doc, o.texSize);
    await doc.transform(prune(), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const file = path.join(OUT, `${cfg.id}${o.suffix}.glb`);
    await io.write(file, doc);
    const scene = root.getDefaultScene() ?? root.listScenes()[0];
    const body = root.listNodes().find((n) => n.getName() === 'body');
    const bb = getBounds(body);
    const partTris = Object.fromEntries(root.listNodes().filter((n) => n.getMesh()).map((n) => [n.getName(), n.getMesh().listPrimitives().reduce((t, p) => t + (p.getIndices()?.getCount() ?? 0) / 3, 0)]));
    out[o.lod] = { file: `${URL_DIR}/${cfg.id}${o.suffix}.glb`, MB: +(fs.statSync(file).size / 1e6).toFixed(3), triangles: countTris(doc), sourceTriangles: sourceTris, afterSimplify: s.after, bodyTarget: Math.round(s.target), texturesAveraged: texReplaced, primitivesRecoloured: matsMerged, partTriangles: partTris, primitives: countPrims(doc), materials: root.listMaterials().length, textures: root.listTextures().length, maxTexture: o.texSize };
    if (o.lod !== 'near') { console.log(`${cfg.id.padEnd(16)} ${o.lod.padEnd(4)} ${String(sourceTris).padStart(7)} → ${String(out[o.lod].triangles).padStart(6)} tris  ${out[o.lod].MB} MB  ${out[o.lod].textures} tex`); return; }
    out.size = { length: r3(bb.max[2] - bb.min[2]), width: r3(bb.max[0] - bb.min[0]), height: r3(getBounds(scene).max[1]) };
    out.scaleApplied = +scale.toFixed(5);
    out.centredOnWheelsBy = r3(-parts.midX);
    out.wheels = parts.wheels.map((w) => ({ id: w.id, hub: w.hub.map(r3), radius: r3(w.radius), width: r3(w.width) }));
    out.wheelBase = r3((parts.wheels[0].hub[2] + parts.wheels[1].hub[2] - parts.wheels[2].hub[2] - parts.wheels[3].hub[2]) / 2);
    out.track = r3((parts.wheels[0].hub[0] - parts.wheels[1].hub[0] + parts.wheels[2].hub[0] - parts.wheels[3].hub[0]) / 2);
    out.steering = parts.steering ? { centre: parts.steering.centre.map(r3), axis: parts.steering.axis.map(r3), radius: r3(parts.steering.radius) } : null;
    out.drive = parts.steering ? (parts.steering.side > 0 ? 'left-hand' : 'right-hand') : 'unknown';
    // uploads (tall SUVs among them): the seat cushion sits about 0.36 m under the steering-wheel centre (checked
    // against cabin slices of the Escalade, Land Cruiser and Suburban), never below the game's saloon seat (0.45 m)
    if (UPLOADS) out.seatY = r3(Math.max(0.45, (parts.steering?.centre[1] ?? 0) - 0.36));
    if (parts.steering?.measured) notes.push('steering wheel fused to the dashboard: centre, axis and radius measured by hand from cabin slices; it does not turn');
    out.materialNotes = notes;
    console.log(`${cfg.id.padEnd(16)} near ${String(sourceTris).padStart(7)} → ${String(out.near.triangles).padStart(6)} tris  ${out.near.MB} MB  ${out.near.textures} tex  L${out.size.length} W${out.size.width} H${out.size.height}  wb ${out.wheelBase} track ${out.track}  steering ${out.steering ? 'yes' : 'no'}`);
  }

const LODS = [
  { lod: 'near', suffix: NEAR_SUFFIX, interior: true, wheelTris: WHEEL_TRIS, texSize: 1024, maxTextures: 8, outerLocked: [0.0001, 0.0002, 0.0004], outerFree: [0.0002, 0.0004], paint: [0.0001, 0.0002, 0.0004] },
  { lod: 'mid', suffix: '_mid', interior: false, wheelTris: 900, texSize: 512, maxTextures: 6, outerLocked: [0.0004, 0.001, 0.002, 0.004], outerFree: [0.001, 0.002], paint: [0.0005, 0.001, 0.002] },
];

const r3 = (v) => +v.toFixed(3);
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
fs.mkdirSync(OUT, { recursive: true });

for (const cfg of CARS) {
  if (only.length && !only.includes(cfg.id)) continue;
  const srcFile = path.join(SRC, cfg.src);
  const bytes = fs.readFileSync(srcFile);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  if (sha !== cfg.sha256) throw new Error(`${cfg.id}: source ${cfg.src} is not the approved file (sha256 ${sha})`);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const extras = json.asset?.extras ?? {};
  const out = {
    id: cfg.id, name: cfg.name, source: cfg.src, suppliedFrom: cfg.suppliedFrom ?? `E:\\NAIJA LIFE\\3D CARS\\${cfg.src}`, sha256: sha, sourceMB: +(bytes.length / 1e6).toFixed(2),
    // uploads without licence metadata carry the config's record ('user-supplied'); never invented
    licence: cfg.licence ?? extras.license ?? null, author: cfg.author ?? extras.author ?? null, sourceUrl: cfg.sourceUrl ?? extras.source ?? null, title: cfg.licence ? null : extras.title ?? null,
  };

  for (const o of LODS) await buildDetailed(cfg, { ...o, budget: o.lod === 'near' ? cfg.nearTris : MID_TRIS }, out);
  // ---- far: exterior only, one material
  {
    const { doc } = await loadNormalised(cfg);
    const root = doc.getRoot();
    // same centring as the near model (the measured wheels' frame)
    for (const m of root.listMeshes()) transformMesh(m, translate(out.centredOnWheelsBy, 0, 0));
    for (const n of root.listNodes()) {
      const mesh = n.getMesh();
      if (!mesh) continue;
      for (const p of mesh.listPrimitives()) if (INTERIOR.test(p.getMaterial()?.getName() ?? '') || INTERIOR.test(n.getName())) keepWheelTriangles(doc, p, out.wheels);
      if (!mesh.listPrimitives().length) n.dispose();
    }
    for (const m of root.listMaterials()) m.setExtension('KHR_materials_clearcoat', null);
    await bakeToVertexColours(doc);
    await doc.transform(dedup(), prune(), weld());
    const s = await simplifyTo(doc, cfg.farTris, 'far');
    finishFar(doc);
    await doc.transform(join({ keepNamed: false }), prune(), dedup(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const file = path.join(OUT, `${cfg.id}_far.glb`);
    await io.write(file, doc);
    out.far = { file: `${URL_DIR}/${cfg.id}_far.glb`, MB: +(fs.statSync(file).size / 1e6).toFixed(3), triangles: countTris(doc), sourceTriangles: s.before, primitives: countPrims(doc), materials: root.listMaterials().length };
    console.log(`${cfg.id.padEnd(16)} far  ${String(s.before).padStart(7)} → ${String(out.far.triangles).padStart(6)} tris  ${out.far.MB} MB`);
  }
  manifest[cfg.id] = out;
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest → ${path.relative(ROOT, MANIFEST)}`);
