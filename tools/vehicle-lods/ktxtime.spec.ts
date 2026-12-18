import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * KTX2 evaluation (F08.2-A.1): time to fetch + parse (WebP decode or Basis transcode in three's worker) and upload every
 * texture of a level, WebP against its KTX2 variants. Uses window.__timeGlb in the fleet preview; each file is loaded
 * REPEATS times afresh (cache-busted URL) after one warm-up load, so the transcoder's start-up is not counted.
 * Output: EVIDENCE/ktx2/<project>/timing.json
 */
const EVIDENCE = process.env.EVIDENCE ?? path.join(__dirname, '../../.local/evidence/f082b1');
const FILES = (process.env.FILES ?? 'police_two_lod0_a1,police_two_lod0_a1_ktxe,police_two_lod0_a1_ktxu').split(',');
const REPEATS = Number(process.env.REPEATS ?? 5);
test('ktx2 timing', async ({ page }, info) => {
  test.setTimeout(900_000);
  const dir = path.join(EVIDENCE, 'ktx2', info.project.name);
  fs.mkdirSync(dir, { recursive: true });
  await page.goto('/?fleetPreview&still&only=police_two');
  await page.waitForFunction(() => !!(window as any).__timeGlb, null, { timeout: 180_000 });
  await page.waitForTimeout(3000);
  const url = (f: string) => `/models/vehicles/collection/${f}.glb`;
  await page.evaluate((u) => (window as any).__timeGlb(u), url(FILES.find((f) => f.includes('_ktx')) ?? FILES[0]));
  const out: Record<string, unknown> = {};
  for (let r = 0; r < REPEATS; r++)
    for (const f of FILES) {
      const t = await page.evaluate((u) => (window as any).__timeGlb(u), url(f));
      ((out[f] ??= { runs: [] }) as { runs: unknown[] }).runs.push(t);
    }
  for (const [f, v] of Object.entries(out) as [string, { runs: { loadMs: number; uploadMs: number }[]; median?: unknown }][]) {
    const med = (k: 'loadMs' | 'uploadMs') => v.runs.map((x) => x[k]).sort((a, b) => a - b)[v.runs.length >> 1];
    v.median = { loadMs: Math.round(med('loadMs')), uploadMs: Math.round(med('uploadMs')) };
    console.log(f.padEnd(28), JSON.stringify(v.median), JSON.stringify((v.runs[0] as any).textures));
  }
  fs.writeFileSync(path.join(dir, 'timing.json'), JSON.stringify(out, null, 2));
});
