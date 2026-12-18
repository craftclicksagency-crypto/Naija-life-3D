/**
 * Re-baked levels of detail (F08.2-A, 17 Dec 2026; corrected in F08.2-A.1, 18 Dec), used by build-vehicle-lods.mjs for LOD 0–3.
 *
 * Why: the owner's Meshy models pack hundreds of small UV islands into one atlas; about half of all vertices sit on a
 * UV seam. Simplifying while keeping those seams stops at roughly a quarter of the triangles (measured: Security
 * Interceptor 47k, bus 28k, bike 41k), and letting the simplifier cross seams smears the texture (POLICE lettering torn).
 * So below LOD 0 each part is simplified as a closed shape and gets new texture coordinates, and its colours are baked
 * from the detailed model:
 *   1. weld the part by position (the seams no longer constrain it), lock the vertices that make its extents, simplify;
 *   2. rebuild normals with a 40° crease (hard edges stay hard, curved panels stay smooth);
 *   3. unwrap: triangles grouped by the axis their face points along, split into edge-connected charts, each projected
 *      flat onto its axis plane; every part's charts go into one atlas (one material) packed with potpack, with a gutter
 *      between charts. Texel density follows the detailed model (triangleWeights): charts where the source atlas is
 *      dense (lamps, badges, lettering) get up to twice the space, hidden insides (little open sky) half;
 *   4. bake: for every texel, a ray from just outside the simplified surface, along its normal, onto the detailed part
 *      (three-mesh-bvh); the hit's texture coordinate samples the detailed base colour and metal/roughness maps
 *      (bilinear), 2×2 samples per texel. Where no ray hits, the closest point is used, except on voxel shells, where a
 *      ray that passes through the shell into the open cabin is a window and gets dark glass. Empty texels are filled
 *      outward from the charts, so mip-mapping does not bleed the background in;
 *   5. on the levels seen close (LOD 0 and 1 by default) a tangent-space normal map is baked too: the detailed surface's
 *      normal (its own normal map applied) expressed in the frame three.js derives on the simplified surface (no stored
 *      tangents: derivative tangent frame, green flipped by GLTFLoader), so panel lines and vents keep their relief.
 * The detailed model and its textures are only read.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import potpack from 'potpack';
import { MeshoptSimplifier } from 'meshoptimizer';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const floats = (acc) => {
  const n = acc.getCount(), k = acc.getElementSize(), out = new Float32Array(n * k), el = [];
  for (let i = 0; i < n; i++) { acc.getElement(i, el); out.set(el, i * k); }
  return out;
};

function lockExtremes(pos, indices, fraction) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[i * 3 + c]); hi[c] = Math.max(hi[c], pos[i * 3 + c]); }
  const eps = [0, 1, 2].map(c => (hi[c] - lo[c]) * fraction);
  const lock = new Uint8Array(pos.length / 3);
  if (fraction === 0) {
    // only the six vertices that set the extents (flat shells would otherwise lock whole panels)
    for (let c = 0; c < 3; c++) {
      let a = -1, b = -1;
      for (const i of indices) { if (a < 0 || pos[i * 3 + c] < pos[a * 3 + c]) a = i; if (b < 0 || pos[i * 3 + c] > pos[b * 3 + c]) b = i; }
      lock[a] = 1; lock[b] = 1;
    }
    return lock;
  }
  for (const i of indices)
    for (let c = 0; c < 3; c++) if (pos[i * 3 + c] - lo[c] < eps[c] || hi[c] - pos[i * 3 + c] < eps[c]) lock[i] = 1;
  // and their neighbours, so a small protruding piece (a bar end, a mirror) keeps the triangles around its tip
  const ring = lock.slice();
  for (let t = 0; t < indices.length; t += 3)
    if (lock[indices[t]] || lock[indices[t + 1]] || lock[indices[t + 2]]) ring[indices[t]] = ring[indices[t + 1]] = ring[indices[t + 2]] = 1;
  return ring;
}

/** Weld, simplify and crease one part. Returns a non-indexed geometry (position, normal) and the welded triangle list. */
export function simplifyClosed(prim, target, lockFraction = 0.01, limit = null) {
  return simplifyArrays(floats(prim.getAttribute('POSITION')), prim.getIndices().getArray(), target, lockFraction, limit);
}

/**
 * The same on raw arrays (positions, triangle indices). `limit` = { detect, stop }, shares of the part's size: when the
 * simplifier reports more error than `detect` it has run out of good collapses and is crushing the shape, so it is run
 * again to stop at `stop`, a little above the target. Without it the Onyx Touring's LOD 1 body went from 7 mm of error at
 * 11,500 triangles to 500 mm at 8,300, its roof and doors caved in (F08.2-B.1, 18 Dec 2026).
 */
