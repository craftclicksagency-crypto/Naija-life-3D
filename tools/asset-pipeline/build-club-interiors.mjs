// Run from the repository root: node tools/asset-pipeline/build-club-interiors.mjs [id …] [--root <folder that holds assets/>]
//
// LOCAL GAME ONLY. The owner's club interiors (uploads of 21 Dec 2026, Sketchfab exports: as Market El Naija, nothing made from
// them is committed or released): the output goes to models/dev-only/interiors (.gitignore; vite.config.ts lists it only for the
// owner's private test app, as __DEV_ONLY_INTERIORS__). The originals are only read.
//
// For each club:
//  - <id>.glb: the model, its footprint's middle moved to x = z = 0 (heights kept), textures at most 1024 px WebP;
//  - <id>.nav.json: what the game needs to walk in it (SiteRoom.tsx), from the model's own triangles on a 0.25 m grid:
//      * per cell, the height ranges that are solid (floors, steps, walls, furniture), as centimetres;
//      * the same ranges joined into rectangles, which become the room's colliders (a collider blocks the player only
//        where its range meets their body, so floors under their feet, steps and the mezzanine above them do not);
//      * the spots: where the player arrives and leaves, and the bar (chosen from <id>-nav.png, written alongside).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, dequantize, flatten, getBounds, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const args = process.argv.slice(2), at = args.indexOf('--root');
const ROOT = at >= 0 ? args[at + 1] : '.';
const want = args.filter((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
const DIR = 'apps/client/public/models/dev-only/interiors';
let CELL = 0.25; // per club (cell)

/**
 * skip: materials drawn but not solid (light cones, glows). spots: model metres after the move (x, z; the arrival also a
 * facing, yaw 0 = +z); floor: the arrival's floor height, ceiling: the room's (the camera stays under it), model metres. Chosen by looking at <id>-nav.png and the model.
 */
let bottles = 0;
const CLUBS = {
  // a venue about 120 m across on five levels, 417 k triangles, 278 k of them about 1,200 bottles and glasses. Made light
  // enough (22 Dec 2026): the glasses go and one bottle in three stays; drinks and the hologram are not solid; the strip
  // stage room behind the hall, its dressing room and the dance platforms' poles are left out (the game stays suitable for
  // everyone; the stage room's doors stay, shut); a 0.5 m walking grid, its floor slabs (under 30 cm, not a rail) carried by the
  // grid and not colliders, heights to 10 cm, stair steps
  // climbable (rectangles).
  'elysium-club': { src: 'assets/models/clubs/Elysium club.glb', name: 'Elysium club', skip: /^(Drink_Textures|Holo_Texture)$/, target: 90000, px: 512, cell: 0.5, thinFloors: 30, step: 10, stairs: true,
    drop: (node, mat, b) => /^Glass/.test(node) || (/^Bottle/.test(node) && ++bottles % 3 !== 0)
      || mat === 'DressingRoom_Textures' || /^Pole\d/.test(node)
      // the inner doors (the game has no door rig for this model): open doorways; the street, lift and stage room doors stay shut
      || /^(EntranceDoor(Left|Right)|DoorHall_|LoungeDoor|WC_Door0)/.test(node)
      || (mat === 'StripStage_Textures' && !/^StripDoor/.test(node))
      || (/^(Furniture_Textures1?|Drink_Textures)$/.test(mat) && (b.min[2] + b.max[2]) / 2 < -85.5),
    // the entrance corridor inside the shut street doors (floor 0), the west bar on the main floor (its stools at x -20)
    spots: { arrive: [0, 37, Math.PI], leave: [0, 39.5], bar: [-19, -3.5], floor: 0, ceiling: 14.5 } },
  'exotic-club': { src: 'assets/models/clubs/Exotic club.glb', name: 'Exotic club', skip: /^(SpotLight|DiscoAura)$/,
    // the hall's south side (inside its wall), the bar on the east side ("Bar & Lounge")
    spots: { arrive: [2, 11.5, Math.PI], leave: [2, 12.6], bar: [14.2, -5.5], floor: 0, ceiling: 8.86 } },
  'naijalyfe-club': { src: 'assets/models/interiors/NaijaLyfe club interior.glb', name: 'NaijaLyfe club interior', skip: null,
    // the amber entry hall at the north end (3 m up; stairs lead down to the room), the bar by the west booths
    spots: { arrive: [0, -17.3, 0], leave: [0, -18.3], bar: [-6, 5], floor: 3, ceiling: 6 } },
};

await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const count = (p) => (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3;

/** Fewer triangles for a heavy model (as build-naijalyfe-hotel.mjs): every part in proportion, edges kept. */
function simplifyAll(doc, target) {
  const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => p.getIndices()), sizes = prims.map(count);
  const total = (k) => sizes.reduce((a, n) => a + Math.min(n, Math.max(60, n * k)), 0);
  let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (total(m) > target) hi = m; else lo = m; }
  prims.forEach((prim, i) => {
    const want = Math.max(36, Math.floor(Math.min(sizes[i], Math.max(60, sizes[i] * lo))) * 3), idx = new Uint32Array(prim.getIndices().getArray());
    if (want >= idx.length) return;
    const pos = prim.getAttribute('POSITION'), uv = prim.getAttribute('TEXCOORD_0'), n = pos.getCount(), A = new Float32Array(n * 2), e = [];
    if (uv) for (let v = 0; v < n; v++) { uv.getElement(v, e); A[v * 2] = e[0]; A[v * 2 + 1] = e[1]; }
    const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, new Float32Array(pos.getArray()), 3, A, 2, [1.5, 1.5], null, want, 0.01, ['LockBorder']);
    prim.setIndices(prim.getIndices().clone().setArray(out)); compactPrimitive(prim);
  });
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

/** Every triangle of the drawn, solid parts, in model metres after the move. */
function triangles(doc, skip) {
  const out = [];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      if (skip && skip.test(prim.getMaterial()?.getName() ?? '')) continue;
      if (prim.getMode() !== 4) continue;
      const pos = prim.getAttribute('POSITION'), idx = prim.getIndices(), n = idx ? idx.getCount() : pos.getCount(), e = [0, 0, 0];
      const P = (i) => { pos.getElement(i, e); const [x, y, z] = e; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; };
      for (let k = 0; k + 2 < n; k += 3) out.push([P(idx ? idx.getScalar(k) : k), P(idx ? idx.getScalar(k + 1) : k + 1), P(idx ? idx.getScalar(k + 2) : k + 2)]);
    }
  }
  return out;
}

