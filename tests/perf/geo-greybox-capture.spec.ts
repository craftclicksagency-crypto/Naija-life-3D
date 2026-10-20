import { expect, test } from '@playwright/test';

/**
 * Screenshots of the geographic grey-box (?geoGreybox, dev build) for review:
 * top-down with and without the Sentinel-2 overlay (alignment evidence), oblique and street level.
 * Output: test-results/visual/geo/<project>-<view>.png
 */
test('geo grey-box capture', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const dir = 'test-results/visual/geo';
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && typeof (window as any).__geoView === 'function', null, { timeout: 120_000 });
  await expect(page.getByTestId('geo-legend')).toBeVisible();
  await page.waitForTimeout(4000);
  const shot = async (name: string, view: string, opts: { imagery?: boolean; buildings?: boolean }) => {
    await page.evaluate(([v, o]) => {
      (window as any).__geoSet(o);
      (window as any).__geoView(v);
    }, [view, opts] as const);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}.png` });
  };
  await shot('top-imagery-footprints', 'top', { imagery: true, buildings: true });
  await shot('top-imagery-roads-only', 'top', { imagery: true, buildings: false });
  await shot('top-greybox', 'top', { imagery: false, buildings: true });
  await shot('oblique', 'oblique', { imagery: false, buildings: true });
  await shot('street', 'street', { imagery: false, buildings: true });
});
