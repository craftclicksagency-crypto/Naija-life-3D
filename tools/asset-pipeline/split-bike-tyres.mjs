/**
 * Makes the motorcycles' tyres turn with their wheels (owner's report, 19 Dec 2026).
 *
 *   node tools/asset-pipeline/split-bike-tyres.mjs        (run once, after rig-city-fleet.mjs / build-vehicle-lods.mjs)
 *
 * rig-city-fleet.mjs rolls only the rims of the two bikes: the front tyre stayed in the fork part and the rear tyre in the
 * body, so the rubber never turned. This gives the rim part (`rim_FL`, `rim_RL`) of the near, far, LOD 0 and LOD 1 models the
 * whole tyre. LOD 2 and 3 are one mesh without wheels.
 *
 * Under the mudguard and beside the swingarm the rubber is fused with them, and came round ragged once it turned. So the tyre
 * is its own clean lower quarter, repeated four times about the axle: the owner's shape and texture, nothing redrawn. Each
 * copy is brought to the radius at the road, because the source wheels are not quite round about their hubs.
 *
 * A triangle is tyre when it lies, corners included, inside the tyre's measured profile: for each radius, how far the rubber reaches along the
 * axle, taken from the half of the wheel with nothing around it (towards the ground and away from the fork or swingarm).
 * Fork, mudguard, chain and swingarm lie outside that profile and stay where they are. A model already split is left alone.
 */
import fs from 'node:fs';
import { dequantize, joinPrimitives, compactPrimitive, transformPrimitive, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { io } from './vehicle-lib.mjs';

const PUBLIC = 'apps/client/public', MANIFEST = 'apps/client/src/world/vehicles/cityFleet.json';
/** Wheel axes, as in rig-city-fleet.mjs, and where the rims end (share of the tyre radius). */
const AXES = { bike_city: [[1, -.23, -.25], [1, -.13, .015]], bike_sport: [[1, 0, 0], [1, 0, 0]] };
const RIM = [.74, .72], BIN = .02, MARGIN = .004;
await MeshoptEncoder.ready;
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));

const frames = (entry) => entry.wheels.map((w, i) => {
  const axis = new Vector3(...AXES[entry.id][i]).normalize(), down = new Vector3(0, -1, 0).addScaledVector(axis, axis.y).normalize();
  return { id: w.id, hub: new Vector3(...w.hub), radius: w.radius, width: w.width, axis, down, ahead: new Vector3().crossVectors(down, axis) };
});
const meshNode = (doc, name) => doc.getRoot().listNodes().find((n) => n.getName() === name && n.getMesh());
/** Each triangle's centre in a wheel's frame: share of the radius, distance along the axle, share downwards; `far` is its outermost corner, `wide` its corners' reach along the axle. */
function* triangles(node, w) {
  const m = new Matrix4().fromArray(node.getWorldMatrix()), p = node.getMesh().listPrimitives()[0], P = p.getAttribute('POSITION'), I = p.getIndices().getArray(), v = [0, 1, 2].map(() => new Vector3()), c = new Vector3(), e = [];
  for (let i = 0; i < I.length; i += 3) {
    c.set(0, 0, 0); let far = 0; const along = [];
    v.forEach((q, k) => { q.fromArray(P.getElement(I[i + k], e)).applyMatrix4(m).sub(w.hub); c.add(q); const a = q.dot(w.axis); along.push(a); far = Math.max(far, Math.sqrt(Math.max(0, q.lengthSq() - a * a)) / w.radius); }); c.divideScalar(3);
    const a = c.dot(w.axis), r = Math.sqrt(Math.max(0, c.lengthSq() - a * a));
    yield { i, far, wide: [Math.min(...along), Math.max(...along)], a, r: r / w.radius, low: c.dot(w.down) / Math.max(1e-6, r), angle: Math.atan2(c.dot(w.ahead), c.dot(w.down)) };
  }
}
/** Half of the clean arc used, from straight down, with a little overlap so the copies leave no gap. */
const QUARTER = Math.PI / 4 + .05;
/** Scales the arc's points out or in so its outer edge keeps the radius it has at the road all along. */
function roundOff(part, w) {
  const P = part.getAttribute('POSITION'), e = [], q = new Vector3(), pts = [];
  for (let i = 0; i < P.getCount(); i++) { q.fromArray(P.getElement(i, e)).sub(w.hub); const a = q.dot(w.axis), d = q.dot(w.down), f = q.dot(w.ahead); pts.push({ i, a, r: Math.hypot(d, f), g: Math.atan2(f, d) }); }
  // the outer edge over nine slices of the arc, then a straight line through it on each side of the bottom
  const edge = Array.from({ length: 9 }, (_, k) => { const g = (k / 4 - 1) * QUARTER * .95, near = pts.filter((x) => Math.abs(x.g - g) < QUARTER / 5); return { g, r: Math.max(0, ...near.map((x) => x.r)) }; }).filter((x) => x.r > w.radius * .9);
  const road = edge.reduce((b, x) => (Math.abs(x.g) < Math.abs(b.g) ? x : b)).r, at = (g) => { let j = edge.findIndex((x) => x.g > g); if (j < 0) j = edge.length - 1; if (j === 0) j = 1; const [a, b] = [edge[j - 1], edge[j]], k = Math.min(1, Math.max(0, (g - a.g) / (b.g - a.g))); return a.r + (b.r - a.r) * k; };
  for (const x of pts) { const k = road / at(x.g), r = x.r * k; q.copy(w.hub).addScaledVector(w.axis, x.a).addScaledVector(w.down, Math.cos(x.g) * r).addScaledVector(w.ahead, Math.sin(x.g) * r); P.setElement(x.i, q.toArray()); }
}
const holder = (i) => (i === 0 ? 'front_fork_and_tyre' : 'body');