/** Does the triangle's xz shadow meet the square [x0, x1] x [z0, x1]? (separating axes; a wall seen from above is a line) */
function meets(t, x0, z0, x1, z1) {
  const xs = [t[0][0], t[1][0], t[2][0]], zs = [t[0][2], t[1][2], t[2][2]];
  if (Math.max(...xs) < x0 || Math.min(...xs) > x1 || Math.max(...zs) < z0 || Math.min(...zs) > z1) return false;
  const box = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3], nx = -(b[2] - a[2]), nz = b[0] - a[0];
    if (Math.hypot(nx, nz) < 1e-9) continue;
    const tri = [0, 1, 2].map((j) => t[j][0] * nx + t[j][2] * nz), bx = box.map(([x, z]) => x * nx + z * nz);
    if (Math.max(...tri) < Math.min(...bx) || Math.min(...tri) > Math.max(...bx)) return false;
  }
  return true;
}

function grid(tris, b) {
  const x0 = Math.floor(b.min[0] / CELL) * CELL - CELL, z0 = Math.floor(b.min[2] / CELL) * CELL - CELL;
  const nx = Math.ceil((b.max[0] - x0) / CELL) + 2, nz = Math.ceil((b.max[2] - z0) / CELL) + 2;
  const cells = Array.from({ length: nx * nz }, () => []);
  const E = 0.004;
  for (const t of tris) {
    const ys = t.map((p) => p[1]), ylo = Math.min(...ys), yhi = Math.max(...ys);
    // plane y = f(x, z), when the triangle is not a wall
    const u = [t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]], v = [t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], len = Math.hypot(...n) || 1;
    const flat = Math.abs(n[1]) / len > 0.2;
    const yAt = (x, z) => Math.min(yhi, Math.max(ylo, t[0][1] - (n[0] * (x - t[0][0]) + n[2] * (z - t[0][2])) / n[1]));
    const i0 = Math.max(0, Math.floor((Math.min(t[0][0], t[1][0], t[2][0]) - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((Math.max(t[0][0], t[1][0], t[2][0]) - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(t[0][2], t[1][2], t[2][2]) - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((Math.max(t[0][2], t[1][2], t[2][2]) - z0) / CELL));
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cx0 = x0 + i * CELL, cz0 = z0 + j * CELL;
      if (!meets(t, cx0 - E, cz0 - E, cx0 + CELL + E, cz0 + CELL + E)) continue;
      let lo = ylo, hi = yhi;
      if (flat) { const h = [yAt(cx0, cz0), yAt(cx0 + CELL, cz0), yAt(cx0, cz0 + CELL), yAt(cx0 + CELL, cz0 + CELL), yAt(cx0 + CELL / 2, cz0 + CELL / 2)]; lo = Math.min(...h); hi = Math.max(...h); }
      cells[j * nx + i].push([lo, hi]);
    }
  }
  // join the ranges of a cell that touch, in centimetres (rounded outwards)
  const ranges = cells.map((rs) => {
    rs.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [lo, hi] of rs) { const last = out[out.length - 1]; if (last && lo <= last[1] + 0.05) last[1] = Math.max(last[1], hi); else out.push([lo, hi]); }
    return out.map(([lo, hi]) => [Math.floor(lo * 100), Math.ceil(hi * 100)]);
  });
  return { x0, z0, nx, nz, ranges };
}

const neighbours = (g, c) => { const i = c % g.nx, j = (c - i) / g.nx; return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => i + a >= 0 && i + a < g.nx && j + b >= 0 && j + b < g.nz).map(([a, b]) => (j + b) * g.nx + i + a); };

