// Run from the repository root: node tools/asset-pipeline/build-adzope-town.mjs ["path/to/dessert town.glb"]
//
// LOCAL GAME ONLY. "dessert town.glb" (the owner's upload) uses a bought asset pack, so nothing made from it may be committed or
// released: the output goes to models/dev-only/, which .gitignore and vite.config.ts keep out (as build-slum-kit.mjs).
//
// 1,272 separate pieces become two meshes, `town` (ground, streets, buildings, rocks) and `props` (everything small: drawn near the
// player only), one primitive per material. Left out: the round sand desert and the wall round it. The ground's faces are named
// `earth` and `road`, so that the game gives them its own red earth instead of sand. Also measures what the game needs to walk and
// drive there (world/town/townPlan.ts TownData): ground heights, solid shapes, ledges.
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { meshopt, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { LEDGE, TOWN_RECT, TOWN_STREETS, worldToTown } from '../../apps/client/src/world/town/townPlan.ts';

const SRC = process.argv[2] ?? 'assets/source/vehicles/dessert town.glb', DIR = 'apps/client/public/models/dev-only';
const CU = 0, CV = -259, BASE = -4.1; // model → town metres: the middle of its buildings, and its ground level
const LEAVE_OUT = /^(SM_Env_Ground_Round_02|Border|Cube)$|SandBrickWall|^SM_Bld_Shop_03__3_$/; // (the last stands exactly inside its twin)
const EARTH = /^SM_Env_(Ground_|SandEdge)/, ROAD = /^SM_Env_DirtRoad/, WALK = /^SM_Env_(Ground_|SandEdge|DirtRoad|Sidewalk)|^SM_Bld_(Plinth|Village_Stairs)/;
const ROCK = /^SM_Env_Rock/, BUILDING = /^SM_Bld_(Shop|Village_House)/, BIG = /^SM_Bld_|^SM_Env_(Ground|SandEdge|DirtRoad|Sidewalk|Rock)/;
const SOFT = /Powerline|Wire|Rug|Papers|Pebbles|Grass|Flower|Plant_|ClothCover|Poster|DownPipe|Sign_|Airconditioner|PowerBox|Antenna|Satellite|Awning|Shutter|Light|Window|Door/i;
/** The same wall painted clean: the model's one burnt-out building. */
const CLEAN = { PolygonMilitary_Mat_02_C: 'PolygonMilitary_Mat_02_A' };

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), src = await io.read(SRC), root = src.getRoot();
const pieces = [];
for (const node of root.listNodes()) {
  const mesh = node.getMesh(), name = node.getName();
  if (!mesh || LEAVE_OUT.test(name)) continue;
  const M = node.getWorldMatrix(), flip = M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5]) < 0;
  for (const p of mesh.listPrimitives()) {
    const mat = p.getMaterial(); if (/SandBrickWall/.test(mat?.getName() ?? '')) continue;
    const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), e = [];
    // (normals by the inverse transpose: the cofactors, so that stretched pieces are lit correctly)
    const K = [M[5] * M[10] - M[6] * M[9], M[6] * M[8] - M[4] * M[10], M[4] * M[9] - M[5] * M[8], M[2] * M[9] - M[1] * M[10], M[0] * M[10] - M[2] * M[8], M[1] * M[8] - M[0] * M[9], M[1] * M[6] - M[2] * M[5], M[2] * M[4] - M[0] * M[6], M[0] * M[5] - M[1] * M[4]], sgn = flip ? -1 : 1;
    for (let i = 0; i < n; i++) {
      P.getElement(i, e);
      for (let r = 0; r < 3; r++) pos[i * 3 + r] = M[r] * e[0] + M[4 + r] * e[1] + M[8 + r] * e[2] + M[12 + r] - [CU, BASE, CV][r];
      if (N) { N.getElement(i, e); const q = [0, 1, 2].map((r) => sgn * (K[r] * e[0] + K[3 + r] * e[1] + K[6 + r] * e[2])), L = Math.hypot(...q) || 1; q.forEach((v, r) => { nor[i * 3 + r] = v / L; }); }
      if (U) uv.set(U.getElement(i, []), i * 2);
    }
    const I = p.getIndices(), idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, i) => i);
    if (flip) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    pieces.push({ name, mat, pos, nor, uv, idx });
  }
}

