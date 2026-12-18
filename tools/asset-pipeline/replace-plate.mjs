/**
 * Replaces a number plate printed in a car's colour texture with a fictional game plate (vehicle audit, 17 Dec 2026:
 * the Onyx Touring and Copper Touring carried a German-format plate, "NOH S 886").
 *
 * Usage:
 *   node tools/asset-pipeline/replace-plate.mjs <source.glb> <output.glb> --plate x0,y0,x1,y1 [--plate …]
 *     --text "NL 4821 AB" [--top "NAIJA LIFE"]
 *
 * Each plate box is the printed plate's rectangle in base-colour texture pixels. The box is redrawn as a Nigerian-style
 * game plate: white, with a green-white-green strip on the left, a small top line and the registration in dark
 * lettering. The registration is deliberately two letters, four digits and two letters, which is not the real
 * Nigerian format (three letters, three digits, two letters), so a game plate cannot match a real registration; the
 * top line names the game, not a state. In the normal map the box is made flat, so the old lettering's relief goes
 * too; the metal/roughness texture is set to the box's mean. Geometry, UVs, materials and node names are not touched.
 * The source file is only read; the output goes through rig-city-fleet.mjs as usual.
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
const plates = argv.flatMap((a, i) => (a === '--plate' ? [argv[i + 1].split(',').map(Number)] : []));
const TEXT = opt('text', null);
const TOP = opt('top', 'NAIJA LIFE');
const positional = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const [src, dst] = positional;
if (!src || !dst || !TEXT || plates.length === 0 || plates.some((b) => b.length !== 4 || b.some((v) => !Number.isFinite(v)))) {
  console.error('Usage: replace-plate.mjs <source.glb> <output.glb> --plate x0,y0,x1,y1 [--plate …] --text "NL 4821 AB" [--top "NAIJA LIFE"]');
  process.exit(1);
}
if (!/^[A-Z]{2} \d{4} [A-Z]{2}$/.test(TEXT)) {
  console.error('The registration must be two letters, four digits and two letters (not the real Nigerian format).');
  process.exit(1);
}
if (fs.existsSync(dst) && fs.realpathSync(dst) === fs.realpathSync(src)) {
  console.error('Refusing to overwrite the source asset.');
  process.exit(1);
}

const esc = (s) => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
// Drawn at 8 times the box size, then reduced, so the lettering is smooth at texture scale.
const plateImage = async (w, h) => {
  const S = 8, W = w * S, H = h * S, strip = Math.round(W * 0.075), r = Math.round(H * 0.08), b = Math.max(2, Math.round(H * 0.04));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" rx="${r}" fill="#1b1d1f"/>
    <rect x="${b}" y="${b}" width="${W - 2 * b}" height="${H - 2 * b}" rx="${r}" fill="#f3f3ee"/>
    <rect x="${b}" y="${b}" width="${strip / 3}" height="${H - 2 * b}" fill="#0a7a3d"/>
    <rect x="${b + strip / 3}" y="${b}" width="${strip / 3}" height="${H - 2 * b}" fill="#ffffff"/>
    <rect x="${b + (2 * strip) / 3}" y="${b}" width="${strip / 3}" height="${H - 2 * b}" fill="#0a7a3d"/>
    <text x="${(W + strip) / 2}" y="${H * 0.25}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${H * 0.17}" text-anchor="middle" fill="#0a7a3d" letter-spacing="${H * 0.03}">${esc(TOP)}</text>
    <text x="${(W + strip) / 2}" y="${H * 0.8}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${H * 0.56}" text-anchor="middle" fill="#1d2a6b" textLength="${(W - strip) * 0.84}" lengthAdjust="spacingAndGlyphs">${esc(TEXT)}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).resize(w, h, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const mats = doc.getRoot().listMaterials();
const mat = mats.find((m) => m.getBaseColorTexture());
if (!mat) throw new Error('No base colour texture.');
const decode = async (tex) => {
  const { data, info } = await sharp(Buffer.from(tex.getImage())).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, c: info.channels };
};
const base = await decode(mat.getBaseColorTexture());

for (const [slot, tex] of [['baseColor', mat.getBaseColorTexture()], ['normal', mat.getNormalTexture()], ['metallicRoughness', mat.getMetallicRoughnessTexture()]]) {
  if (!tex) continue;
  const t = await decode(tex);
  const sx = t.w / base.w, sy = t.h / base.h;
  for (const [x0, y0, x1, y1] of plates) {
    const X0 = Math.round(x0 * sx), Y0 = Math.round(y0 * sy), X1 = Math.round(x1 * sx), Y1 = Math.round(y1 * sy);
    const w = X1 - X0, h = Y1 - Y0;
    let fillPx;
    if (slot === 'baseColor') {
      const img = await plateImage(w, h);
      fillPx = (x, y) => [img[(y * w + x) * 3], img[(y * w + x) * 3 + 1], img[(y * w + x) * 3 + 2]];
    } else if (slot === 'normal') {
      fillPx = () => [128, 128, 255];
    } else {
      const mean = [0, 0, 0];
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) for (let k = 0; k < 3; k++) mean[k] += t.data[(y * t.w + x) * t.c + k];
      const m = mean.map((v) => Math.round(v / (w * h)));
      fillPx = () => m;
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = ((Y0 + y) * t.w + X0 + x) * t.c, p = fillPx(x, y);
        for (let k = 0; k < 3; k++) t.data[i + k] = p[k];
      }
  }
  const png = await sharp(t.data, { raw: { width: t.w, height: t.h, channels: t.c } }).png().toBuffer();
  tex.setImage(new Uint8Array(png)).setMimeType('image/png');
  console.log(`${slot}: ${plates.length} plate(s) at ${t.w}×${t.h}`);
}
await io.write(dst, doc);
console.log(`Wrote ${dst}`);
