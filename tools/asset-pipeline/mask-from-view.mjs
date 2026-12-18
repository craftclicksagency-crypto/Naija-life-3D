/**
 * Turns a mark seen in a rendered view of a car into a paint-out mask in the car's base colour texture (vehicle audit,
 * 17 Dec 2026: Meshy's texture atlases are cut into hundreds of small islands, so a badge or a word is scattered across
 * the texture and cannot be boxed there).
 *
 * Usage:
 *   node tools/asset-pipeline/mask-from-view.mjs <view.json> <out-mask.png> --size W,H
 *     --mark x0,y0,x1,y1:<rule> [--mark …] [--add existing-mask.png] [--tex base-colour.png]
 *
 * <view.json> is written by the capture script: { w, h, uv: <file of uint16 (u, v) pairs>, shot: <png of the same
 * view> }, from window.__fleetUV() and a screenshot in ?fleetPreview&bare (apps/client/src/dev/FleetPreviewScreen.tsx).
 * Each --mark is a screen rectangle and the rule that picks the mark's pixels in it, from the screenshot:
 *   all          every car pixel in the rectangle
 *   luma>T       pixels brighter than T (0–255): light lettering on a dark panel
 *   luma<T       pixels darker than T: dark lettering on a light panel
 *   chroma<T     pixels with little colour (max − min channel below T): white, grey or black marks on coloured paint
 *   tbright>D    (needs --tex, the base colour texture as a PNG) every car pixel in the rectangle gives the texture
 *                area; in it, the texels brighter than the mean of their 21 × 21 neighbourhood by D are the mark.
 *                Lighting in the view does not matter, and lit paint between the letters is left alone.
 *   tdark>D      the same for dark marks: texels darker than their neighbourhood mean by D.
 * Every picked screen pixel is drawn into the texture over the texels it covers (half way to its neighbours' texture
 * coordinates, capped, so a seam between islands does not smear), giving a mask at the texture's size for
 * paint-out-logo.mjs --mask-in. Nothing is written to the model.
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? fallback : argv[i + 1];
};
const [viewFile, out] = argv.filter((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const [TW, TH] = (opt('size', '') || '').split(',').map(Number);
const marks = argv.flatMap((a, i) => (a === '--mark' ? [argv[i + 1]] : [])).map((m) => {
  const [rect, rule] = m.split(':');
  const r = rect.split(',').map(Number);
  const mm = /^(all|luma>|luma<|chroma<|tbright>|tdark>)(\d*)$/.exec(rule ?? '');
  if (r.length !== 4 || r.some((v) => !Number.isFinite(v)) || !mm) throw new Error('bad --mark ' + m);
  return { r, kind: mm[1], t: Number(mm[2]) };
});
if (!viewFile || !out || !TW || !TH || !marks.length) {
  console.error('Usage: mask-from-view.mjs <view.json> <out.png> --size W,H --mark x0,y0,x1,y1:rule [--mark …] [--add mask.png]');
  process.exit(1);
}

const view = JSON.parse(fs.readFileSync(viewFile, 'utf8'));
const dir = path.dirname(viewFile);
const uvBuf = fs.readFileSync(path.resolve(dir, view.uv));
const uv = new Uint16Array(uvBuf.buffer, uvBuf.byteOffset, uvBuf.byteLength / 2);
const shot = await sharp(path.resolve(dir, view.shot)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
if (shot.info.width !== view.w || shot.info.height !== view.h) throw new Error('screenshot and texture-coordinate capture differ in size');
const W = view.w, H = view.h, S = shot.data;

// Texture luma and its 21 × 21 neighbourhood mean (integral image), for the tbright / tdark rules.
let tl = null, tmean = null;
if (marks.some((m) => m.kind.startsWith('t'))) {
  const texFile = opt('tex', null);
  if (!texFile) throw new Error('tbright / tdark need --tex');
  const t = await sharp(texFile).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (t.info.width !== TW || t.info.height !== TH) throw new Error('--tex differs from --size');
  tl = new Float32Array(TW * TH);
  for (let k = 0; k < TW * TH; k++) tl[k] = 0.299 * t.data[k * 3] + 0.587 * t.data[k * 3 + 1] + 0.114 * t.data[k * 3 + 2];
  const I = new Float64Array((TW + 1) * (TH + 1));
  for (let y = 0; y < TH; y++) { let row = 0; for (let x = 0; x < TW; x++) { row += tl[y * TW + x]; I[(y + 1) * (TW + 1) + x + 1] = I[y * (TW + 1) + x + 1] + row; } }
  const R = 10;
  tmean = (x, y) => {
    const a = Math.max(0, x - R), b = Math.max(0, y - R), c = Math.min(TW, x + R + 1), d = Math.min(TH, y + R + 1);
    return (I[d * (TW + 1) + c] - I[b * (TW + 1) + c] - I[d * (TW + 1) + a] + I[b * (TW + 1) + a]) / ((c - a) * (d - b));
  };
}

const mask = new Uint8Array(TW * TH);
const add = opt('add', null);
if (add && fs.existsSync(add)) {
  const { data, info } = await sharp(add).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== TW || info.height !== TH) throw new Error('--add mask has a different size');
  for (let k = 0; k < data.length; k++) if (data[k] > 127) mask[k] = 1;
}
const texel = (x, y) => {
  const o = (y * W + x) * 2;
  return uv[o] === 65535 ? null : [(uv[o] / 65534) * TW, (uv[o + 1] / 65534) * TH];
};
const CAP = 8; // texels: a larger jump to a neighbour is an island seam, not this pixel's footprint
let picked = 0;
const before = mask.reduce((a, v) => a + v, 0);
for (const { r: [x0, y0, x1, y1], kind, t } of marks) {
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      const c = texel(x, y);
      if (!c) continue;
      const i = (y * W + x) * 3, R = S[i], G = S[i + 1], B = S[i + 2];
      const luma = 0.299 * R + 0.587 * G + 0.114 * B, chroma = Math.max(R, G, B) - Math.min(R, G, B);
      const ok = kind === 'all' || kind.startsWith('t') || (kind === 'luma>' && luma > t) || (kind === 'luma<' && luma < t) || (kind === 'chroma<' && chroma < t);
      if (!ok) continue;
      picked++;
      // footprint: half way to each neighbour's texel, where the neighbour is on the same surface
      let rx = 0.5, ry = 0.5;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H ? texel(x + dx, y + dy) : null;
        if (!n) continue;
        const ddx = Math.abs(n[0] - c[0]) / 2, ddy = Math.abs(n[1] - c[1]) / 2;
        if (ddx > CAP || ddy > CAP) continue;
        rx = Math.max(rx, ddx); ry = Math.max(ry, ddy);
      }
      for (let ty = Math.floor(c[1] - ry); ty <= Math.ceil(c[1] + ry); ty++)
        for (let tx = Math.floor(c[0] - rx); tx <= Math.ceil(c[0] + rx); tx++) {
          if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) continue;
          const k = ty * TW + tx;
          if (kind === 'tbright>' && !(tl[k] - tmean(tx, ty) > t)) continue;
          if (kind === 'tdark>' && !(tmean(tx, ty) - tl[k] > t)) continue;
          mask[k] = 1;
        }
    }
}
const img = Buffer.alloc(TW * TH);
let n = 0;
mask.forEach((v, k) => { if (v) { img[k] = 255; n++; } });
await sharp(img, { raw: { width: TW, height: TH, channels: 1 } }).png().toFile(out);
console.log(`${picked} screen pixels -> ${n - before} new texels (${n} in the mask) -> ${out}`);
