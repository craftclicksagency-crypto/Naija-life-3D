/**
 * Finds the moving parts of a normalised vehicle (vehicle-lib.mjs loadNormalised: metres, nose +Z, up +Y,
 * centred on X/Z, tyres on y = 0), when the source does not name them: most supplied cars merge all four
 * wheels into one mesh per material.
 *
 *  - Every triangle primitive is split into connected pieces (triangles sharing a position).
 *  - Tyres: round pieces touching the ground at the four corners. Each corner's hub is the centre of its
 *    tyre, and every piece that fits inside that wheel's cylinder (tyre, rim, disc, nut) belongs to it.
 *  - Steering wheel: a thin, ring-sized piece at dashboard height in front of a front seat; its turning
 *    axis is the direction across which the piece is thinnest (principal axes of its vertices).
 *
 * detectParts() returns, per primitive, which triangles go to which part, plus the measured hubs and the
 * steering wheel (or null when none is found reliably). Usage (report only):
 *   node tools/asset-pipeline/vehicle-detect.mjs <fleet id ...>
 */
import { getBounds } from '@gltf-transform/functions';

const Q = 1e-4; // 0.1 mm: vertices closer than this are the same point (UV and normal seams split them)

/** Connected pieces of one primitive: { tris: Int32Array of triangle indices, min, max, n }[]. */
function pieces(prim) {
  const pos = prim.getAttribute('POSITION');
  const idx = prim.getIndices();
  const nv = pos.getCount();
  const tri = idx ? idx.getArray() : Uint32Array.from({ length: nv }, (_, i) => i);
  const nt = Math.floor(tri.length / 3);
  // weld positions to ids
  const id = new Int32Array(nv);
  const map = new Map();
  const el = [0, 0, 0];
  const P = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    pos.getElement(i, el);
    P.set(el, i * 3);
    const k = `${Math.round(el[0] / Q)},${Math.round(el[1] / Q)},${Math.round(el[2] / Q)}`;
    let v = map.get(k);
    if (v === undefined) map.set(k, (v = map.size));
    id[i] = v;
  }
  // union-find over welded vertices
  const parent = Int32Array.from({ length: map.size }, (_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t < nt; t++) {
    const a = find(id[tri[t * 3]]), b = find(id[tri[t * 3 + 1]]), c = find(id[tri[t * 3 + 2]]);
    if (a !== b) parent[b] = a;
    const a2 = find(a);
    if (a2 !== find(c)) parent[find(c)] = a2;
  }
  const groups = new Map();
  for (let t = 0; t < nt; t++) {
    const r = find(id[tri[t * 3]]);
    let g = groups.get(r);
    if (!g) groups.set(r, (g = { list: [], min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }));
    g.list.push(t);
    for (let k = 0; k < 3; k++) {
      const v = tri[t * 3 + k];
      for (let d = 0; d < 3; d++) { const x = P[v * 3 + d]; if (x < g.min[d]) g.min[d] = x; if (x > g.max[d]) g.max[d] = x; }
    }
  }
  return { P, tri, list: [...groups.values()].map((g) => ({ tris: Int32Array.from(g.list), min: g.min, max: g.max, n: g.list.length })) };
}

const ext = (p) => p.max.map((v, i) => v - p.min[i]);
const ctr = (p) => p.max.map((v, i) => (v + p.min[i]) / 2);

/** Eigenvector of the smallest eigenvalue of a symmetric 3×3 matrix (Jacobi). */
function smallestAxis(C) {
  const a = C.map((r) => r.slice());
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-12) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const i = [0, 1, 2].reduce((m, k) => (a[k][k] < a[m][m] ? k : m), 0);
  const v = [V[0][i], V[1][i], V[2][i]];
  const L = Math.hypot(...v) || 1;
  return v.map((x) => x / L);
}

/**
 * Detect the wheels and steering wheel of a normalised document.
 * Returns { wheels: [{ id, hub:[x,y,z], radius, width }], steering: { centre, axis, radius } | null,
 *           assign: Map<prim, Int8Array per triangle: -1 body, 0..3 wheel, 4 steering>, report }.
 */
