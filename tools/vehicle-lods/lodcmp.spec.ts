import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Same cameras, lights and renderer for every level (the fleet preview, `?fleetPreview&still`). LODS takes near, far,
 * lod0..lod3, and trial builds as lod0_<suffix> (loads <id>_lod0_<suffix>.glb). Output:
 * EVIDENCE/cmp[-plain]/<project>/<id>-<view>-<level>.png
 */
const EVIDENCE = process.env.EVIDENCE ?? path.join(__dirname, '../../.local/evidence/f082b2');
const IDS = (process.env.IDS ?? 'police_two,bus_city,bike_sport').split(',');
const LODS = (process.env.LODS ?? 'near,lod0,lod1,lod2,lod3').split(',');
const VIEWS = (process.env.VIEWS ?? 'side,other_side,front,rear,three_quarter,wheel,top').split(',');
const PLAIN = !!process.env.PLAIN;
test('lod comparison', async ({ page }, info) => {
  test.setTimeout(1_800_000);
  const dir = path.join(EVIDENCE, `${process.env.OUTDIR ?? 'cmp'}${PLAIN ? '-plain' : ''}`, info.project.name);
  fs.mkdirSync(dir, { recursive: true });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300)));
  for (const lod of LODS) {
    const base = lod.replace(/_.*/, ''), suffix = lod.includes('_') ? lod.slice(lod.indexOf('_')) : '';
    await page.goto(`/?fleetPreview&still&lod=${base}&only=${IDS.join(',')}${suffix ? '&suffix=' + suffix : ''}${PLAIN ? '&plain' : ''}`);
    await page.waitForFunction(() => !!(window as any).__fleetCam, null, { timeout: 180_000 });
    await page.addStyleTag({ content: '[data-testid=fleet-registration]{display:none!important}' });
    await page.waitForTimeout(8000);
    for (const id of IDS)
      for (const view of VIEWS) {
        await page.evaluate(([i, v]) => (window as any).__fleetCam(i, v), [id, view]);
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(dir, `${id}-${view}-${lod}.png`) });
      }
  }
});