/** For each radius bin, the rubber's reach to each side along the axle, in the clear lower part of the wheel. */
function profileOf(doc, w, i) {
  const bins = Array.from({ length: Math.ceil(1.2 / BIN) }, () => []), clear = [];
  for (const t of triangles(meshNode(doc, holder(i)), w)) if (t.low > .55 && t.r > RIM[i] - .02 && t.r < 1.06 && Math.abs(t.a) < w.width / 2 + .02) { bins[Math.floor(t.r / BIN)].push(t.a); clear.push(t); }
  // the corners of the clear rubber give its true outer radius and width
  const limits = { far: Math.max(...clear.map((t) => t.far)) + .004, from: Math.min(...clear.map((t) => t.wide[0])) - MARGIN, to: Math.max(...clear.map((t) => t.wide[1])) + MARGIN };
  return Object.assign(bins.map((b) => { if (b.length < 4) return null; b.sort((x, y) => x - y); return [b[Math.floor(b.length * .01)], b[Math.ceil(b.length * .99) - 1]]; }), { limits });
}

function split(doc, entry, profiles) {
  const out = {};
  frames(entry).forEach((w, i) => {
    const from = meshNode(doc, holder(i)), rim = meshNode(doc, 'rim_' + w.id), prim = from.getMesh().listPrimitives()[0], I = prim.getIndices().getArray(), tyre = [], rest = [];
    // no corner may reach past the widest part of the tyre: such a triangle belongs to the mudguard or fork and would sweep round
    const { limits } = profiles[i];
    for (const t of triangles(from, w)) {
      const b = profiles[i][Math.floor(t.r / BIN)];
      const is = b && t.r > RIM[i] && t.far < limits.far && t.a > b[0] - MARGIN && t.a < b[1] + MARGIN && t.wide[0] > limits.from && t.wide[1] < limits.to;
      if (is && Math.abs(t.angle) > QUARTER) continue; // fused part of the tyre: the copies of the clean quarter take its place
      (is ? tyre : rest).push(I[t.i], I[t.i + 1], I[t.i + 2]);
    }
    const part = prim.clone(), buffer = doc.getRoot().listBuffers()[0], index = (a) => doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(Uint32Array.from(a));
    for (const s of prim.listSemantics()) part.setAttribute(s, prim.getAttribute(s).clone());
    part.setIndices(index(tyre)); compactPrimitive(part);
    transformPrimitive(part, new Matrix4().fromArray(from.getWorldMatrix()).elements);
    roundOff(part, w);
    const toRim = new Matrix4().fromArray(rim.getWorldMatrix()).invert(), hub = new Matrix4().makeTranslation(...w.hub.toArray()), back = hub.clone().invert();
    const copies = [0, 1, 2, 3].map((k) => {
      const c = part.clone(); for (const s of part.listSemantics()) c.setAttribute(s, part.getAttribute(s).clone()); c.setIndices(part.getIndices().clone());
      transformPrimitive(c, toRim.clone().multiply(hub).multiply(new Matrix4().makeRotationAxis(w.axis, k * Math.PI / 2)).multiply(back).elements);
      return c;
    });
    const old = rim.getMesh().listPrimitives()[0], joined = joinPrimitives([old, ...copies]);
    rim.getMesh().removePrimitive(old).addPrimitive(joined);
    prim.setIndices(index(rest)); compactPrimitive(prim);
    out[w.id] = tyre.length / 3;
  });
  return out;
}
const count = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
const partTriangles = (doc) => Object.fromEntries(doc.getRoot().listScenes()[0].listChildren().map((n) => { let t = 0; n.traverse((x) => { for (const p of x.getMesh()?.listPrimitives() ?? []) t += p.getIndices().getCount() / 3; }); return [n.getName(), t]; }));

for (const id of Object.keys(AXES)) {
  const entry = manifest[id], records = [entry.near, entry.far, entry.lods[0], entry.lods[1]];
  const near = await io.read(PUBLIC + entry.near.file); await near.transform(dequantize());
  // the rims alone reach about 0.77 of the radius: a rim part out to the tread has been split already
  const done = [...triangles(meshNode(near, 'rim_FL'), frames(entry)[0])].some((t) => t.r > .9);
  if (done) { console.log(id, 'already split'); continue; }
  const profiles = frames(entry).map((w, i) => profileOf(near, w, i));
  console.log(id, 'tyre limits', JSON.stringify(profiles.map((p) => p.limits)));
  for (const rec of records) {
    const doc = await io.read(PUBLIC + rec.file); await doc.transform(dequantize());
    const before = count(doc), moved = split(doc, entry, profiles);
    const after = count(doc); if (Math.abs(after - before) > Math.max(before * .03, 1200)) throw new Error(`${rec.file}: ${before} triangles became ${after}`);
    rec.triangles = after;
    await doc.transform(prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const glb = await io.writeBinary(doc);
    fs.writeFileSync(PUBLIC + rec.file, glb);
    rec.MB = +(glb.byteLength / 1e6).toFixed(5);
    if (rec.partTriangles) rec.partTriangles = partTriangles(doc);
    console.log(rec.file.split('/').pop().padEnd(24), before, '->', after, 'triangles, clean quarter', JSON.stringify(moved), rec.MB.toFixed(2), 'MB');
  }
  entry.mid = { ...entry.near };
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
