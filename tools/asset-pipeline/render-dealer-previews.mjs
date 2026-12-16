/**
 * Dealership pictures (apps/client/public/models/vehicles/previews/<id>.webp: 280 × 158 WebP, transparent), rendered
 * from the game's own models in the dev vehicle preview (?fleetPreview&still&bare, camera view 'three_quarter').
 *
 * Needs the dev server (npm run dev) and the installed Google Chrome (Playwright's own Chromium does not start on this
 * machine; see playwright.config). Usage: node tools/asset-pipeline/render-dealer-previews.mjs <id,id,…> [url]
 */
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const ids = (process.argv[2] ?? '').split(',').filter(Boolean);
const base = process.argv[3] ?? 'http://localhost:5173';
const OUT = 'apps/client/public/models/vehicles/previews';
if (!ids.length) throw new Error('usage: render-dealer-previews.mjs <id,id,…> [dev server url]');

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1120, height: 632 } });
await page.goto(base + '/?fleetPreview&still&bare', { waitUntil: 'load' });
await page.waitForFunction(() => typeof window.__fleetCam === 'function', null, { timeout: 120000 });
await page.waitForTimeout(25000); // every car's near model and textures
for (const id of ids) {
  await page.evaluate((id) => window.__fleetCam(id, 'three_quarter'), id);
  await page.waitForTimeout(2000);
  const url = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
  const trimmed = await sharp(Buffer.from(url.split(',')[1], 'base64')).trim({ threshold: 1 }).toBuffer();
  await sharp(trimmed).resize(280, 158, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 82, alphaQuality: 90 }).toFile(`${OUT}/${id}.webp`);
  console.log(`${OUT}/${id}.webp`);
}
await browser.close();
