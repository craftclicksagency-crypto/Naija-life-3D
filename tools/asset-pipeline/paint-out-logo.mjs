/**
 * Paints a printed logo out of a character's textures (owner request, 16 Dec 2026: the Nike swoosh and
 * NIKE lettering on Mask Man's tracksuit).
 *
 * Usage:
 *   node tools/asset-pipeline/paint-out-logo.mjs <source.glb> <output.glb> --box x0,y0,x1,y1 [--box …]
 *     [--threshold 60] [--grow 10] [--mask-out mask.png]
 *
 * Each box is in base-colour texture pixels. Inside a box, the logo is the pixels brighter than the threshold
 * (luma 0–255) on the dark fabric, grown by `grow` pixels so the relief in the normal map is covered too.
 * The masked pixels are filled from the surrounding fabric by diffusion, in every texture of the material
 * (base colour, normal, metal/roughness), scaled to each texture's size. Geometry, skin and animation are not
 * touched. The source file is only read; the output then goes through optimize-character.mjs as usual.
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
const maskOut = opt('mask-out', null);
const positional = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const [src, dst] = positional;
if (!src || !dst || boxes.length === 0 || boxes.some((b) => b.length !== 4 || b.some((v) => !Number.isFinite(v)))) {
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
      if (luma > THRESHOLD) seed.push([x, y]);
    }
  for (const [x, y] of seed)
    for (let dy = -GROW; dy <= GROW; dy++)
      for (let dx = -GROW; dx <= GROW; dx++) {
        if (dx * dx + dy * dy > GROW * GROW) continue;
        const px = x + dx, py = y + dy;
        if (px < x0 || py < y0 || px >= x1 || py >= y1) continue; // never leave the box
        const k = py * base.w + px;
        if (!mask[k]) { mask[k] = 1; marked++; }
      }
  console.log(`box ${[x0, y0, x1, y1].join(',')}: ${seed.length} logo pixels`);
}
console.log(`mask: ${marked} pixels`);
if (maskOut) {
  const img = Buffer.alloc(base.w * base.h);
  mask.forEach((v, i) => (img[i] = v ? 255 : 0));
  await sharp(img, { raw: { width: base.w, height: base.h, channels: 1 } }).png().toFile(maskOut);
}

// 2. Fill the masked pixels of a texture from their unmasked neighbours (seeded with the surrounding colour, then diffused).
const fill = (img, w, h, C, m) => {
  const px = [];
  for (let i = 0; i < m.length; i++) if (m[i]) px.push(i);
  const f = new Float32Array(img.length);
  for (let i = 0; i < img.length; i++) f[i] = img[i];
  // Start every masked pixel at the mean of the unmasked pixels touching the mask, so the logo's own colour
  // cannot linger in the middle of a wide stroke.
  const edge = new Float64Array(C); let ne = 0;
  for (const k of px) {
    const x = k % w, y = (k / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || m[ny * w + nx]) continue;
      for (let c = 0; c < C; c++) edge[c] += img[(ny * w + nx) * C + c];
      ne++;
    }
  }
  if (ne) for (const k of px) for (let c = 0; c < C; c++) f[k * C + c] = edge[c] / ne;
  for (let iter = 0; iter < 1500; iter++) {
    for (const k of px) {
      const x = k % w, y = (k / w) | 0;
      let n = 0; const sum = new Array(C).fill(0);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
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
