/**
 * Builds the Android launcher icons and the website icons from assets/brand/naija-life-icon.png.
 *
 * Usage: node tools/brand/build-app-icons.mjs
 *
 * Adaptive icon (Android 8+): the launcher shows the middle 72 dp of a 108 dp canvas. The whole source image maps to
 * those 72 dp, so size and proportions match the original and the mark stays inside the 66 dp safe circle.
 * Legacy icons (Android 7, API 24-25): the full image, with rounded corners or as a circle.
 */
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const SOURCE = 'assets/brand/naija-life-icon.png';
const RES = 'apps/client/android/app/src/main/res';
const PUBLIC = 'apps/client/public';
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;

// The background is the most common colour of the source.
const counts = new Map();
for (let i = 0; i < data.length; i += 3) {
  const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
  counts.set(key, (counts.get(key) ?? 0) + 1);
}
const background = [...counts].sort((a, b) => b[1] - a[1])[0][0];
const hex = `#${background.toString(16).padStart(6, '0').toUpperCase()}`;

// White mark on transparency: red runs from about 2 (green) to 254 (white); the ends are clamped to drop compression noise.
const mark = Buffer.alloc(width * height * 4, 255);
for (let i = 0; i < width * height; i++) {
  mark[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (data[i * 3] - 16) / (240 - 16))));
}
const markImage = await sharp(mark, { raw: { width, height, channels: 4 } }).png().toBuffer();
// Flat background + mark: the same picture without the source's compression noise.
const flat = await sharp({ create: { width, height, channels: 3, background: hex } }).composite([{ input: markImage }]).png().toBuffer();
const png = (image) => image.png({ compressionLevel: 9 }).toBuffer();
const masked = (size, shape) => sharp(flat).resize(size, size).ensureAlpha()
  .composite([{ input: Buffer.from(`<svg width="${size}" height="${size}">${shape}</svg>`), blend: 'dest-in' }]);

for (const [density, scale] of Object.entries(DENSITIES)) {
  const dir = `${RES}/mipmap-${density}`;
  const legacy = 48 * scale, visible = 72 * scale, margin = 18 * scale;
  const inner = await sharp(markImage).resize(visible, visible).png().toBuffer();
  writeFileSync(`${dir}/ic_launcher_foreground.png`, await png(sharp(inner)
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: { r: 255, g: 255, b: 255, alpha: 0 } })));
  writeFileSync(`${dir}/ic_launcher.png`, await png(masked(legacy, `<rect width="${legacy}" height="${legacy}" rx="${legacy * 0.18}"/>`)));
  writeFileSync(`${dir}/ic_launcher_round.png`, await png(masked(legacy, `<circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}"/>`)));
}
writeFileSync(`${RES}/values/ic_launcher_background.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${hex}</color>\n</resources>\n`);

const web = (size) => png(sharp(flat).resize(size, size));
writeFileSync(`${PUBLIC}/favicon-192.png`, await web(192));
writeFileSync(`${PUBLIC}/apple-touch-icon.png`, await web(180));
// favicon.ico with PNG entries.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map(web));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(images[i].length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync(`${PUBLIC}/favicon.ico`, Buffer.concat([header, ...images]));
console.log(`background ${hex}; ${Object.keys(DENSITIES).length * 3} Android images and 3 website icons written`);