/** The cells' ranges as rectangles: one per run of cells with the same range (5 cm steps), grown down the rows. */
function rectangles(g, c = {}) {
  const st = c.step ?? 5, q = (v) => Math.round(v / st) * st, byKey = new Map();
  g.ranges.forEach((rs, cell) => { for (const [lo, hi] of rs) {
    // a floor slab (thin, with no floor 30 cm to 1.2 m under it, as a rail or a table top has): the walking grid carries the
    // player on it, so it need not be a collider
    if (c.thinFloors && hi - lo < c.thinFloors && !rs.some(([, t]) => t <= lo - 30 && t >= lo - 120)) continue;
    // a stair step (its top a floor at most 50 cm above a floor next to it): its collider ends 10 cm under the top, so the
    // physics (which steps 25 cm) lets the player onto it and the walking grid puts them on the step; a coarse grid joins
    // two steps of a stair in one cell
    const step = c.stairs && standable(rs).includes(hi) && neighbours(g, cell).some((n) => standable(g.ranges[n]).some((t) => t < hi - 20 && t >= hi - 50));
    const k = step ? `${q(lo) - (q(lo) > lo ? st : 0)}|${Math.floor((hi - 10) / st) * st}` : `${q(lo) - (q(lo) > lo ? st : 0)}|${q(hi) + (q(hi) < hi ? st : 0)}`;
    (byKey.get(k) ?? byKey.set(k, new Set()).get(k)).add(cell); } });
  const out = [];
  for (const [k, set] of byKey) {
    const [lo, hi] = k.split('|').map(Number);
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      if (!set.has(j * g.nx + i)) continue;
      let w = 1; while (i + w < g.nx && set.has(j * g.nx + i + w)) w++;
      let h = 1; grow: while (j + h < g.nz) { for (let a = 0; a < w; a++) if (!set.has((j + h) * g.nx + i + a)) break grow; h++; }
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) set.delete((j + b) * g.nx + i + a);
      const r = (v) => Math.round(v * 1000) / 1000;
      out.push([r(g.x0 + i * CELL), r(g.z0 + j * CELL), r(g.x0 + (i + w) * CELL), r(g.z0 + (j + h) * CELL), lo / 100, hi / 100]);
    }
  }
  return out;
}

/** The floors a player can stand on in a cell (cm): tops with 1.7 m free above them (a body there meets no other range). */
export function standable(rs) {
  const out = [];
  rs.forEach(([, top], k) => { if (!rs.some(([lo, hi], m) => m !== k && hi > top + 35 && lo < top + 170)) out.push(top); });
  return out;
}

/** A picture from above for choosing the spots: each cell's lowest floor a player can stand on (blue low, red high), solid
 * places dark, nothing white; a line every 5 m (model x, z: the lines at 0 are thicker). */
async function picture(g, file) {
  const S = 4, W = g.nx * S, H = g.nz * S, px = Buffer.alloc(W * H * 3, 255);
  const all = g.ranges.flat().map((r) => r[1]), stand = g.ranges.map(standable), lows = stand.filter((a) => a.length).map((a) => a[0]);
  const base = lows.reduce((a, v) => Math.min(a, v), Infinity), span = Math.max(100, lows.reduce((a, v) => Math.max(a, v), -Infinity) - base);
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const rs = g.ranges[j * g.nx + i], st = stand[j * g.nx + i]; let col = [245, 245, 245];
    if (st.length) { const t = (st[0] - base) / span; col = [Math.round(40 + 210 * t), Math.round(120 + 60 * (1 - Math.abs(t - 0.5) * 2)), Math.round(240 - 210 * t)]; if (st.length > 1) col = col.map((v) => Math.round(v * 0.75)); }
    else if (rs.length) col = [50, 40, 40];
    const xm = g.x0 + i * CELL, zm = g.z0 + j * CELL;
    for (const m of [xm, zm]) if (Math.abs(m - Math.round(m)) < 1e-6 && Math.round(m) % 5 === 0) col = Math.round(m) === 0 ? [255, 0, 255] : [0, 0, 0];
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) { const o = ((j * S + b) * W + i * S + a) * 3; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; }
  }
  await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(file);
  return { base: base / 100, top: all.reduce((a, v) => Math.max(a, v), -Infinity) / 100 };
}