export function simplifyArrays(pos, indices, target, lockFraction = 0.01, limit = null) {
  const remap = MeshoptSimplifier.generatePositionRemap(pos, 3);
  const welded = Uint32Array.from(indices, i => remap[i]);
  const tris = welded.length / 3;
  let out = welded;
  if (target < tris) {
    const lock = lockExtremes(pos, welded, lockFraction);
    [out] = MeshoptSimplifier.simplifyWithAttributes(welded, pos, 3, new Float32Array(pos.length / 3), 1, [0], lock, target * 3, 1);
    if (out.length / 3 > target * 1.2) {
      const permissive = (maxError) => MeshoptSimplifier.simplifyWithAttributes(welded, pos, 3, new Float32Array(pos.length / 3), 1, [0], lock, target * 3, maxError, ['Permissive']);
      let error;
      [out, error] = permissive(1);
      if (limit && error > limit.detect) [out] = permissive(limit.stop);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(out, 1));
  const creased = toCreasedNormals(g, THREE.MathUtils.degToRad(40));
  return { geometry: creased, triangles: out };
}

/** Group triangles into planar charts. Returns per triangle its chart id, and per chart its axis. */
function charts(geometry, triangles) {
  const p = geometry.attributes.position.array, count = triangles.length / 3;
  const axis = new Int8Array(count), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < count; t++) {
    a.fromArray(p, t * 9); b.fromArray(p, t * 9 + 3); c.fromArray(p, t * 9 + 6);
    const n = b.sub(a).cross(c.sub(a));
    const ax = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const k = ax.indexOf(Math.max(...ax));
    axis[t] = k * 2 + (n.getComponent(k) >= 0 ? 0 : 1);
  }
  // edge adjacency through the welded indices
  const edges = new Map();
  for (let t = 0; t < count; t++)
    for (let e = 0; e < 3; e++) {
      const i = triangles[t * 3 + e], j = triangles[t * 3 + (e + 1) % 3];
      const key = i < j ? i * 4294967296 + j : j * 4294967296 + i;
      const list = edges.get(key);
      if (list) list.push(t); else edges.set(key, [t]);
    }
  const neighbours = Array.from({ length: count }, () => []);
  for (const list of edges.values()) if (list.length === 2) { neighbours[list[0]].push(list[1]); neighbours[list[1]].push(list[0]); }
  const chart = new Int32Array(count).fill(-1), chartAxis = [];
  for (let t = 0; t < count; t++) {
    if (chart[t] >= 0) continue;
    const id = chartAxis.length;
    chartAxis.push(axis[t]);
    const stack = [t];
    chart[t] = id;
    while (stack.length) {
      const u = stack.pop();
      for (const v of neighbours[u]) if (chart[v] < 0 && axis[v] === axis[t]) { chart[v] = id; stack.push(v); }
    }
  }
  return { chart, chartAxis };
}

/**
 * Give every part new UVs in one shared atlas of `size` texels. parts: [{ geometry, triangles }]. Adds a `uv` attribute
 * to each geometry. Returns the texel density used (texels per model unit).
 */
