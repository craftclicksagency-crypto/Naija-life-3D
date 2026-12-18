/**
 * Read-only cabin measurement of the fleet's near models (VR02, 18 Dec 2026; docs/assets/vehicle-rigging-vr01.md §10).
 * Ray-casts each model's `body` node in the fleet frame (metres, nose +Z, left +X, tyres on y = 0) and prints what a
 * rig needs: body sides and the cabin centre line, the top profile along the driver's line, the windscreen base
 * (cowl) and beltline, the roof over candidate seats, interior geometry inside the cabin, and for bikes the saddle
 * and handlebar. Nothing is written except the JSON report.
 *
 * Usage: node tools/asset-pipeline/measure-vehicle-cabin.mjs [ids…] [--uploaded] [--out file.json]
 */
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : null;
const ids = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));
// --uploaded: the owner's uploaded cars (uploadedFleet.json) instead of the city fleet
const fleet = JSON.parse(fs.readFileSync(`apps/client/src/world/vehicles/${args.includes('--uploaded') ? 'uploadedFleet' : 'cityFleet'}.json`, 'utf8'));

/** World-space triangles of the nodes whose name matches. */
export async function bodyTriangles(file, match = /^body$/) {
  const doc = await io.read(file);
  const tris = [];
  for (const n of doc.getRoot().listNodes()) {
    if (!match.test(n.getName()) || !n.getMesh()) continue;
    const m = n.getWorldMatrix();
    const tf = (p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    for (const pr of n.getMesh().listPrimitives()) {
      const pos = pr.getAttribute('POSITION'), idx = pr.getIndices();
      const v = (i) => tf(pos.getElement(idx ? idx.getScalar(i) : i, [0, 0, 0]));
      const N = idx ? idx.getCount() : pos.getCount();
      for (let i = 0; i < N; i += 3) tris.push([v(i), v(i + 1), v(i + 2)]);
    }
  }
  const materials = doc.getRoot().listMaterials().map((m) => ({ name: m.getName(), alpha: m.getAlphaMode(), transmission: !!m.getExtension('KHR_materials_transmission') }));
  return { tris, materials, nodes: doc.getRoot().listNodes().map((n) => ({ name: n.getName(), at: n.getWorldMatrix().slice(12, 15) })) };
}
/** Hits of a ray along axis a (0 = x, 1 = y, 2 = z) through p (the other two coordinates), highest first. */
export function hits(tris, a, p) {
  const [i, j] = a === 0 ? [1, 2] : a === 1 ? [0, 2] : [0, 1];
  const outH = [];
  for (const [A, B, C] of tris) {
    const d = (B[j] - C[j]) * (A[i] - C[i]) + (C[i] - B[i]) * (A[j] - C[j]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((B[j] - C[j]) * (p[i] - C[i]) + (C[i] - B[i]) * (p[j] - C[j])) / d;
    const l2 = ((C[j] - A[j]) * (p[i] - C[i]) + (A[i] - C[i]) * (p[j] - C[j])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < 0 || l2 < 0 || l3 < 0) continue;
    outH.push(l1 * A[a] + l2 * B[a] + l3 * C[a]);
  }
  return outH.sort((x, y) => y - x);
}
/** Extreme (max or min) of coordinate v over a 5 cm grid of coordinates (a, b): the shell seen along v. */
function shellGrid(tris, a, b, v, lo, hi, useMax) {
  const S = 0.05, na = Math.ceil((hi[0] - lo[0]) / S) + 1, nb = Math.ceil((hi[1] - lo[1]) / S) + 1;
  const g = new Float32Array(na * nb).fill(useMax ? -Infinity : Infinity);
  for (const T of tris) {
    const [A, B, C] = T;
    const d = (B[b] - C[b]) * (A[a] - C[a]) + (C[a] - B[a]) * (A[b] - C[b]);
    if (Math.abs(d) < 1e-12) continue;
    const ia0 = Math.max(0, Math.ceil((Math.min(A[a], B[a], C[a]) - lo[0]) / S - 0.5)), ia1 = Math.min(na - 1, Math.floor((Math.max(A[a], B[a], C[a]) - lo[0]) / S - 0.5));
    const ib0 = Math.max(0, Math.ceil((Math.min(A[b], B[b], C[b]) - lo[1]) / S - 0.5)), ib1 = Math.min(nb - 1, Math.floor((Math.max(A[b], B[b], C[b]) - lo[1]) / S - 0.5));
    for (let i = ia0; i <= ia1; i++) for (let j = ib0; j <= ib1; j++) {
      const x = lo[0] + (i + 0.5) * S, z = lo[1] + (j + 0.5) * S;
      const l1 = ((B[b] - C[b]) * (x - C[a]) + (C[a] - B[a]) * (z - C[b])) / d, l2 = ((C[b] - A[b]) * (x - C[a]) + (A[a] - C[a]) * (z - C[b])) / d, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const y = l1 * A[v] + l2 * B[v] + l3 * C[v], k = i * nb + j;
      if (useMax ? y > g[k] : y < g[k]) g[k] = y;
    }
  }
  return (pa, pb) => { const i = Math.floor((pa - lo[0]) / S), j = Math.floor((pb - lo[1]) / S); if (i < 0 || j < 0 || i >= na || j >= nb) return null; const y = g[i * nb + j]; return Number.isFinite(y) ? y : null; };
}
/** Top surface height on a 5 cm grid over x, z (max y of the triangles covering each cell centre). */
function topGrid(tris, W, L) {
  const S = 0.05, nx = Math.ceil(W / S) + 4, nz = Math.ceil(L / S) + 4, x0 = -W / 2 - 2 * S, z0 = -L / 2 - 2 * S;
  const g = new Float32Array(nx * nz).fill(-Infinity);
  for (const [A, B, C] of tris) {
    const ix0 = Math.max(0, Math.ceil((Math.min(A[0], B[0], C[0]) - x0) / S - 0.5)), ix1 = Math.min(nx - 1, Math.floor((Math.max(A[0], B[0], C[0]) - x0) / S - 0.5));
    const iz0 = Math.max(0, Math.ceil((Math.min(A[2], B[2], C[2]) - z0) / S - 0.5)), iz1 = Math.min(nz - 1, Math.floor((Math.max(A[2], B[2], C[2]) - z0) / S - 0.5));
    const d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
    if (Math.abs(d) < 1e-12) continue;
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const x = x0 + (ix + 0.5) * S, z = z0 + (iz + 0.5) * S;
      const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / d, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / d, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const y = l1 * A[1] + l2 * B[1] + l3 * C[1];
      if (y > g[ix * nz + iz]) g[ix * nz + iz] = y;
    }
  }
  return (x, z) => { const ix = Math.floor((x - x0) / S), iz = Math.floor((z - z0) / S); if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) return null; const v = g[ix * nz + iz]; return v === -Infinity ? null : v; };
}
const r3 = (x) => Math.round(x * 1000) / 1000;

