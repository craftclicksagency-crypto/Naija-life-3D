import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 level-of-detail transition: captures at fixed distances from the front wall with the
 * near-detail geometry on, and the same views with it forced off (shader facade only). Cells
 * switch at 45 m (near) and 52 m (far); the on/off difference at 48 m is what changes at the switch.
 * Comparing the two at each distance shows how much changes when the near geometry fades out.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-lod-transition.spec.ts
 * Output: test-results/visual/geo-lod/<project>-<building>-<distance>-<on|off>.png
 */
const BUILDINGS: [number, string][] = [[1274785907, 'house'], [1280251504, 'commercial']];
const DISTANCES = [30, 40, 48, 60];

test('LOD transition captures', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const dir = 'test-results/visual/geo-lod';
  fs.mkdirSync(dir, { recursive: true });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  for (const [id, name] of BUILDINGS) {
    for (const d of DISTANCES) {
      for (const nd of [true, false]) {
        await page.evaluate(([i, dist, on]) => {
          (window as any).__geoSet({ legend: false, labels: false, evidence: false, styled: true, buildings: true, roads: true, nearDetail: on });
          (window as any).__geoLook(i, `dist:${dist}`);
        }, [id, d, nd] as const);
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}-${d}-${nd ? 'on' : 'off'}.png` });
      }
    }
  }
});