export function unwrap(parts, size, gutter = 2) {
  const rects = [];
  for (const part of parts) {
    const { chart, chartAxis } = charts(part.geometry, part.triangles);
    const p = part.geometry.attributes.position.array;
    const bounds = chartAxis.map(() => [Infinity, Infinity, -Infinity, -Infinity]);
    const plane = (k) => [[1, 2], [0, 2], [0, 1]][k >> 1];
    for (let t = 0; t < chart.length; t++) {
      const [u, v] = plane(chartAxis[chart[t]]), b = bounds[chart[t]];
      for (let k = 0; k < 3; k++) {
        const x = p[t * 9 + k * 3 + u], y = p[t * 9 + k * 3 + v];
        b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
      }
    }
    part.chart = chart; part.chartAxis = chartAxis; part.bounds = bounds; part.plane = plane;
    // a chart's share of texels: the area-weighted mean of its triangles' weights (triangleWeights), 1 without weights
    const wsum = new Float64Array(bounds.length), asum = new Float64Array(bounds.length);
    if (part.weights) {
      const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
      for (let t = 0; t < chart.length; t++) {
        A.fromArray(p, t * 9); B.fromArray(p, t * 9 + 3); C.fromArray(p, t * 9 + 6);
        const a = B.sub(A).cross(C.sub(A)).length();
        wsum[chart[t]] += a * part.weights[t]; asum[chart[t]] += a;
      }
    }
    part.chartScale = bounds.map((_, i) => (asum[i] > 0 ? wsum[i] / asum[i] : 1));
    for (const [i, b] of bounds.entries()) rects.push({ part, i, k: part.chartScale[i], wm: (b[2] - b[0]) * part.chartScale[i], hm: (b[3] - b[1]) * part.chartScale[i] });
  }
  const area = rects.reduce((s, r) => s + r.wm * r.hm, 0);
  let density = Math.sqrt((size * size * 0.62) / area);
  for (let attempt = 0; attempt < 30; attempt++) {
    for (const r of rects) { r.w = Math.ceil(r.wm * density) + gutter * 2; r.h = Math.ceil(r.hm * density) + gutter * 2; }
    const { w, h } = potpack(rects);
    if (w <= size && h <= size) break;
    density *= 0.95;
  }
  for (const part of parts) {
    const p = part.geometry.attributes.position.array, uv = new Float32Array((p.length / 3) * 2);
    const rectOf = new Map(rects.filter(r => r.part === part).map(r => [r.i, r]));
    for (let t = 0; t < part.chart.length; t++) {
      const id = part.chart[t], r = rectOf.get(id), b = part.bounds[id], [u, v] = part.plane(part.chartAxis[id]);
      for (let k = 0; k < 3; k++) {
        const vi = t * 3 + k;
        uv[vi * 2] = (r.x + gutter + (p[vi * 3 + u] - b[0]) * density * r.k) / size;
        uv[vi * 2 + 1] = (r.y + gutter + (p[vi * 3 + v] - b[1]) * density * r.k) / size;
      }
    }
    part.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return density;
}

/**
 * A detailed part prepared for baking: BVH, UVs, vertex normals and, per face, its UV gradients and texel density
 * (UV units per metre). With a matrix, in the frame that matrix maps it to.
 */
export function bakeSource(prim, matrix = null) {
  return bakeSourceArrays(floats(prim.getAttribute('POSITION')), floats(prim.getAttribute('NORMAL')), floats(prim.getAttribute('TEXCOORD_0')), prim.getIndices().getArray(), matrix);
}

/** Several detailed parts, each with its matrix, as one bake source (for a level baked into one mesh). */
export function bakeSourceMerged(list) {
  const P = [], N = [], T = [], I = [];
  let base = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const { prim, matrix } of list) {
    nm.getNormalMatrix(matrix);
    const pos = floats(prim.getAttribute('POSITION')), nrm = floats(prim.getAttribute('NORMAL')), uv = floats(prim.getAttribute('TEXCOORD_0'));
    for (let i = 0; i < pos.length / 3; i++) {
      v.fromArray(pos, i * 3).applyMatrix4(matrix); P.push(v.x, v.y, v.z);
      v.fromArray(nrm, i * 3).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      T.push(uv[i * 2], uv[i * 2 + 1]);
    }
    for (const i of prim.getIndices().getArray()) I.push(i + base);
    base += pos.length / 3;
  }
  return bakeSourceArrays(Float32Array.from(P), Float32Array.from(N), Float32Array.from(T), I, null);
}

/** Gradients of u and v over a triangle (3D vectors in its plane), into gu, gv. Returns twice its area. */
function uvGradients(A, B, C, a, b, c, gu, gv) {
  const e1 = _e1.subVectors(B, A), e2 = _e2.subVectors(C, A), n = _n.crossVectors(e1, e2), nn = n.lengthSq();
  if (nn < 1e-20) { gu.set(0, 0, 0); gv.set(0, 0, 0); return 0; }
  const x = _x.crossVectors(e2, n).divideScalar(nn), y = _y.crossVectors(n, e1).divideScalar(nn);
  gu.copy(x).multiplyScalar(b[0] - a[0]).addScaledVector(y, c[0] - a[0]);
  gv.copy(x).multiplyScalar(b[1] - a[1]).addScaledVector(y, c[1] - a[1]);
  return Math.sqrt(nn);
}
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _n = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3();

function bakeSourceArrays(pos, nrm, uv, indices, matrix) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(indices), 1));
  if (matrix) g.applyMatrix4(matrix);
  const bvh = new MeshBVH(g); // reorders the index: per-face data below follows the new order
  g.computeBoundingBox();
  const reach = g.boundingBox.getSize(new THREE.Vector3()).length() * 0.02;
  const idx = g.index.array, P = g.attributes.position, U = g.attributes.uv, faces = idx.length / 3;
  const grads = new Float32Array(faces * 6), density = new Float32Array(faces), faceNormal = new Float32Array(faces * 3);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), gu = new THREE.Vector3(), gv = new THREE.Vector3();
  for (let f = 0; f < faces; f++) {
    const i0 = idx[f * 3], i1 = idx[f * 3 + 1], i2 = idx[f * 3 + 2];
    A.fromBufferAttribute(P, i0); B.fromBufferAttribute(P, i1); C.fromBufferAttribute(P, i2);
    const a = [U.getX(i0), U.getY(i0)], b = [U.getX(i1), U.getY(i1)], c = [U.getX(i2), U.getY(i2)];
    const area2 = uvGradients(A, B, C, a, b, c, gu, gv);
    gu.toArray(grads, f * 6); gv.toArray(grads, f * 6 + 3);
    _n.subVectors(B, A).cross(_e2.subVectors(C, A)).normalize().toArray(faceNormal, f * 3);
    const uvArea2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
    density[f] = area2 > 0 ? Math.sqrt(uvArea2 / area2) : 0;
  }
  return { g, bvh, reach, grads, density, faceNormal };
}

