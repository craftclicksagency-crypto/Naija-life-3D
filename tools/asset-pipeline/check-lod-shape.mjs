// Shape check of the optimised levels (F08.2-B.1, 18 Dec 2026): how far the original surface lies from each level.
// Triangle counts and extents cannot see a crumpled body (Onyx Touring LOD 1, first build: in budget, extents exact,
// roof and doors collapsed). Samples points on the near model, area-weighted with a fixed seed, and measures the
// distance to the closest point of the level. Only points with open sky count (most of 12 rays leave the car), so
// removed cabin parts do not.
//   node tools/asset-pipeline/check-lod-shape.mjs [<vehicle id> ...] [--json out.json]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { io } from './vehicle-lib.mjs';

const PUBLIC = 'apps/client/public';
const el = [];
/** Every triangle of a GLB in the car's frame, as a BVH; `part` (a node name pattern) limits it to those nodes. */
export async function surface(file, part = null) {
  const doc = await io.read(PUBLIC + file), P = [];
  const v = new THREE.Vector3(), m = new THREE.Matrix4();
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh() || (part && !part.test(node.getName()))) continue;
    m.fromArray(node.getWorldMatrix());
    for (const prim of node.getMesh().listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      for (const i of prim.getIndices().getArray()) { pos.getElement(i, el); v.fromArray(el).applyMatrix4(m); P.push(v.x, v.y, v.z); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  g.setIndex([...Array(P.length / 3).keys()]);
  return { pos: Float32Array.from(P), bvh: new MeshBVH(g) };
}
/** Area-weighted points of the outer surface (deterministic). */
export function outerPoints({ pos, bvh }, count = 6000) {
  let seed = 1; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const n = pos.length / 9, cum = new Float64Array(n), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3();
  let sum = 0;
  for (let t = 0; t < n; t++) { a.fromArray(pos, t * 9); b.fromArray(pos, t * 9 + 3); c.fromArray(pos, t * 9 + 6); sum += x.subVectors(b, a).cross(y.subVectors(c, a)).length(); cum[t] = sum; }
  const dirs = Array.from({ length: 12 }, (_, i) => { const h = 1 - (2 * i + 1) / 12, r = Math.sqrt(1 - h * h), f = i * 2.399963; return new THREE.Vector3(r * Math.cos(f), h, r * Math.sin(f)); });
  const out = [], ray = new THREE.Ray();
  for (let k = 0; k < count; k++) {
    const r = rnd() * sum; let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    a.fromArray(pos, lo * 9); b.fromArray(pos, lo * 9 + 3); c.fromArray(pos, lo * 9 + 6);
    let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const p = a.clone().addScaledVector(x.subVectors(b, a), u).addScaledVector(y.subVectors(c, a), w);
    let open = 0;
    for (const d of dirs) { ray.origin.copy(p).addScaledVector(d, 1e-3); ray.direction.copy(d); if (!bvh.raycastFirst(ray, THREE.DoubleSide)) open++; }
    if (open >= 4) out.push(p);
  }
  return out;
}
/** Distances in metres from the points to the surface: mean, 99th percentile, largest. */
export function deviation(points, { bvh }) {
  const d = points.map((p) => bvh.closestPointToPoint(p, {}).distance).sort((p, q) => p - q);
  return { mean: d.reduce((s, x) => s + x, 0) / d.length, p99: d[Math.floor(d.length * 0.99)], max: d.at(-1) };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fleet = JSON.parse(fs.readFileSync(process.env.NAIJA_FLEET_MANIFEST ?? 'apps/client/src/world/vehicles/cityFleet.json', 'utf8'));
  const argv = process.argv.slice(2), j = argv.indexOf('--json'), jsonOut = j >= 0 ? argv.splice(j, 2)[1] : null;
  const ids = argv.length ? argv : Object.keys(fleet).filter((id) => fleet[id].lods), report = {};
  for (const id of ids) {
    const points = outerPoints(await surface(fleet[id].near.file));
    report[id] = [];
    for (const [i, l] of [fleet[id].far, ...fleet[id].lods].entries()) {
      const d = deviation(points, await surface(l.file)), name = i ? `lod${i - 1}` : 'far';
      report[id].push({ level: name, ...Object.fromEntries(Object.entries(d).map(([k, x]) => [k + 'Mm', +(x * 1000).toFixed(1)])) });
      console.log(`${id.padEnd(11)} ${name}  mean ${(d.mean * 1000).toFixed(1)} mm  p99 ${(d.p99 * 1000).toFixed(1)} mm  max ${(d.max * 1000).toFixed(1)} mm`);
    }
  }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
}