// plants standing in the middle of a street are left out (cars drive there)
const streets = TOWN_STREETS.map((s) => s.line.map((q) => worldToTown(...q)));
const inStreet = (u, v) => streets.some((l) => l.some((b, i) => { if (!i) return false; const a = l[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(u - a[0] - dx * t, v - a[1] - dz * t) < 2.8; }));
const middle = (p, k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.pos.length; i += 3) { a = Math.min(a, p.pos[i]); b = Math.max(b, p.pos[i]); } return (a + b) / 2; };
const weeds = pieces.filter((p) => /Grass|Flower|Plant/i.test(p.name) && inStreet(middle(p, 0), middle(p, 2)));
for (const p of weeds) pieces.splice(pieces.indexOf(p), 1);
console.log('left out of the streets:', weeds.map((p) => p.name).join(', ') || 'nothing');

// ---- the two meshes
const out = new Document(); out.createExtension(EXTTextureWebP).setRequired(true);
const buffer = out.createBuffer(), scene = out.createScene('adzope-town'), mats = new Map();
const byName = new Map(root.listMaterials().map((m) => [m.getName(), m]));
async function material(key) {
  if (mats.has(key)) return mats.get(key);
  const m = out.createMaterial(key).setRoughnessFactor(1).setMetallicFactor(0);
  if (key !== "earth" && key !== "road" && key !== "plain") {
    const s = byName.get(key === 'rock' ? 'PolygonMilitary_Mat_01_A.002' : key), img = sharp(Buffer.from(s.getBaseColorTexture().getImage())), glass = /Glass/.test(key);
    const { width } = await img.metadata(), px = /01_A|Signs/.test(key) ? 1024 : 512;
    const solid = (await sharp(await img.clone().ensureAlpha().png().toBuffer()).stats()).channels[3].min > 250;
    m.setBaseColorTexture(out.createTexture(key).setMimeType('image/webp').setImage(await img.resize(Math.min(width, px)).webp({ quality: 88 }).toBuffer()));
    m.setDoubleSided(true).setAlphaMode(glass ? 'BLEND' : solid ? 'OPAQUE' : 'MASK'); if (!glass && !solid) m.setAlphaCutoff(0.5);
    if (key === 'rock') m.setBaseColorFactor([0.72, 0.55, 0.45, 1]);
  }
  mats.set(key, m); return m;
}
const report = {};
for (const [id, pick] of [['town', (p) => BIG.test(p.name)], ['props', (p) => !BIG.test(p.name)]]) {
  const groups = new Map();
  for (const p of pieces.filter(pick)) {
    const key = EARTH.test(p.name) ? 'earth' : ROAD.test(p.name) ? 'road' : ROCK.test(p.name) ? 'rock' : CLEAN[p.mat?.getName()] ?? p.mat?.getName() ?? "plain";
    (groups.get(key) ?? groups.set(key, []).get(key)).push(p);
  }
  const mesh = out.createMesh(id); let before = 0, after = 0;
  for (const [key, list] of groups) {
    const n = list.reduce((s, p) => s + p.pos.length / 3, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = []; let o = 0;
    for (const p of list) {
      pos.set(p.pos, o * 3); nor.set(p.nor, o * 3); uv.set(p.uv, o * 2);
      let t = p.idx; before += t.length / 3;
      if (id === 'props' && t.length > 900) t = MeshoptSimplifier.simplify(t, p.pos, 3, Math.floor(t.length / 6) * 3, 0.02, ['LockBorder'])[0];
      after += t.length / 3; for (const i of t) idx.push(o + i);
      o += p.pos.length / 3;
    }
    if (key === 'earth' || key === 'road') for (let i = 0; i < n; i++) { uv[2 * i] = pos[3 * i] / 7; uv[2 * i + 1] = pos[3 * i + 2] / 7; }
    // only the vertices used
    const map = new Map(), use = []; const ix = Uint32Array.from(idx, (i) => map.get(i) ?? (map.set(i, use.length), use.push(i) - 1));
    const take = (a, k) => { const r = new Float32Array(use.length * k); use.forEach((i, j) => { for (let q = 0; q < k; q++) r[j * k + q] = a[i * k + q]; }); return r; };
    const acc = (type, a) => out.createAccessor().setType(type).setArray(a).setBuffer(buffer);
    mesh.addPrimitive(out.createPrimitive().setMaterial(await material(key)).setAttribute('POSITION', acc('VEC3', take(pos, 3))).setAttribute('NORMAL', acc('VEC3', take(nor, 3))).setAttribute('TEXCOORD_0', acc('VEC2', take(uv, 2))).setIndices(acc('SCALAR', use.length < 65536 ? Uint16Array.from(ix) : ix)));
  }
  scene.addChild(out.createNode(id).setMesh(mesh)); report[id] = { draws: groups.size, trianglesBefore: before, triangles: after };
}
await out.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
fs.mkdirSync(DIR, { recursive: true }); await io.registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${DIR}/adzope-town.glb`, out);

// ---- the ground: the highest walkable face over each half-metre cell
const STEP = 0.5, [u0, v0, u1, v1] = TOWN_RECT, nu = Math.round((u1 - u0) / STEP), nv = Math.round((v1 - v0) / STEP), H = new Float32Array(nu * nv), R = new Uint8Array(nu * nv);
const low = (p) => { let y = Infinity; for (let i = 1; i < p.pos.length; i += 3) y = Math.min(y, p.pos[i]); return y; };
const TERRACE = 6.2; // the highest street; sand drawn on roofs is above it
for (const p of pieces) if (WALK.test(p.name) && low(p) < TERRACE) for (let t = 0; t < p.idx.length; t += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((r) => p.pos[p.idx[t + k] * 3 + r])), D = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(D) < 1e-9 || Math.abs(ny) < 0.55 * Math.hypot(nx, ny, nz)) continue;
  const lo = (k, s, m) => Math.max(0, Math.floor((Math.min(a[k], b[k], c[k]) - s) / STEP - 0.5)), hi = (k, s, m) => Math.min(m - 1, Math.ceil((Math.max(a[k], b[k], c[k]) - s) / STEP));
  for (let j = lo(2, v0); j <= hi(2, v0, nv); j++) for (let i = lo(0, u0); i <= hi(0, u0, nu); i++) {
    const x = u0 + (i + 0.5) * STEP, z = v0 + (j + 0.5) * STEP, l = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / D, m = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / D;
    if (l < -1e-4 || m < -1e-4 || l + m > 1.0001) continue;
    const y = l * a[1] + m * b[1] + (1 - l - m) * c[1], k = j * nu + i;
    if (y > H[k]) H[k] = y; if (ROAD.test(p.name) && y >= H[k] - 0.12) R[k] = 1;
  }
}
const hAt = (u, v) => { const i = Math.floor((u - u0) / STEP), j = Math.floor((v - v0) / STEP); return i < 0 || j < 0 || i >= nu || j >= nv ? 0 : H[j * nu + i]; };

// ---- solids: what stands between 0.3 and 1.8 m over the ground under it, as convex outlines (one per separate part)
const clip = (poly, y, keepAbove) => { const r = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], ia = keepAbove ? a[1] >= y : a[1] <= y, ib = keepAbove ? b[1] >= y : b[1] <= y; if (ia) r.push(a); if (ia !== ib) { const t = (y - a[1]) / (b[1] - a[1]); r.push([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t)); } }); return r; };
const hull = (pts) => { const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && x(h[h.length - 2], h[h.length - 1], q) <= 1e-3) h.pop(); h.push(q); } h.pop(); return h; }; return [...half(s), ...half(s.reverse())]; };
const r2 = (v) => Math.round(v * 100) / 100, solids = [];
for (const name of new Set(pieces.map((p) => p.name))) {
  if (WALK.test(name) || (SOFT.test(name) && !BUILDING.test(name)) || LEAVE_OUT.test(name)) continue;
  const tris = pieces.filter((p) => p.name === name).flatMap((p) => Array.from({ length: p.idx.length / 3 }, (_, t) => [0, 1, 2].map((k) => [0, 1, 2].map((r) => p.pos[p.idx[3 * t + k] * 3 + r]))));
  const all = tris.flat(), cu = (Math.min(...all.map((q) => q[0])) + Math.max(...all.map((q) => q[0]))) / 2, cv = (Math.min(...all.map((q) => q[2])) + Math.max(...all.map((q) => q[2]))) / 2, top = Math.max(...all.map((q) => q[1]));
  const bottom = Math.min(...all.map((q) => q[1])), g = BUILDING.test(name) ? Math.max(0, bottom) : hAt(cu, cv);
  if (bottom > g + 1.6 || top < g + 0.45) continue;
  const tree = /Tree|palm/i.test(name), slice = tris.map((t) => clip(clip(t, g + 0.3, true), g + (tree ? 0.8 : 1.8), false)).filter((q) => q.length > 2);
  // separate parts (an arch has two legs): joined where they share a point
  const id = new Map(), par = [], find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const key = (q) => `${Math.round(q[0] * 20)},${Math.round(q[1] * 20)},${Math.round(q[2] * 20)}`, sets = slice.map((q) => q.map((c) => { const k = key(c); if (!id.has(k)) { id.set(k, par.length); par.push(par.length); } return id.get(k); }));
  sets.forEach((s) => s.forEach((i) => { par[find(i)] = find(s[0]); }));
  const parts = new Map(); slice.forEach((q, i) => { const k = BUILDING.test(name) ? 0 : find(sets[i][0]); (parts.get(k) ?? parts.set(k, []).get(k)).push(...q.map((c) => [c[0], c[2]])); });
  for (const pts of parts.values()) {
    const h = hull(pts); if (h.length < 3) continue;
    const w = Math.max(...h.map((q) => q[0])) - Math.min(...h.map((q) => q[0])), d = Math.max(...h.map((q) => q[1])) - Math.min(...h.map((q) => q[1]));
    if (Math.max(w, d) < 0.2) continue;
    // few points: those that turn the outline
    const p = h.filter((q, i) => { const a = h[(i + h.length - 1) % h.length], b = h[(i + 1) % h.length]; return Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > 0.02; });
    solids.push({ p: (p.length > 2 ? p : h).map((q) => q.map(r2)), y0: r2(g), y1: r2(tree ? g + 3 : top), n: BUILDING.test(name) ? 'Building' : ROCK.test(name) ? 'Rock' : tree ? 'Tree' : 'Wall' });
  }
}

// ---- ledges: edges between cells where the ground jumps, joined into runs
const ledges = [];
const run = (len, across, pair, seg) => { for (let a = 0; a < across; a++) { let s = null; for (let i = 0; i <= len; i++) { const q = i < len ? pair(i, a) : null, lo = q ? Math.min(...q) : 0, hi = q ? Math.max(...q) : 0, is = !!q && hi - lo > LEDGE; if (s && (!is || Math.abs(hi - s.hi) > 0.15 || Math.abs(lo - s.lo) > 0.6)) { ledges.push([...seg(s.i, i, a), r2(s.lo), r2(s.hi)]); s = null; } if (is && !s) s = { i, lo, hi }; } } };
run(nv, nu - 1, (j, i) => [H[j * nu + i], H[j * nu + i + 1]], (a, b, i) => { const u = u0 + (i + 1) * STEP; return [u, v0 + a * STEP, u, v0 + b * STEP]; });
run(nu, nv - 1, (i, j) => [H[j * nu + i], H[(j + 1) * nu + i]], (a, b, j) => { const v = v0 + (j + 1) * STEP; return [u0 + a * STEP, v, u0 + b * STEP, v]; });

const data = { grid: { u0, v0, step: STEP, nu, nv, h: Array.from(H, (y) => Math.round(y * 100)), road: Array.from(R).join('') }, solids, ledges };
fs.writeFileSync(`${DIR}/adzope-town.json`, JSON.stringify(data));
const kb = (f) => `${Math.round(fs.statSync(`${DIR}/${f}`).size / 1024)} KB`;
console.log(JSON.stringify(report), `glb ${kb('adzope-town.glb')}, json ${kb('adzope-town.json')}; ${solids.length} solids (${solids.filter((s) => s.n === 'Building').length} buildings), ${ledges.length} ledges, road cells ${R.reduce((a, b) => a + b, 0)}, highest ground ${Math.max(...H).toFixed(2)} m`);