/**
 * The normal three.js shades with for a mesh without tangents (normalmap_pars_fragment getTangentFrame, the surface
 * seen face on): frame (T, B, N) from the face's UV gradients and the interpolated normal N. Returns { T, B } scaled as
 * the shader scales them; N is the caller's.
 */
function threeFrame(faceN, gu, gv, N, T, B) {
  const q0 = _q0.copy(gu.lengthSq() > 1e-20 ? gu : gv).normalize();
  if (q0.lengthSq() < 0.5) return false;
  const q1 = _q1.crossVectors(faceN, q0);
  const st0x = gu.dot(q0), st0y = gv.dot(q0), st1x = gu.dot(q1), st1y = gv.dot(q1);
  const q1perp = _qp1.crossVectors(q1, N), q0perp = _qp0.crossVectors(N, q0);
  T.copy(q1perp).multiplyScalar(st0x).addScaledVector(q0perp, st1x);
  B.copy(q1perp).multiplyScalar(st0y).addScaledVector(q0perp, st1y);
  const det = Math.max(T.lengthSq(), B.lengthSq());
  if (det === 0) return false;
  const s = 1 / Math.sqrt(det);
  T.multiplyScalar(s); B.multiplyScalar(s);
  return true;
}
const _q0 = new THREE.Vector3(), _q1 = new THREE.Vector3(), _qp0 = new THREE.Vector3(), _qp1 = new THREE.Vector3();

/**
 * Per triangle of a simplified part, how much texture it deserves relative to the others: the detailed model's own
 * texel density where the triangle stands for it (the original gives lamps and badges more texels than plain panels),
 * halved where the triangle cannot be seen from outside (cabin floors, seat backs). Returns a Float32Array.
 */
export function triangleWeights(low, source) {
  const p = low.geometry.attributes.position.array, count = p.length / 9;
  const lowBVH = new MeshBVH(low.geometry.index ? low.geometry : (() => { const g = low.geometry.clone(); g.setIndex([...Array(p.length / 3).keys()]); return g; })());
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Vector3(), N = new THREE.Vector3();
  const ray = new THREE.Ray(), dirs = [], dens = new Float32Array(count), open = new Float32Array(count);
  for (let i = 0; i < 16; i++) { // fixed hemisphere pattern (golden spiral), z up
    const z = 0.15 + 0.85 * (i + 0.5) / 16, r = Math.sqrt(1 - z * z), a = i * 2.39996;
    dirs.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z));
  }
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 0, 1), d = new THREE.Vector3();
  const far = low.geometry.boundingBox ? low.geometry.boundingBox.getSize(new THREE.Vector3()).length() : (low.geometry.computeBoundingBox(), low.geometry.boundingBox.getSize(new THREE.Vector3()).length());
  for (let t = 0; t < count; t++) {
    A.fromArray(p, t * 9); B.fromArray(p, t * 9 + 3); C.fromArray(p, t * 9 + 6);
    M.copy(A).add(B).add(C).divideScalar(3);
    N.subVectors(B, A).cross(_e2.subVectors(C, A));
    if (N.lengthSq() < 1e-20) continue;
    N.normalize();
    ray.origin.copy(M).addScaledVector(N, source.reach); ray.direction.copy(N).negate();
    const hit = source.bvh.raycastFirst(ray, THREE.DoubleSide, 0, source.reach * 2);
    dens[t] = hit ? source.density[hit.faceIndex] : 0;
    q.setFromUnitVectors(up, N);
    let escaped = 0;
    for (const v of dirs) {
      ray.origin.copy(M).addScaledVector(N, 1e-3); ray.direction.copy(d.copy(v).applyQuaternion(q));
      if (!lowBVH.raycastFirst(ray, THREE.DoubleSide, 0, far)) escaped++;
    }
    open[t] = escaped / dirs.length;
  }
  const sorted = Array.from(dens).filter(x => x > 0).sort((a, b) => a - b), median = sorted[sorted.length >> 1] || 1;
  return Float32Array.from(dens, (x, t) => Math.min(2, Math.max(0.6, x > 0 ? x / median : 1)) * (open[t] < 0.2 ? 0.5 : 1));
}

