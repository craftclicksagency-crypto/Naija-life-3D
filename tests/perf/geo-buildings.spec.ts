import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 styled building sample in the geographic grey-box (?geoGreybox, dev build): street-level
 * and overhead screenshots of each sample building, an overview, the same in the Evidence view,
 * and frame rate / draw calls with the styled sample on and off.
 * Output: test-results/visual/geo-buildings/<project>-<view>.png and
 *         test-results/perf/geo-buildings-<project>.json
 */
const SAMPLE: [number, string][] = [
  [1274785907, 'house'],
  [176919880, 'plaza'],
  [1280251504, 'commercial'],
  [1199776974, 'retail'],
  [1279904793, 'unknown-height'],
];

test('GEO-3B.2 styled sample: views and performance', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const dir = 'test-results/visual/geo-buildings';
  fs.mkdirSync(dir, { recursive: true });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(3000);
  const look = async (id: number | 'all', mode: string, opts: Record<string, boolean>) => {
    await page.evaluate(([i, m, o]) => {
      (window as any).__geoSet(o);
      (window as any).__geoLook(i, m);
    }, [id, mode, opts] as const);
    await page.waitForTimeout(1200);
  };
  const shot = (name: string) => page.screenshot({ path: `${dir}/${testInfo.project.name}-${name}.png` });
  const base = { legend: false, evidence: false, styled: true, buildings: true, roads: true, labels: false };

  const info = await page.evaluate(() => (window as any).__geoBuildings);
  // Rules the user set for GEO-3B.2.
  for (const b of info.buildings) {
    if (b.archetype === 'U') {
      expect(b.roofForm).toBe('placeholder');
      expect(b.recordedHeight).toBeNull();
    }
    if (b.storefront) expect(b.basis).toMatch(/OSM building=(commercial|retail)/);
    if (b.recordedHeight != null && !/levels/.test(b.storeysBasis)) expect(b.top).toBeLessThanOrEqual(b.recordedHeight + 1e-6);
  }

  for (const [id, name] of SAMPLE) {
    await look(id, 'street', base);
    await shot(`${name}-street`);
    await look(id, 'overhead', base);
    await shot(`${name}-overhead`);
  }
  await look('all', 'overview', base);
  await shot('overview');
  const on = await page.evaluate(() => (window as any).__geoPerf(4000));
  await look('all', 'overview', { ...base, evidence: true, legend: true, labels: true });
  await shot('overview-evidence');
  await look(1280251504, 'street', { ...base, evidence: true });
  await shot('commercial-street-evidence');
  await look('all', 'top', base);
  await shot('top');
  await look('all', 'overview', { ...base, styled: false });
  const off = await page.evaluate(() => (window as any).__geoPerf(4000));
  await shot('overview-greybox');
  await look(1274785907, 'street', base);
  const street = await page.evaluate(() => (window as any).__geoPerf(4000));
  console.log('PERF', testInfo.project.name, 'overview styled', JSON.stringify(on), '| grey-box', JSON.stringify(off), '| house street', JSON.stringify(street));
  expect((on as { fps: number }).fps).toBeGreaterThanOrEqual(30);
  expect((street as { p95Ms: number }).p95Ms).toBeLessThan(50);

  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-buildings-${testInfo.project.name}.json`, JSON.stringify({ project: testInfo.project.name, viewport: page.viewportSize(), buildings: info, perf: { overviewStyled: on, overviewGreybox: off, houseStreet: street } }, null, 2));
});
