import { expect, test } from '@playwright/test';

/**
 * Geographic grey-box (?geoGreybox, dev build): visual checks and review screenshots.
 *  - street view: eye 1.7 m above the local ground, on an Aminu Kano Crescent centreline,
 *    looking along the road (asserted through window.__geoCamera);
 *  - top-down with the satellite overlay and with the independent footprint evidence;
 *  - legend reachable and collapsible.
 * Output: test-results/visual/geo/<project>-<view>.png
 */
test('geo grey-box: street camera and review screenshots', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const dir = 'test-results/visual/geo';
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && typeof (window as any).__geoView === 'function', null, { timeout: 120_000 });
  await expect(page.getByTestId('geo-legend')).toBeVisible();
  await page.waitForTimeout(4000);
  const shot = async (name: string, view: string, opts: Record<string, boolean>) => {
    await page.evaluate(([v, o]) => {
      (window as any).__geoSet(o);
      (window as any).__geoView(v);
    }, [view, opts] as const);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}.png` });
  };

  // Street camera placement.
  await shot('street', 'street', { imagery: false, buildings: true, evidence: false, legend: false });
  const cam = await page.evaluate(() => (window as any).__geoCamera());
  testInfo.annotations.push({ type: 'street-camera', description: JSON.stringify(cam) });
  console.log('STREET-CAMERA', testInfo.project.name, JSON.stringify(cam));
  expect(cam.heightAboveGround, 'eye height above local ground').toBeGreaterThan(1.65);
  expect(cam.heightAboveGround).toBeLessThan(1.75);
  expect(cam.distanceToAkcCentreline, 'on an Aminu Kano Crescent centreline').toBeLessThan(0.5);
  expect(cam.headingErrorDeg, 'looking along the road').toBeLessThan(10);
  expect(Math.abs(cam.pitchDeg), 'roughly level gaze').toBeLessThan(10);

  await shot('street-evidence', 'street', { evidence: true });
  await shot('top-evidence', 'top', { imagery: false, buildings: false, evidence: true, legend: true });
  await shot('top-imagery-evidence', 'top', { imagery: true, buildings: false, evidence: true });
  await shot('top-greybox', 'top', { imagery: false, buildings: true, evidence: false });
  await shot('oblique', 'oblique', { imagery: false, buildings: true, evidence: false });

  // Legend collapses and reopens.
  await page.getByRole('button', { name: 'Hide legend' }).click();
  await expect(page.getByRole('button', { name: 'Legend', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Legend', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hide legend' })).toBeVisible();
});