/** Bilinear sample of an RGBA8 image (wrapping), into out[0..3]. */
function sample(img, u, v, out) {
  const { data, width: W, height: H } = img;
  u = u - Math.floor(u); v = v - Math.floor(v);
  const x = u * W - 0.5, y = v * H - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  for (let c = 0; c < 4; c++) out[c] = 0;
  for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const xi = ((x0 + dx) % W + W) % W, yi = ((y0 + dy) % H + H) % H, o = (yi * W + xi) * 4;
    for (let c = 0; c < 4; c++) out[c] += data[o + c] * w;
  }
}

/**
 * Bake the detailed part's maps onto the simplified part's new UVs.
 *   images: { base, mr, normal } as { data, width, height } (RGBA8; mr and normal may be null) — the detailed maps;
 *   targets: { base, mr, normal? } Uint8Array size×size×4, written where this part's texels are; with targets.normal a
 *     tangent-space normal map is baked: the normal three.js shades the detailed model with (its vertex normals bent
 *     by its own normal map), expressed in the frame three.js will build for the simplified surface (no tangents:
 *     derivative frame, green flipped by GLTFLoader), so the simplified level lights like the original;
 *   covered: Uint8Array size×size marking written texels;
 *   opts.glass: { depth } for closed shells: a ray that meets nothing within `depth` behind the shell went through a
 *     closed opening (a window); the texel gets dark glass instead of the cabin behind it.
 * Each texel averages 2×2 samples.
 */
