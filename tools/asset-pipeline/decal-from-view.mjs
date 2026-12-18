/**
 * Draws new markings onto a car's base colour texture as seen from a rendered view (vehicle audit F08.1, 17 Dec 2026:
 * the Police Patrol's right side carried mirrored lettering, and its rear plate is rotated in the texture atlas, so new
 * lettering cannot be placed in texture space by hand).
 *
 * Usage:
 *   node tools/asset-pipeline/decal-from-view.mjs <source.glb> <output.glb> --view view.json --decal decal.png
 *     [--view … --decal …]
 *
 * <view.json> is a capture from ?fleetPreview&bare (screenshot and window.__fleetUV(); see mask-from-view.mjs).
 * <decal.png> is an RGBA picture at the view's size: where it is opaque, its colour is what the car's surface should
 * show there (the albedo, not the lit colour). Each decal pixel is drawn over the texels its screen pixel covers; a
 * texel reached by several pixels takes their average, then is blended by the average opacity. Only the base colour
 * changes; normals, metal/roughness, geometry and UVs are left as they are. Clear the old marks first with
 * paint-out-logo.mjs, so their relief in the normal map goes too. The source file is only read.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const views = argv.flatMap((a, i) => (a === '--view' ? [argv[i + 1]] : []));
const decals = argv.flatMap((a, i) => (a === '--decal' ? [argv[i + 1]] : []));
const [src, dst] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!src || !dst || !views.length || views.length !== decals.length) {
  console.error('Usage: decal-from-view.mjs <source.glb> <output.glb> --view view.json --decal decal.png [--view … --decal …]');
  process.exit(1);
}
if (fs.existsSync(dst) && fs.realpathSync(dst) === fs.realpathSync(src)) {
  console.error('Refusing to overwrite the source asset.');
  process.exit(1);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const tex = doc.getRoot().listMaterials().map((m) => m.getBaseColorTexture()).find(Boolean);
if (!tex) throw new Error('No base colour texture.');
const { data, info } = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true });
const TW = info.width, TH = info.height, C = info.channels;
const acc = new Float32Array(TW * TH * 5); // r·a, g·a, b·a, a, count

const CAP = 8;
for (let n = 0; n < views.length; n++) {
  const view = JSON.parse(fs.readFileSync(views[n], 'utf8'));
  const b = fs.readFileSync(path.resolve(path.dirname(views[n]), view.uv));
  const uv = new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2);
  const d = await sharp(decals[n]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (d.info.width !== view.w || d.info.height !== view.h) throw new Error(`${decals[n]} is not the view's size (${view.w}×${view.h})`);
  const W = view.w, H = view.h;
  const texel = (x, y) => {
    const o = (y * W + x) * 2;
    return uv[o] === 65535 ? null : [(uv[o] / 65534) * TW, (uv[o + 1] / 65534) * TH];
  };
  let drawn = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, a = d.data[i + 3] / 255;
      if (a <= 0) continue;
      const c = texel(x, y);
      if (!c) continue;
      let rx = 0.5, ry = 0.5;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H ? texel(x + dx, y + dy) : null;
        if (!nb) continue;
        const ddx = Math.abs(nb[0] - c[0]) / 2, ddy = Math.abs(nb[1] - c[1]) / 2;
        if (ddx > CAP || ddy > CAP) continue;
        rx = Math.max(rx, ddx); ry = Math.max(ry, ddy);
      }
      for (let ty = Math.floor(c[1] - ry); ty <= Math.ceil(c[1] + ry); ty++)
        for (let tx = Math.floor(c[0] - rx); tx <= Math.ceil(c[0] + rx); tx++) {
          if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) continue;
          const k = (ty * TW + tx) * 5;
          acc[k] += d.data[i] * a; acc[k + 1] += d.data[i + 1] * a; acc[k + 2] += d.data[i + 2] * a; acc[k + 3] += a; acc[k + 4] += 1;
        }
      drawn++;
    }
  console.log(`${decals[n]}: ${drawn} pixels drawn`);
}
let texels = 0;
for (let k = 0; k < TW * TH; k++) {
  const q = k * 5;
  if (!acc[q + 4] || !acc[q + 3]) continue;
  const a = acc[q + 3] / acc[q + 4];
  for (let c = 0; c < 3; c++) data[k * C + c] = Math.round(data[k * C + c] * (1 - a) + (acc[q + c] / acc[q + 3]) * a);
  texels++;
}
const png = await sharp(data, { raw: { width: TW, height: TH, channels: C } }).png().toBuffer();
tex.setImage(new Uint8Array(png)).setMimeType('image/png');
await io.write(dst, doc);
console.log(`${texels} texels changed -> ${dst}`);
