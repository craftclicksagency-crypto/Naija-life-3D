import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 sample buildings: street-level and three-quarter captures of all five samples from
 * fixed camera presets, plus frame timing, for before/after comparison sheets.
 *   MAT_LABEL=before|after  PERF_TARGET=dev  npx playwright test -c playwright.perf.config.ts tests/perf/geo-samples-compare.spec.ts
 * Output: test-results/visual/geo-samples/<label>-<project>-<building>-<view>.png and
 *         test-results/perf/geo-samples-<label>-<project>.json
 */
const SAMPLE: [number, string][] = [
  [1274785907, 'house'],
  [176919880, 'plaza'],
  [1280251504, 'commercial'],
  [1199776974, 'retail'],
  [1279904793, 'unknown-height'],
];

test('GEO-3B.2 samples: street and three-quarter captures', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const label = process.env.MAT_LABEL ?? 'current';
  const dir = 'test-results/visual/geo-samples';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  const perf: Record<string, unknown> = {};
  const look = async (id: number | 'all', mode: string, extra: Record<string, boolean> = {}) => {
    await page.evaluate(([i, m, o]) => {
      (window as any).__geoSet({ legend: false, labels: false, evidence: false, styled: true, buildings: true, roads: true, ...o });
      (window as any).__geoLook(i, m);
    }, [id, mode, extra] as const);
    await page.waitForTimeout(1500);
  };
  for (const [id, name] of SAMPLE) {
    for (const mode of ['street', 'threequarter']) {
      await look(id, mode, { nearDetail: true });
      await page.screenshot({ path: `${dir}/${label}-${testInfo.project.name}-${name}-${mode}.png` });
      const on = await page.evaluate(() => (window as any).__geoPerf(2500));
      // Same camera with the near-detail geometry switched off (shader facade), back to back.
      await look(id, mode, { nearDetail: false });
      const off = await page.evaluate(() => (window as any).__geoPerf(2500));
      perf[`${name}-${mode}`] = { on, off };
    }
  }
  await look('all', 'overview', { nearDetail: true });
  await page.screenshot({ path: `${dir}/${label}-${testInfo.project.name}-overview.png` });
  perf.overview = { on: await page.evaluate(() => (window as any).__geoPerf(3000)) };
  const info = await page.evaluate(() => {
    const w = (window as any).__geoBuildings;
    return { triangles: w.triangles, detail: w.detail ?? null, textureMemoryMB: w.textureMemoryMB ?? null, drawCallsNote: 'renderer counters in perf' };
  });
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-samples-${label}-${testInfo.project.name}.json`, JSON.stringify({ label, project: testInfo.project.name, viewport: page.viewportSize(), info, errors, perf }, null, 2));
  console.log('INFO', label, JSON.stringify(info), 'errors', errors.length, errors[0] ?? '');
  for (const [k, v] of Object.entries(perf)) {
    const { on, off } = v as { on: any; off?: any };
    console.log('SAMPLE', label, testInfo.project.name, k, 'on', on.fps, on.p50Ms, on.drawCalls, on.triangles, off ? `| off ${off.fps} ${off.p50Ms} ${off.drawCalls} ${off.triangles}` : '');
  }
});