export function bakePart(low, source, images, size, targets, covered, opts = {}) {
  const p = low.geometry.attributes.position.array, n = low.geometry.attributes.normal.array, uv = low.geometry.attributes.uv.array;
  const ray = new THREE.Ray(), hitPoint = new THREE.Vector3(), target = { point: new THREE.Vector3(), distance: 0, faceIndex: 0 };
  const P = new THREE.Vector3(), N = new THREE.Vector3(), bary = new THREE.Vector3(), tri = new THREE.Triangle();
  const hp = source.g.attributes.position, hn = source.g.attributes.normal, huv = source.g.attributes.uv, hidx = source.g.index.array;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), s = [0, 0, 0, 0];
  const lowFaceN = new THREE.Vector3(), lowGu = new THREE.Vector3(), lowGv = new THREE.Vector3(), lowT = new THREE.Vector3(), lowB = new THREE.Vector3();
  const srcFaceN = new THREE.Vector3(), srcGu = new THREE.Vector3(), srcGv = new THREE.Vector3(), srcN = new THREE.Vector3(), srcT = new THREE.Vector3(), srcB = new THREE.Vector3();
  const want = new THREE.Vector3(), M = new THREE.Matrix3(), Mi = new THREE.Matrix3(), v = new THREE.Vector3();
  const bakeNormals = !!targets.normal;
  const glass = opts.glass;
  const lookup = (point, face) => {
    A.fromBufferAttribute(hp, hidx[face * 3]); B.fromBufferAttribute(hp, hidx[face * 3 + 1]); C.fromBufferAttribute(hp, hidx[face * 3 + 2]);
    tri.set(A, B, C).getBarycoord(point, bary);
    const i0 = hidx[face * 3], i1 = hidx[face * 3 + 1], i2 = hidx[face * 3 + 2];
    return [huv.getX(i0) * bary.x + huv.getX(i1) * bary.y + huv.getX(i2) * bary.z, huv.getY(i0) * bary.x + huv.getY(i1) * bary.y + huv.getY(i2) * bary.z];
  };
  // the detailed surface's shading normal at the hit (bary from lookup), seen from the simplified surface's side
  const sourceNormal = (face, u, v2, out) => {
    const i0 = hidx[face * 3], i1 = hidx[face * 3 + 1], i2 = hidx[face * 3 + 2];
    srcN.set(0, 0, 0);
    for (const [i, w] of [[i0, bary.x], [i1, bary.y], [i2, bary.z]]) { srcN.x += hn.getX(i) * w; srcN.y += hn.getY(i) * w; srcN.z += hn.getZ(i) * w; }
    srcN.normalize();
    srcFaceN.fromArray(source.faceNormal, face * 3);
    out.copy(srcN);
    if (images.normal) {
      srcGu.fromArray(source.grads, face * 6); srcGv.fromArray(source.grads, face * 6 + 3);
      if (threeFrame(srcFaceN, srcGu, srcGv, srcN, srcT, srcB)) {
        sample(images.normal, u, v2, s);
        const x = s[0] / 127.5 - 1, y = -(s[1] / 127.5 - 1), z = s[2] / 127.5 - 1; // normalScale.y = −1 (GLTFLoader)
        out.copy(srcT).multiplyScalar(x).addScaledVector(srcB, y).addScaledVector(srcN, z).normalize();
      }
    }
    // a double-sided face seen from behind is shaded with everything flipped (three.js faceDirection)
    if (srcFaceN.dot(lowFaceN) < 0) out.negate();
    return out;
  };
  let misses = 0, texels = 0, glassTexels = 0;
  const SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  const acc = new Float64Array(12);
  for (let t = 0; t < p.length / 9; t++) {
    const ux = [0, 1, 2].map(k => uv[(t * 3 + k) * 2] * size), uy = [0, 1, 2].map(k => uv[(t * 3 + k) * 2 + 1] * size);
    const x0 = Math.max(0, Math.floor(Math.min(...ux)) - 1), x1 = Math.min(size - 1, Math.ceil(Math.max(...ux)) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(...uy)) - 1), y1 = Math.min(size - 1, Math.ceil(Math.max(...uy)) + 1);
    const den = (uy[1] - uy[2]) * (ux[0] - ux[2]) + (ux[2] - ux[1]) * (uy[0] - uy[2]);
    if (Math.abs(den) < 1e-12) continue;
    A.fromArray(p, t * 9); B.fromArray(p, t * 9 + 3); C.fromArray(p, t * 9 + 6);
    lowFaceN.subVectors(B, A).cross(_e2.subVectors(C, A)).normalize();
    if (bakeNormals) uvGradients(A, B, C, [uv[t * 6], uv[t * 6 + 1]], [uv[t * 6 + 2], uv[t * 6 + 3]], [uv[t * 6 + 4], uv[t * 6 + 5]], lowGu, lowGv);
    const bw = (cx, cy) => {
      const w0 = ((uy[1] - uy[2]) * (cx - ux[2]) + (ux[2] - ux[1]) * (cy - uy[2])) / den;
      const w1 = ((uy[2] - uy[0]) * (cx - ux[2]) + (ux[0] - ux[2]) * (cy - uy[2])) / den;
      return [w0, w1, 1 - w0 - w1];
    };
    const tol = 1.2 / Math.sqrt(Math.abs(den));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const [c0, c1, c2] = bw(x + 0.5, y + 0.5);
        // texels whose centre is just outside (within a texel) still belong to this triangle's border
        if (c0 < -tol || c1 < -tol || c2 < -tol) continue;
        const k = y * size + x;
        if (covered[k] === 2) continue;
        const inside = c0 >= 0 && c1 >= 0 && c2 >= 0;
        if (!inside && covered[k]) continue;
        acc.fill(0);
        let nsamp = 0;
        for (const [sx, sy] of SUB) {
          let [w0, w1, w2] = bw(x + sx, y + sy);
          w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2);
          const sum = w0 + w1 + w2; w0 /= sum; w1 /= sum; w2 /= sum;
          P.set(0, 0, 0); N.set(0, 0, 0);
          for (const [vi, w] of [[t * 3, w0], [t * 3 + 1, w1], [t * 3 + 2, w2]]) {
            P.x += p[vi * 3] * w; P.y += p[vi * 3 + 1] * w; P.z += p[vi * 3 + 2] * w;
            N.x += n[vi * 3] * w; N.y += n[vi * 3 + 1] * w; N.z += n[vi * 3 + 2] * w;
          }
          N.normalize();
          // from just outside the simplified surface, inward along the normal: the detailed surface it stands for
          ray.origin.copy(P).addScaledVector(N, source.reach);
          ray.direction.copy(N).negate();
          const hit = source.bvh.raycastFirst(ray, THREE.DoubleSide, 0, glass ? source.reach + glass.depth : source.reach * 2);
          let face, at;
          if (hit) { face = hit.faceIndex; at = hit.point; }
          else if (glass) {
            // through a closed opening: dark glass, glossy, flat
            acc[0] += 18; acc[1] += 22; acc[2] += 26; acc[3] += 255;
            acc[4] += 0; acc[5] += 56; acc[6] += 0; acc[7] += 255;
            acc[8] += 0; acc[9] += 0; acc[10] += 1;
            nsamp++; glassTexels += 0.25;
            continue;
          } else {
            misses += 0.25;
            const c = source.bvh.closestPointToPoint(P, target);
            if (!c) continue;
            face = c.faceIndex; at = hitPoint.copy(c.point);
          }
          const [u, v2] = lookup(at, face);
          sample(images.base, u, v2, s);
          for (let c = 0; c < 4; c++) acc[c] += s[c];
          if (images.mr) { sample(images.mr, u, v2, s); for (let c = 0; c < 4; c++) acc[4 + c] += s[c]; }
          if (bakeNormals) {
            sourceNormal(face, u, v2, want);
            // into the simplified surface's frame: solve [T B N]·m = want (three.js normalises T·x + B·y + N·z)
            if (threeFrame(lowFaceN, lowGu, lowGv, N, lowT, lowB)) {
              M.set(lowT.x, lowB.x, N.x, lowT.y, lowB.y, N.y, lowT.z, lowB.z, N.z);
              if (Math.abs(M.determinant()) > 1e-6) { Mi.copy(M).invert(); v.copy(want).applyMatrix3(Mi).normalize(); }
              else v.set(0, 0, 1);
            } else v.set(0, 0, 1);
            if (v.z < 0.05) { v.z = 0.05; v.normalize(); }
            acc[8] += v.x; acc[9] += v.y; acc[10] += v.z;
          }
          nsamp++;
        }
        if (!nsamp) continue;
        for (let c = 0; c < 4; c++) targets.base[k * 4 + c] = Math.round(acc[c] / nsamp);
        if (images.mr || glass) for (let c = 0; c < 4; c++) targets.mr[k * 4 + c] = Math.round(acc[4 + c] / nsamp);
        if (bakeNormals) {
          v.set(acc[8], acc[9], acc[10]).normalize();
          // stored for the shader: mapN = texel·2 − 1, then y × normalScale.y (−1)
          targets.normal[k * 4] = Math.round((v.x * 0.5 + 0.5) * 255);
          targets.normal[k * 4 + 1] = Math.round((-v.y * 0.5 + 0.5) * 255);
          targets.normal[k * 4 + 2] = Math.round((v.z * 0.5 + 0.5) * 255);
          targets.normal[k * 4 + 3] = 255;
        }
        covered[k] = inside ? 2 : 1;
        texels++;
      }
  }
  return { texels, misses: Math.round(misses), glass: Math.round(glassTexels) };
}

