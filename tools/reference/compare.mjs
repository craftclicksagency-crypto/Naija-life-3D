/**
 * Builds comparison images for a reference-camera capture.
 *
 * Usage: node tools/reference/compare.mjs <capture-name>
 * Reads docs/reference/renders/<name>.png (saved from ?refView via window.__captureRef)
 * and docs/reference/wuse2_street_life.webp, writes:
 *   docs/reference/renders/<name>_side.png     reference | render, same 2:1 size
 *   docs/reference/renders/<name>_overlay.png  50% blend
 */
import sharp from 'sharp';
import path from 'node:path';

const name = process.argv[2];
if (!name) {
  console.error('Usage: node tools/reference/compare.mjs <capture-name>');
  process.exit(1);
}
const dir = path.resolve('docs/reference/renders');
const refPath = path.resolve('docs/reference/wuse2_street_life.webp');
const renderPath = path.join(dir, `${name}.png`);

const ref = sharp(refPath);
const { width, height } = await ref.metadata();
const render = await sharp(renderPath).resize(width, height, { fit: 'fill' }).png().toBuffer();
const refPng = await ref.png().toBuffer();

const label = (text) =>
  Buffer.from(
    `<svg width="${width}" height="44"><rect width="100%" height="100%" fill="rgba(0,0,0,0.55)"/><text x="16" y="30" font-size="24" font-family="Arial" fill="#fff">${text}</text></svg>`
  );

await sharp({ create: { width: width * 2 + 12, height, channels: 3, background: '#111' } })
  .composite([
    { input: refPng, left: 0, top: 0 },
    { input: label('Reference photo'), left: 0, top: 0 },
    { input: render, left: width + 12, top: 0 },
    { input: label('Reconstruction — reference camera'), left: width + 12, top: 0 },
  ])
  .png()
  .toFile(path.join(dir, `${name}_side.png`));

// 50/50 blend computed on raw pixels (both images may already carry an alpha channel).
const a = await sharp(refPng).removeAlpha().raw().toBuffer();
const c = await sharp(render).removeAlpha().raw().toBuffer();
const blend = Buffer.alloc(a.length);
for (let i = 0; i < a.length; i++) blend[i] = (a[i] + c[i]) >> 1;
await sharp(blend, { raw: { width, height, channels: 3 } }).png().toFile(path.join(dir, `${name}_overlay.png`));
console.log('wrote', `${name}_side.png`, `${name}_overlay.png`);