const report = {};
for (const e of Object.values(fleet)) {
  if (ids.length && !ids.includes(e.id)) continue;
  const { tris, nodes, materials } = await bodyTriangles('apps/client/public' + e.near.file);
  const { length: L, width: W, height: H } = e.size;
  const bike = e.id.startsWith('bike');
  const front = e.wheels.find((w) => w.id === 'FL'), rear = e.wheels.find((w) => w.id === 'RL');
  // body sides at three heights, between the axles
  const sides = [];
  for (const z of [front.hub[2] - 0.6, (front.hub[2] + rear.hub[2]) / 2, rear.hub[2] + 0.5])
    for (const f of [0.35, 0.45, 0.55]) {
      const h = hits(tris, 0, [0, f * H, z]);
      if (h.length >= 2) sides.push({ z: r3(z), y: r3(f * H), plus: r3(h[0]), minus: r3(h[h.length - 1]) });
    }
  const cabinCentreX = sides.length ? r3(sides.reduce((s, x) => s + (x.plus + x.minus) / 2, 0) / sides.length) : 0;
  // top profile along the driver's line (cars) or the centre line (bikes)
  const lineX = bike ? 0 : cabinCentreX + 0.36;
  const profile = [];
  for (let z = L / 2; z >= -L / 2; z -= 0.05) { const h = hits(tris, 1, [lineX, 0, z]); profile.push({ z: r3(z), top: h.length ? r3(h[0]) : null, n: h.length }); }
  // windscreen base: going rearward from the front axle, the first steep rise (> 0.45 m per metre) of the top
  let cowl = null;
  for (let k = 1; k < profile.length; k++) {
    const a = profile[k - 1], b = profile[k];
    if (a.top == null || b.top == null || b.z > front.hub[2] - 0.05) continue; // the windscreen base is behind the front axle
    if ((b.top - a.top) / 0.05 > 0.45 && b.top > H * 0.5) { cowl = { z: a.z, y: a.top }; break; }
  }
  const top = topGrid(tris, W, L);
  const roofAt = (x, z) => { const v = top(x, z); return v == null ? null : r3(v); };
  // interior: triangles at least 8 cm inside the shell on every side (left, right, top and bottom), in the cabin
  const lo = [-W / 2 - 0.1, -L / 2 - 0.1], hi = [W / 2 + 0.1, L / 2 + 0.1], yz = [[-0.1, -L / 2 - 0.1], [H + 0.1, L / 2 + 0.1]];
  const leftX = shellGrid(tris, 1, 2, 0, yz[0], yz[1], true), rightX = shellGrid(tris, 1, 2, 0, yz[0], yz[1], false);
  const under = shellGrid(tris, 0, 2, 1, lo, hi, false);
  const inner = { total: 0, cabin: 0, byZ: {}, byY: {} };
  const IN = 0.08;
  const zCab = [rear.hub[2] + 0.3, (cowl?.z ?? front.hub[2]) - 0.1];
  for (const t of tris) {
    const c = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
    if (c[2] > front.hub[2] + 0.3 || c[2] < rear.hub[2] - 0.6) continue;
    const lx = leftX(c[1], c[2]), rx = rightX(c[1], c[2]), tp = top(c[0], c[2]), bt = under(c[0], c[2]);
    if (lx == null || rx == null || tp == null || bt == null) continue;
    if (c[0] > lx - IN || c[0] < rx + IN || c[1] > tp - IN || c[1] < bt + IN) continue;
    inner.total++;
    if (c[2] > zCab[0] && c[2] < zCab[1]) inner.cabin++;
    const zb = (Math.round(c[2] * 2) / 2).toFixed(1), yb = (Math.round(c[1] * 4) / 4).toFixed(2);
    inner.byZ[zb] = (inner.byZ[zb] ?? 0) + 1; inner.byY[yb] = (inner.byY[yb] ?? 0) + 1;
  }
  const rec = {
    id: e.id, name: e.name, size: e.size, wheelBase: e.wheelBase, track: e.track,
    hubs: Object.fromEntries(e.wheels.map((w) => [w.id, w.hub])),
    pivots: Object.fromEntries(e.wheels.map((w) => { const n = nodes.find((x) => x.name === 'wheel_' + w.id || x.name === 'steer_' + w.id); return [w.id, n ? r3(Math.hypot(...n.at.map((v, i) => v - w.hub[i]))) : 'missing']; })),
    nodes: nodes.map((n) => n.name).filter((n) => !/^Bone/.test(n)),
    sides, cabinCentreX, cowl, interior: inner, materials,
    roofPeak: r3(Math.max(...profile.filter((p) => p.top != null).map((p) => p.top))),
    profile: profile.filter((_, k) => k % 4 === 0).map((p) => [p.z, p.top]),
    // every surface a vertical ray meets along each seat line (x = cabin centre ± 0.38), top first: roof, then (in a
    // modelled cabin) headrest, cushion and floor, and last the underside; one hit pair only means a closed shell
    seatLines: bike ? null : Object.fromEntries([1, -1].map((s) => {
      const x = cabinCentreX + s * 0.38, step = L > 6 ? 0.5 : 0.15, rows = [];
      for (let z = (cowl?.z ?? front.hub[2]) + 0.1; z >= rear.hub[2] - 0.3; z -= step) {
        const h = hits(tris, 1, [x, 0, z]).filter((y, k, a) => k === 0 || a[k - 1] - y > 0.015);
        rows.push([r3(z), h.map((y) => Math.round(y * 100) / 100)]);
      }
      return [s > 0 ? 'plusX' : 'minusX', rows];
    })),
  };
  if (bike) {
    // saddle: lowest top along the centre line between the wheels, behind the tank; handlebar: highest grips near the fork
    const between = profile.filter((p) => p.top != null && p.z < front.hub[2] - 0.35 && p.z > rear.hub[2] + 0.1);
    const saddle = between.reduce((m, p) => (p.top < m.top ? p : m), between[0]);
    let bar = null;
    for (let z = front.hub[2] - 0.05; z > front.hub[2] - 0.75; z -= 0.03)
      for (const x of [0.38, 0.34, 0.3, 0.26]) { const h = hits(tris, 1, [x, 0, z]); if (h.length && h[0] > H * 0.7 && (!bar || h[0] > bar.y)) bar = { x, y: r3(h[0]), z: r3(z) }; }
    let peg = null;
    for (let z = rear.hub[2] + 0.75; z > rear.hub[2] + 0.1; z -= 0.03) { const h = hits(tris, 0, [0, 0.33, z]); if (h.length >= 2 && (!peg || h[0] > peg.x)) peg = { x: r3(h[0]), y: 0.33, z: r3(z) }; }
    Object.assign(rec, { saddle, handlebar: bar, peg });
  }
  report[e.id] = rec;
  const brief = { id: e.id, cx: cabinCentreX, cowl, roofPeak: rec.roofPeak, interior: inner.total, cabinInterior: inner.cabin, glass: materials.map((m) => m.alpha + (m.transmission ? '+T' : '')).join(','), ...(bike ? { saddle: rec.saddle, bar: rec.handlebar, peg: rec.peg } : {}) };
  console.log(JSON.stringify(brief));
}
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 1));