/** Fill empty texels from their written neighbours, `passes` texels outward. */
export function dilate(images, covered, size, passes = 8) {
  let mask = Uint8Array.from(covered, c => (c ? 1 : 0));
  for (let pass = 0; pass < passes; pass++) {
    const next = mask.slice();
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const k = y * size + x;
        if (mask[k]) continue;
        const acc = images.map(() => [0, 0, 0, 0]);
        let n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size || !mask[yy * size + xx]) continue;
          const o = (yy * size + xx) * 4;
          images.forEach((img, i) => { for (let c = 0; c < 4; c++) acc[i][c] += img[o + c]; });
          n++;
        }
        if (!n) continue;
        images.forEach((img, i) => { for (let c = 0; c < 4; c++) img[k * 4 + c] = Math.round(acc[i][c] / n); });
        next[k] = 1;
      }
    mask = next;
  }
}

/**
 * A closed outer shell for far levels of shapes that do not simplify cleanly (the bus's open window frames and thin
 * pillars are non-manifold: simplified directly they collapse into spikes). The triangles are drawn into a voxel grid,
 * openings narrower than 2 × `close` are closed (dilate, flood the outside in, erode), the boundary of the solid is
 * taken as quads, smoothed (Taubin, no shrinking), stretched back to the exact extents of the original, and simplified
 * (the shell is manifold, so it reaches the budget without tearing). Colours are then baked onto it like any other level:
 * rays through a closed window meet the frame and the cabin behind it, which reads as a window from far away.
 * Returns { geometry (non-indexed, creased normals), triangles }.
 */
