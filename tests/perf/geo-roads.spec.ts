import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3A road environment in the geographic grey-box (?geoGreybox, dev build):
 * screenshots of every inspection view; performance of the GEO-3A road view ("roadsOn") and of the
 * GEO-2 centreline view ("roadsOff") for comparison.
 * Output: test-results/visual/geo-roads/<project>-<view>.png and
 *         test-results/perf/geo-roads-<project>.json
 * Emulation on this PC's GPU is not the target laptop's performance.
 */
test('GEO-3A roads: views and performance', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const dir = 'test-results/visual/geo-roads';
  fs.mkdirSync(dir, { recursive: true });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && typeof (window as any).__geoPerf === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(5000);
  const set = (view: string, opts: Record<string, boolean>) =>
    page.evaluate(([v, o]) => {
      (window as any).__geoSet(o);
      (window as any).__geoView(v);
    }, [view, opts] as const);

  const perf: Record<string, unknown> = {};
  for (const view of ['street', 'junction', 'overhead', 'top']) {
    await set(view, { roads: true, centrelines: false, buildings: true, evidence: false, imagery: false, legend: false });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${dir}/${testInfo.project.name}-${view}.png` });
    const on = await page.evaluate(() => (window as any).__geoPerf(4000));
    await set(view, { roads: false });
    await page.waitForTimeout(800);
    const off = await page.evaluate(() => (window as any).__geoPerf(4000));
    perf[view] = { roadsOn: on, roadsOff: off };
    console.log('PERF', testInfo.project.name, view, 'on', JSON.stringify(on), '| off', JSON.stringify(off));
    // Budget for the road view (Medium tier): at least 30 fps and 95 % of frames under 50 ms.
    expect((on as { fps: number }).fps, `${view}: fps with road surfaces`).toBeGreaterThanOrEqual(30);
    expect((on as { p95Ms: number }).p95Ms, `${view}: p95 frame time`).toBeLessThan(50);
  }
  // Alignment check image: estimated surfaces with the OSM centrelines on top.
  await set('overhead', { roads: true, centrelines: true, buildings: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${testInfo.project.name}-overhead-centrelines.png` });
  await set('top', { roads: true, centrelines: true, buildings: false, legend: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/${testInfo.project.name}-top-centrelines.png` });

  // Street camera still meets the GEO-2 placement rule.
  await set('street', { roads: true, centrelines: false, buildings: true, legend: false });
  const cam = await page.evaluate(() => (window as any).__geoCamera());
  expect(cam.heightAboveGround).toBeGreaterThan(1.65);
  expect(cam.heightAboveGround).toBeLessThan(1.75);
  expect(cam.distanceToAkcCentreline).toBeLessThan(0.5);

  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-roads-${testInfo.project.name}.json`, JSON.stringify({ project: testInfo.project.name, viewport: page.viewportSize(), perf }, null, 2));
});
