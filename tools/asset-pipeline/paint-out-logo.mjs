/**
 * Paints a printed logo out of a character's textures (owner request, 16 Dec 2026: the Nike swoosh and
 * NIKE lettering on Mask Man's tracksuit).
 *
 * Usage:
 *   node tools/asset-pipeline/paint-out-logo.mjs <source.glb> <output.glb> --box x0,y0,x1,y1 [--box …]
 *     [--threshold 60] [--grow 10] [--dark] [--islands] [--mask-out mask.png]
 *   node tools/asset-pipeline/paint-out-logo.mjs <source.glb> <output.glb> --mask-in mask.png [--grow 1] [--islands]
 *
 * Each box is in base-colour texture pixels. Inside a box, the logo is the pixels brighter than the threshold
 * (luma 0–255) on the dark fabric, grown by `grow` pixels so the relief in the normal map is covered too.
 * The masked pixels are filled from the surrounding fabric by diffusion, in every texture of the material
 * (base colour, normal, metal/roughness), scaled to each texture's size. With --dark the logo is the pixels darker than
 * the threshold instead (dark lettering or a number on a light panel or plate). A dark shape is taken only if it lies
 * wholly inside the box, so a dark texture island beside the panel is left alone. Where the lettering itself runs into
 * a dark island (an auto-generated atlas packs islands edge to edge), add --islands: the UV triangles of the mesh are
 * drawn into an island map, the dark pixels taken are those on islands that are mostly light inside the box, and the
 * fill only draws from the same island. Without --dark, --islands works the other way round: light marks are taken
 * only on islands that are mostly dark inside the box, so a light panel island beside them is kept. Geometry, skin and animation are not
 * touched. The source file is only read; the output then goes through optimize-character.mjs as usual.
 *
 * --mask-in takes the mask itself (white = paint out, at the base colour texture's size; made from rendered views by
 * mask-from-view.mjs) in place of boxes and a threshold; --grow then widens it by that many pixels within each pixel's
 * own UV island. Each separate patch of the mask starts from the mean of its own surroundings on its own island, so a
 * small island beside a differently coloured one is filled in its own colour (vehicle audit, 17 Dec 2026).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'node:fs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? fallback : argv[i + 1];
};
const boxes = argv.flatMap((a, i) => (a === '--box' ? [argv[i + 1].split(',').map(Number)] : []));
const THRESHOLD = Number(opt('threshold', 60));
const GROW = Number(opt('grow', 10));
const DARK = argv.includes('--dark');
const ISLANDS = argv.includes('--islands');
const maskOut = opt('mask-out', null);
const maskIn = opt('mask-in', null);
const positional = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1]?.startsWith('--') && !['--dark', '--islands'].includes(argv[i - 1])));
const [src, dst] = positional;
if (!src || !dst || (boxes.length === 0 && !maskIn) || boxes.some((b) => b.length !== 4 || b.some((v) => !Number.isFinite(v)))) {
  console.error('Usage: paint-out-logo.mjs <source.glb> <output.glb> --box x0,y0,x1,y1 [--box …]');
  process.exit(1);
}
if (fs.existsSync(dst) && fs.realpathSync(dst) === fs.realpathSync(src)) {
  console.error('Refusing to overwrite the source asset.');
  process.exit(1);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const mats = doc.getRoot().listMaterials();
const baseTex = mats.map((m) => m.getBaseColorTexture()).find(Boolean);
if (!baseTex) throw new Error('No base colour texture.');

const decode = async (tex) => {
  const { data, info } = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, c: info.channels };
};

// UV island map at a texture size: each pixel gets the id of the UV island drawn over it (-1: none).
const islandMap = (w, h) => {
  const map = new Int32Array(w * h).fill(-1);
  let offset = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute('TEXCOORD_0');
      if (!uv) continue;
      const n = uv.getCount(), idx = prim.getIndices();
      const tri = idx ? Array.from({ length: idx.getCount() }, (_, i) => idx.getScalar(i)) : Array.from({ length: n }, (_, i) => i);
      const U = new Float64Array(n), V = new Float64Array(n), e = [0, 0];
      for (let i = 0; i < n; i++) { uv.getElement(i, e); U[i] = e[0]; V[i] = e[1]; }
      // Vertices that share a UV position are one island even when the mesh is not welded.
      const parent = Int32Array.from({ length: n }, (_, i) => i);
      const find = (a) => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
      const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
      const at = new Map();
      for (let i = 0; i < n; i++) {
        const key = Math.round(U[i] * w * 4) + ',' + Math.round(V[i] * h * 4);
        const j = at.get(key);
        if (j === undefined) at.set(key, i); else join(i, j);
      }
      for (let i = 0; i < tri.length; i += 3) { join(tri[i], tri[i + 1]); join(tri[i], tri[i + 2]); }
      for (let i = 0; i < tri.length; i += 3) {
        const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]];
        const ax = U[a] * w, ay = V[a] * h, bx = U[b] * w, by = V[b] * h, cx = U[c] * w, cy = V[c] * h;
        const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (!d) continue;
        const id = offset + find(a);
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))); y++)
          for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
            const px = x + 0.5, py = y + 0.5;
            const l1 = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / d;
            const l2 = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / d;
            if (l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6) map[y * w + x] = id;
          }
      }
      offset += n;
    }
  // Close the one-pixel gaps along island edges.
  for (let pass = 0; pass < 2; pass++) {
    const prev = map.slice();
    for (let k = 0; k < map.length; k++) {
      if (prev[k] !== -1) continue;
      const x = k % w, y = (k / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && prev[ny * w + nx] !== -1) { map[k] = prev[ny * w + nx]; break; }
      }
    }
  }
  return map;
};
const islandMaps = new Map();
const islandsAt = (w, h) => {
  if (!islandMaps.has(w + 'x' + h)) islandMaps.set(w + 'x' + h, islandMap(w, h));
  return islandMaps.get(w + 'x' + h);
};

// 1. Logo mask from the base colour: bright pixels inside each box, grown by GROW.
const base = await decode(baseTex);
const mask = new Uint8Array(base.w * base.h);
let marked = 0;
for (const [x0, y0, x1, y1] of boxes) {
  const seed = [];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * base.w + x) * base.c;
      const luma = 0.299 * base.data[i] + 0.587 * base.data[i + 1] + 0.114 * base.data[i + 2];
      if (DARK ? luma < THRESHOLD : luma > THRESHOLD) seed.push([x, y]);
    }
  let allowed = null;
  if (ISLANDS) {
    // The islands whose pixels are mostly background inside the box (light for --dark, dark otherwise) carry the mark;
    // the other islands in the box are left alone.
    const isl = islandsAt(base.w, base.h), tot = new Map(), light = new Map();
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const id = isl[y * base.w + x];
        if (id < 0) continue;
        const i = (y * base.w + x) * base.c;
        const luma = 0.299 * base.data[i] + 0.587 * base.data[i + 1] + 0.114 * base.data[i + 2];
        tot.set(id, (tot.get(id) ?? 0) + 1);
        if (DARK ? luma >= THRESHOLD : luma <= THRESHOLD) light.set(id, (light.get(id) ?? 0) + 1);
      }
    allowed = new Set([...tot].filter(([id, n]) => (light.get(id) ?? 0) / n >= (DARK ? 0.35 : 0.65)).map(([id]) => id));
    const kept = seed.filter(([x, y]) => allowed.has(isl[y * base.w + x]));
    seed.length = 0; for (const p of kept) seed.push(p);
  } else if (DARK) {
    // A dark texture island next to the light panel is not lettering: keep only the dark shapes that lie wholly
    // inside the box (letters enclosed by the panel), and drop any that run out to the box edge.
    const bw = x1 - x0, inBox = new Uint8Array(bw * (y1 - y0)), keep = [];
    for (const [x, y] of seed) inBox[(y - y0) * bw + (x - x0)] = 1;
    const seen = new Uint8Array(inBox.length);
    for (let s = 0; s < inBox.length; s++) {
      if (!inBox[s] || seen[s]) continue;
      const comp = [s], stack = [s]; seen[s] = 1; let edge = false;
      while (stack.length) {
        const k = stack.pop(), x = k % bw, y = (k / bw) | 0;
        if (x === 0 || y === 0 || x === bw - 1 || y === y1 - y0 - 1) edge = true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, q = ny * bw + nx;
          if (nx < 0 || ny < 0 || nx >= bw || ny >= y1 - y0 || !inBox[q] || seen[q]) continue;
          seen[q] = 1; stack.push(q); comp.push(q);
        }
      }
      if (!edge) for (const k of comp) keep.push([x0 + (k % bw), y0 + ((k / bw) | 0)]);
    }
    seed.length = 0; for (const p of keep) seed.push(p);
  }
  for (const [x, y] of seed)
    for (let dy = -GROW; dy <= GROW; dy++)
      for (let dx = -GROW; dx <= GROW; dx++) {
        if (dx * dx + dy * dy > GROW * GROW) continue;
        const px = x + dx, py = y + dy;
        if (px < x0 || py < y0 || px >= x1 || py >= y1) continue; // never leave the box
        const k = py * base.w + px;
        if (allowed && !allowed.has(islandsAt(base.w, base.h)[k])) continue; // nor the panel's islands
        if (!mask[k]) { mask[k] = 1; marked++; }
      }
  console.log(`box ${[x0, y0, x1, y1].join(',')}: ${seed.length} logo pixels`);
}
if (maskIn) {
  const { data, info } = await sharp(maskIn).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== base.w || info.height !== base.h) throw new Error(`--mask-in is ${info.width}×${info.height}, the base colour texture ${base.w}×${base.h}`);
  const isl = ISLANDS ? islandsAt(base.w, base.h) : null;
  const seed = [];
  for (let k = 0; k < data.length; k++) if (data[k] > 127) seed.push(k);
  const G = opt('grow', null) === null ? 1 : GROW;
  for (const k of seed) {
    const x = k % base.w, y = (k / base.w) | 0;
    for (let dy = -G; dy <= G; dy++)
      for (let dx = -G; dx <= G; dx++) {
        const px = x + dx, py = y + dy;
        if (dx * dx + dy * dy > G * G || px < 0 || py < 0 || px >= base.w || py >= base.h) continue;
        const j = py * base.w + px;
        if (isl && isl[j] !== isl[k]) continue;
        if (!mask[j]) { mask[j] = 1; marked++; }
      }
  }
  console.log(`--mask-in ${maskIn}: ${seed.length} pixels`);
}
console.log(`mask: ${marked} pixels`);
if (maskOut) {
  const img = Buffer.alloc(base.w * base.h);
  mask.forEach((v, i) => (img[i] = v ? 255 : 0));
  await sharp(img, { raw: { width: base.w, height: base.h, channels: 1 } }).png().toFile(maskOut);
}

// 2. Fill the masked pixels of a texture from their unmasked neighbours (seeded with the surrounding colour, then diffused).
const fill = (img, w, h, C, m) => {
  const isl = ISLANDS ? islandsAt(w, h) : null;
  const same = (k, j) => !isl || isl[k] === isl[j];
  const px = [];
  for (let i = 0; i < m.length; i++) if (m[i]) px.push(i);
  const f = new Float32Array(img.length);
  for (let i = 0; i < img.length; i++) f[i] = img[i];
  // Start every masked pixel at the mean of the unmasked pixels touching the mask, so the logo's own colour
  // cannot linger in the middle of a wide stroke.
  // Each connected patch of the mask (within one island) starts from the mean of its own unmasked neighbours; a patch
  // with none takes the mean over the whole mask's edge.
  const edge = new Float64Array(C); let ne = 0;
  const comp = new Int32Array(m.length).fill(-1);
  const comps = [];
  for (const s0 of px) {
    if (comp[s0] >= 0) continue;
    const id = comps.length, members = [s0], stack = [s0], sum = new Float64Array(C); let n = 0;
    comp[s0] = id;
    while (stack.length) {
      const k = stack.pop(), x = k % w, y = (k / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!same(k, j)) continue;
        if (m[j]) { if (comp[j] < 0) { comp[j] = id; stack.push(j); members.push(j); } continue; }
        for (let c = 0; c < C; c++) { sum[c] += img[j * C + c]; edge[c] += img[j * C + c]; }
        n++; ne++;
      }
    }
    comps.push({ members, sum, n });
  }
  for (const { members, sum, n } of comps)
    for (const k of members) for (let c = 0; c < C; c++) f[k * C + c] = n ? sum[c] / n : ne ? edge[c] / ne : f[k * C + c];
  for (let iter = 0; iter < 1500; iter++) {
    for (const k of px) {
      const x = k % w, y = (k / w) | 0;
      let n = 0; const sum = new Array(C).fill(0);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!same(k, j)) continue;
        for (let c = 0; c < C; c++) sum[c] += f[j * C + c];
        n++;
      }
      if (n) for (let c = 0; c < C; c++) f[k * C + c] = sum[c] / n;
    }
  }
  for (const k of px) for (let c = 0; c < C; c++) img[k * C + c] = Math.round(f[k * C + c]);
  return px;
};

const scaled = (w, h) => {
  if (w === base.w && h === base.h) return mask;
  const m = new Uint8Array(w * h);
  const sx = base.w / w, sy = base.h / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // Masked if any source pixel under this one is masked.
      outer: for (let yy = Math.floor(y * sy); yy < Math.ceil((y + 1) * sy); yy++)
        for (let xx = Math.floor(x * sx); xx < Math.ceil((x + 1) * sx); xx++)
          if (mask[yy * base.w + xx]) { m[y * w + x] = 1; break outer; }
    }
  return m;
};

const done = new Set();
for (const mat of mats) {
  for (const [slot, tex] of [['baseColor', mat.getBaseColorTexture()], ['normal', mat.getNormalTexture()], ['metallicRoughness', mat.getMetallicRoughnessTexture()], ['occlusion', mat.getOcclusionTexture()]]) {
    if (!tex || done.has(tex)) continue;
    done.add(tex);
    const t = slot === 'baseColor' ? base : await decode(tex);
    const filled = fill(t.data, t.w, t.h, t.c, scaled(t.w, t.h));
    if (slot === 'normal') {
      // Keep the filled normals unit length; every other pixel is left as it was.
      for (const k of filled) {
        const i = k * t.c;
        const v = [0, 1, 2].map((c) => t.data[i + c] / 127.5 - 1);
        const len = Math.hypot(...v) || 1;
        for (let c = 0; c < 3; c++) t.data[i + c] = Math.round((v[c] / len + 1) * 127.5);
      }
    }
    const png = await sharp(t.data, { raw: { width: t.w, height: t.h, channels: t.c } }).png().toBuffer();
    tex.setImage(new Uint8Array(png)).setMimeType('image/png');
    console.log(`${slot}: ${t.w}px filled`);
  }
}

await io.write(dst, doc);
console.log(`${src} -> ${dst}`);