export function voxelShell(pos, indices, { voxel, close }, target) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const i of indices) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[i * 3 + c]); hi[c] = Math.max(hi[c], pos[i * 3 + c]); }
  const r = Math.max(1, Math.round(close / voxel)), pad = r + 2;
  const origin = lo.map(v => v - pad * voxel);
  const dim = [0, 1, 2].map(c => Math.ceil((hi[c] - lo[c]) / voxel) + 2 * pad + 1);
  const [nx, ny, nz] = dim, N = nx * ny * nz, at = (x, y, z) => (z * ny + y) * nx + x;
  // 1. surface voxels: sample each triangle at half-voxel spacing
  const surf = new Uint8Array(N);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3();
  for (let t = 0; t < indices.length; t += 3) {
    A.fromArray(pos, indices[t] * 3); B.fromArray(pos, indices[t + 1] * 3); C.fromArray(pos, indices[t + 2] * 3);
    const steps = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / (voxel * 0.5)));
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps, v = j / steps;
        P.set(0, 0, 0).addScaledVector(A, 1 - u - v).addScaledVector(B, u).addScaledVector(C, v);
        surf[at(Math.floor((P.x - origin[0]) / voxel), Math.floor((P.y - origin[1]) / voxel), Math.floor((P.z - origin[2]) / voxel))] = 1;
      }
  }
  // 2. close: dilate by r (separable box), flood the outside, erode by r
  const boxPass = (src, axis, grow) => {
    const out = new Uint8Array(N), stride = [1, nx, nx * ny][axis], len = dim[axis];
    for (let i = 0; i < N; i++) {
      const p = Math.floor(i / stride) % len;
      let hit = grow ? 0 : 1;
      for (let d = -r; d <= r && (grow ? !hit : hit); d++) {
        const q = p + d;
        const v = q < 0 || q >= len ? 0 : src[i + d * stride];
        if (grow && v) hit = 1;
        if (!grow && !v) hit = 0;
      }
      out[i] = hit;
    }
    return out;
  };
  let solid = boxPass(boxPass(boxPass(surf, 0, true), 1, true), 2, true);
  const outside = new Uint8Array(N), stack = [0];
  outside[0] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny));
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + dx, Y = y + dy, Z = z + dz;
      if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
      const j = at(X, Y, Z);
      if (outside[j] || solid[j]) continue;
      outside[j] = 1;
      stack.push(j);
    }
  }
  for (let i = 0; i < N; i++) solid[i] = outside[i] ? 0 : 1;
  solid = boxPass(boxPass(boxPass(solid, 0, false), 1, false), 2, false);
  // 3. boundary quads on the voxel corners
  const corner = new Map(), verts = [], tris = [];
  const vid = (x, y, z) => {
    const k = (z * (ny + 1) + y) * (nx + 1) + x;
    let v = corner.get(k);
    if (v === undefined) { v = verts.length / 3; corner.set(k, v); verts.push(origin[0] + x * voxel, origin[1] + y * voxel, origin[2] + z * voxel); }
    return v;
  };
  const S = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && solid[at(x, y, z)];
  for (let z = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        if (!solid[at(x, y, z)]) continue;
        const quad = (a, b, c, d) => tris.push(a, b, c, a, c, d);
        if (!S(x + 1, y, z)) quad(vid(x + 1, y, z), vid(x + 1, y + 1, z), vid(x + 1, y + 1, z + 1), vid(x + 1, y, z + 1));
        if (!S(x - 1, y, z)) quad(vid(x, y, z), vid(x, y, z + 1), vid(x, y + 1, z + 1), vid(x, y + 1, z));
        if (!S(x, y + 1, z)) quad(vid(x, y + 1, z), vid(x, y + 1, z + 1), vid(x + 1, y + 1, z + 1), vid(x + 1, y + 1, z));
        if (!S(x, y - 1, z)) quad(vid(x, y, z), vid(x + 1, y, z), vid(x + 1, y, z + 1), vid(x, y, z + 1));
        if (!S(x, y, z + 1)) quad(vid(x, y, z + 1), vid(x + 1, y, z + 1), vid(x + 1, y + 1, z + 1), vid(x, y + 1, z + 1));
        if (!S(x, y, z - 1)) quad(vid(x, y, z), vid(x, y + 1, z), vid(x + 1, y + 1, z), vid(x + 1, y, z));
      }
  const V = Float32Array.from(verts), I = Uint32Array.from(tris), nv = V.length / 3;
  // 4. Taubin smoothing (λ 0.5, μ −0.53), 12 rounds
  const nb = Array.from({ length: nv }, () => new Set());
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { nb[I[t + e]].add(I[t + (e + 1) % 3]); nb[I[t + (e + 1) % 3]].add(I[t + e]); }
  const tmp = new Float32Array(V.length);
  for (let round = 0; round < 24; round++) {
    const f = round % 2 ? -0.53 : 0.5;
    for (let v = 0; v < nv; v++) {
      let sx = 0, sy = 0, sz = 0;
      for (const w of nb[v]) { sx += V[w * 3]; sy += V[w * 3 + 1]; sz += V[w * 3 + 2]; }
      const k = nb[v].size || 1;
      tmp[v * 3] = V[v * 3] + f * (sx / k - V[v * 3]);
      tmp[v * 3 + 1] = V[v * 3 + 1] + f * (sy / k - V[v * 3 + 1]);
      tmp[v * 3 + 2] = V[v * 3 + 2] + f * (sz / k - V[v * 3 + 2]);
    }
    V.set(tmp);
  }
  // 5. back to the original's exact extents (tyres on the ground, same length, width and height)
  const slo = [Infinity, Infinity, Infinity], shi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < nv; v++) for (let c = 0; c < 3; c++) { slo[c] = Math.min(slo[c], V[v * 3 + c]); shi[c] = Math.max(shi[c], V[v * 3 + c]); }
  for (let v = 0; v < nv; v++) for (let c = 0; c < 3; c++) V[v * 3 + c] = lo[c] + (V[v * 3 + c] - slo[c]) * (hi[c] - lo[c]) / (shi[c] - slo[c]);
  // 6. simplify the manifold shell, extents locked
  return simplifyArrays(V, I, target, 0);
}
