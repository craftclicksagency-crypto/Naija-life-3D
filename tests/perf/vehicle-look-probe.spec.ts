import { test } from '@playwright/test';

/**
 * DIAGNOSTIC: screenshots of every vehicle model at near and far detail in the dev vehicle
 * preview (?vehiclePreview[&lod=far]), to find models that render incorrectly.
 * Output: test-results/visual/vehicles/<lod>-<view>.png. Dev build.
 */
test('vehicle look probe', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'desktop only');
  test.setTimeout(300_000);
  for (const lod of ['near', 'far'] as const) {
    await page.goto(lod === 'far' ? '/?vehiclePreview&lod=far' : '/?vehiclePreview');
    await page.waitForFunction(() => typeof (window as any).__vehicleCam === 'function', null, { timeout: 120_000 });
    await page.waitForTimeout(lod === 'near' ? 60_000 : 12_000);
    for (const view of ['overview']) {
      await page.evaluate((v) => (window as any).__vehicleCam('all', v), view);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `test-results/visual/vehicles/${lod}-${view}.png` });
    }
  }
});
