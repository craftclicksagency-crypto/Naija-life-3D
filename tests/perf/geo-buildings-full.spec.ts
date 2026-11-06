import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 full benchmark (all 193 footprints): screenshots of the street, junction, overhead,
 * top and oblique views and of street views near the samples; frame timing with near detail on
 * and off at each view; near-detail cell counts; console errors.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-buildings-full.spec.ts
 * Output: test-results/visual/geo-full/<project>-<view>.png, test-results/perf/geo-full-<project>.json
 */
test('GEO-3B.2 full benchmark: views and performance', async ({ page }, testInfo) => {
  test.setTimeout(1_200_000);
  const uncapped = process.env.PERF_UNCAPPED === '1';
  const dir = 'test-results/visual/geo-full';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)));
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function' && typeof (window as any).__geoView === 'function', null, { timeout: 180_000 });
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => {
    const w = (window as any).__geoBuildings;
    return { buildingCount: w.buildingCount, detailedCount: w.detailedCount, placeholderCount: w.placeholderCount, cells: w.cells, loadMs: w.loadMs, triangles: w.triangles, textureMemoryMB: w.textureMemoryMB, lodBand: w.lodBand };
  });
  expect(info.buildingCount).toBe(193);
  expect(info.placeholderCount).toBe(22);
  const settle = async () => {
    // Wait until the worker has delivered every cell the camera needs.
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 1) === 0, null, { timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(1200);
  };
  const views: [string, () => Promise<void>][] = [
    ['street', async () => { await page.evaluate(() => (window as any).__geoView('street')); }],
    ['junction', async () => { await page.evaluate(() => (window as any).__geoView('junction')); }],
    ['overhead', async () => { await page.evaluate(() => (window as any).__geoView('overhead')); }],
    ['top', async () => { await page.evaluate(() => (window as any).__geoView('top')); }],
    ['oblique', async () => { await page.evaluate(() => (window as any).__geoView('oblique')); }],
    ['samples-overview', async () => { await page.evaluate(() => (window as any).__geoLook('all', 'overview')); }],
    ['plaza-street', async () => { await page.evaluate(() => (window as any).__geoLook(176919880, 'street')); }],
    ['commercial-threequarter', async () => { await page.evaluate(() => (window as any).__geoLook(1280251504, 'threequarter')); }],
    ['retail-threequarter', async () => { await page.evaluate(() => (window as any).__geoLook(1199776974, 'threequarter')); }],
  ];
  const perf: Record<string, unknown> = {};
  for (const [name, go] of views) {
    await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: true, evidence: false, styled: true, buildings: true, roads: true, nearDetail: true }));
    await go();
    await settle();
    if (!uncapped) await page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}.png` });
    const on = await page.evaluate(() => (window as any).__geoPerf(3000));
    const lod = await page.evaluate(() => ({ ...(window as any).__geoLod }));
    await page.evaluate(() => (window as any).__geoSet({ nearDetail: false }));
    await page.waitForTimeout(1000);
    const off = await page.evaluate(() => (window as any).__geoPerf(3000));
    perf[name] = { on, off, lod };
    console.log('FULL', testInfo.project.name, uncapped ? 'uncapped' : 'vsync', name, `on fps ${on.fps} p50 ${on.p50Ms} p95 ${on.p95Ms} calls ${on.drawCalls} tris ${on.triangles}`, `| off fps ${off.fps} p95 ${off.p95Ms} calls ${off.drawCalls} tris ${off.triangles}`, `| near ${lod.buildingsVisible} bldgs ${lod.cellsVisible} cells ${lod.nearTriangles} tris, built ${lod.cellsReady}`);
  }
  // Evidence view at the junction.
  await page.evaluate(() => { (window as any).__geoSet({ nearDetail: true, evidence: true, legend: true }); (window as any).__geoView('junction'); });
  await settle();
  if (!uncapped) await page.screenshot({ path: `${dir}/${testInfo.project.name}-junction-evidence.png` });
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-full-${uncapped ? 'uncapped-' : ''}${testInfo.project.name}.json`, JSON.stringify({ project: testInfo.project.name, viewport: page.viewportSize(), info, errors, perf }, null, 2));
  console.log('INFO', JSON.stringify(info), 'errors', errors.length, errors.slice(0, 3).join(' || '));
  expect(errors.filter((e) => !/Download the React DevTools/.test(e))).toEqual([]);
});