/** Leave out the parts c.drop names (node name, material name, the node's bounds). */
function dropParts(doc, drop) {
  let n = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const b = getBounds(node);
    if (mesh.listPrimitives().every((p) => drop(node.getName(), p.getMaterial()?.getName() ?? '', b))) { node.setMesh(null); n++; }
  }
  return n;
}

async function build(id, c) {
  CELL = c.cell ?? 0.25;
  const doc = await io.read(path.join(ROOT, c.src)), root = doc.getRoot();
  if (c.drop) console.log(`${id}: ${dropParts(doc, c.drop)} parts left out`);
  await doc.transform(prune(), dequantize(), weld());
  if (c.target) simplifyAll(doc, c.target);
  const scene = root.listScenes()[0], b0 = getBounds(scene), wrap = doc.createNode('Placed');
  for (const ch of scene.listChildren()) { scene.removeChild(ch); wrap.addChild(ch); }
  scene.addChild(wrap);
  wrap.setTranslation([-(b0.min[0] + b0.max[0]) / 2, 0, -(b0.min[2] + b0.max[2]) / 2]);
  const b = getBounds(scene);
  const tris = triangles(doc, c.skip);
  const g = grid(tris, b), boxes = rectangles(g, c);
  fs.mkdirSync(DIR, { recursive: true });
  const pic = await picture(g, `${DIR}/${id}-nav.png`);
  // the drawn model
  for (const m of root.listMaterials()) {
    m.setOcclusionTexture(null);
    for (const x of m.listExtensions()) if (!/unlit|emissive_strength|texture_transform/.test(x.extensionName)) m.setExtension(x.extensionName, null);
  }
  for (const p of root.listMeshes().flatMap((m) => m.listPrimitives())) p.setAttribute('TANGENT', null);
  await doc.transform(prune({ keepAttributes: true }));
  for (const t of root.listTextures()) {
    const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata(), k = Math.min(1, (c.px ?? 1024) / Math.max(meta.width, meta.height));
    t.setImage(new Uint8Array(await img.resize(Math.round(meta.width * k), Math.round(meta.height * k), { kernel: 'lanczos3' }).webp({ quality: 82 }).toBuffer())).setMimeType('image/webp');
  }
  for (const x of root.listExtensionsUsed()) if (x instanceof EXTMeshoptCompression || x instanceof KHRMeshQuantization) x.dispose();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(dedup(), flatten(), join({ keepNamed: false }), prune());
  await io.write(`${DIR}/${id}.glb`, doc);
  const offs = [], flat = [];
  for (const rs of g.ranges) { offs.push(flat.length / 2); for (const r of rs) flat.push(...r); }
  offs.push(flat.length / 2);
  const r2 = (v) => Math.round(v * 100) / 100;
  const nav = {
    note: `Made by tools/asset-pipeline/build-club-interiors.mjs from "${c.name}" (local game only). Model metres; ranges in cm.`,
    cell: CELL, x0: g.x0, z0: g.z0, nx: g.nx, nz: g.nz,
    offs: Buffer.from(new Uint32Array(offs).buffer).toString('base64'),
    ranges: Buffer.from(new Int16Array(flat).buffer).toString('base64'),
    boxes, bounds: { min: b.min.map(r2), max: b.max.map(r2) }, spots: c.spots,
  };
  fs.writeFileSync(`${DIR}/${id}.nav.json`, JSON.stringify(nav));
  const tri = root.listMeshes().flatMap((m) => m.listPrimitives()).reduce((a, p) => a + (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3, 0);
  console.log(`${id}: ${Math.round(tri)} triangles, ${root.listMeshes().reduce((a, m) => a + m.listPrimitives().length, 0)} draws, ${(fs.statSync(`${DIR}/${id}.glb`).size / 1e6).toFixed(1)} MB; grid ${g.nx} x ${g.nz}, ${boxes.length} collider boxes, floor ${pic.base} m, top ${pic.top} m; bounds ${JSON.stringify(nav.bounds)}${c.spots ? '' : '; NO SPOTS YET'}`);
}

for (const [id, c] of Object.entries(CLUBS)) if (want.length ? want.includes(id) : !c.onlyWhenNamed) await build(id, c);