export function detectParts(doc, opts = {}) {
  // opts.steering === false: no steering-wheel search (the build records a hand-measured one instead; used where
  // the wheel is fused to the dashboard and a rear-seat screen would be taken for it)
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const b = getBounds(scene);
  const W = b.max[0] - b.min[0], L = b.max[2] - b.min[2];
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => p.getMode() === 4);
  const all = [];
  const data = new Map();
  for (const prim of prims) {
    const d = pieces(prim);
    data.set(prim, d);
    for (const pc of d.list) all.push({ prim, ...pc });
  }
  // tyres: round, touching the ground, near a side of the car
  const tyreLike = all.filter((p) => {
    const [ex, ey, ez] = ext(p);
    const [cx] = ctr(p);
    return p.min[1] < 0.08 && ey > 0.4 && ey < 0.95 && ez / ey > 0.7 && ez / ey < 1.3 && ex > 0.06 && ex < 0.5 && Math.abs(cx) > W * 0.22;
  });
  const quadrants = { FL: [1, 1], FR: [-1, 1], RL: [1, -1], RR: [-1, -1] }; // left = +x, front = +z
  const wheels = [];
  for (const [qid, [sx, sz]] of Object.entries(quadrants)) {
    const q = tyreLike.filter((p) => Math.sign(ctr(p)[0]) === sx && Math.sign(ctr(p)[2]) === sz);
    if (!q.length) continue;
    const min = [0, 1, 2].map((k) => Math.min(...q.map((p) => p.min[k])));
    const max = [0, 1, 2].map((k) => Math.max(...q.map((p) => p.max[k])));
    const radius = Math.max(max[1] - min[1], max[2] - min[2]) / 2;
    wheels.push({ id: qid, hub: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], radius, width: max[0] - min[0], xr: [min[0], max[0]], side: sx });
  }
  const assign = new Map(prims.map((p) => [p, new Int8Array(Math.floor(data.get(p).tri.length / 3)).fill(-1)]));
  const counts = wheels.map(() => 0);
  if (wheels.length === 4) {
    for (const p of all) {
      const [cx, cy, cz] = ctr(p), [ex, ey, ez] = ext(p);
      wheels.forEach((w, wi) => {
        const R = w.radius * 1.06;
        // inside the wheel's cylinder (allowing discs and hubs inboard of the tyre)
        const inYZ = Math.abs(cy - w.hub[1]) + ey / 2 <= R && Math.abs(cz - w.hub[2]) + ez / 2 <= R;
        const inboard = w.side > 0 ? [w.xr[0] - 0.22, w.xr[1] + 0.03] : [w.xr[0] - 0.03, w.xr[1] + 0.22];
        const inX = p.min[0] >= inboard[0] && p.max[0] <= inboard[1] && ex < 0.6;
        if (inYZ && inX) { const a = assign.get(p.prim); for (const t of p.tris) a[t] = wi; counts[wi] += p.n; }
      });
    }
  }
  // steering wheel: a thin ring-sized piece at dashboard height, in front of a front seat
  let steering = null;
  const sw = opts.steering === false ? [] : all.filter((p) => {
    const e = ext(p).slice().sort((x, y) => y - x);
    const [cx, cy, cz] = ctr(p);
    return cy > 0.7 && cy < 1.25 && e[0] > 0.28 && e[0] < 0.52 && e[1] > 0.18 && e[2] < 0.32 && Math.abs(cx) > 0.18 && Math.abs(cx) < 0.6 && cz > -0.1 * L && cz < 0.28 * L;
  });
  if (sw.length) {
    const best = sw.reduce((m, p) => (p.n > m.n ? p : m));
    const c0 = ctr(best);
    // the ring plus spokes and hub pieces right around it
    const parts = all.filter((p) => { const c = ctr(p), e = ext(p); return Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]) < 0.2 && Math.max(...e) < 0.55; });
    // principal axes over the ring's vertices
    const pts = [];
    for (const p of parts) { const d = data.get(p.prim); for (const t of p.tris) for (let k = 0; k < 3; k++) { const v = d.tri[t * 3 + k]; pts.push([d.P[v * 3], d.P[v * 3 + 1], d.P[v * 3 + 2]]); } }
    const m = [0, 1, 2].map((k) => pts.reduce((s, q) => s + q[k], 0) / pts.length);
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const q of pts) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += (q[i] - m[i]) * (q[j] - m[j]);
    let axis = smallestAxis(C);
    if (axis[2] < 0) axis = axis.map((x) => -x); // pointing forward, toward the dashboard
    const eb = ext(best).slice().sort((x, y) => y - x);
    // a steering column points forward and up: reject anything that isn't roughly facing the driver
    if (axis[2] > 0.55) {
      steering = { centre: m, axis, radius: eb[0] / 2, side: Math.sign(m[0]) };
      for (const p of parts) { const a = assign.get(p.prim); for (const t of p.tris) if (a[t] === -1) a[t] = 4; }
    }
  }
  const tris = all.reduce((s, p) => s + p.n, 0);
  const report = {
    size: { length: +L.toFixed(3), width: +W.toFixed(3), height: +(b.max[1] - b.min[1]).toFixed(3) },
    wheels: wheels.map((w, i) => ({ id: w.id, hub: w.hub.map((v) => +v.toFixed(3)), radius: +w.radius.toFixed(3), width: +w.width.toFixed(3), tris: counts[i] })),
    wheelBase: wheels.length === 4 ? +((wheels[0].hub[2] + wheels[1].hub[2]) / 2 - (wheels[2].hub[2] + wheels[3].hub[2]) / 2).toFixed(3) : null,
    track: wheels.length === 4 ? +((wheels[0].hub[0] - wheels[1].hub[0] + wheels[2].hub[0] - wheels[3].hub[0]) / 2).toFixed(3) : null,
    steering: steering ? { centre: steering.centre.map((v) => +v.toFixed(3)), axis: steering.axis.map((v) => +v.toFixed(3)), radius: +steering.radius.toFixed(3), drive: steering.side > 0 ? 'left-hand' : 'right-hand' } : null,
    pieces: all.length, tris,
  };
  return { wheels, steering, assign, report };
}

// report mode
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const { FLEET } = await import('./fleet-config.mjs');
  const { loadNormalised } = await import('./vehicle-lib.mjs');
  const only = process.argv.slice(2);
  for (const cfg of FLEET) {
    if (only.length && !only.includes(cfg.id)) continue;
    const { doc } = await loadNormalised(cfg);
    const { report } = detectParts(doc);
    console.log(cfg.id, JSON.stringify(report));
  }
}
