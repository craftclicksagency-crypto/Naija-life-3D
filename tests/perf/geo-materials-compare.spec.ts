import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 material pass: before/after captures of the five sample buildings from identical
 * camera presets (close-up, street, overhead) plus frame timing.
 *   MAT_LABEL=before|after  PERF_TARGET=dev  npx playwright test -c playwright.perf.config.ts tests/perf/geo-materials-compare.spec.ts
 * Add PERF_UNCAPPED=1 to measure without the 60 Hz vsync cap (relative cost, not real fps).
 * Output: test-results/visual/geo-materials/<label>-<project>-<view>.png and
 *         test-results/perf/geo-materials-<label>-<project>.json
 */
const SAMPLE: [number, string][] = [
  [1274785907, 'house'],
  [176919880, 'plaza'],
  [1280251504, 'commercial'],
  [1199776974, 'retail'],
  [1279904793, 'unknown-height'],
];

test('GEO-3B.2 materials: before/after captures', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const label = process.env.MAT_LABEL ?? 'current';
  const uncapped = process.env.PERF_UNCAPPED === '1';
  const dir = 'test-results/visual/geo-materials';
  fs.mkdirSync(dir, { recursive: true });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  const base = { legend: false, evidence: false, styled: true, buildings: true, roads: true, labels: false };
  const look = async (id: number | 'all', mode: string) => {
    await page.evaluate(([i, m, o]) => {
      (window as any).__geoSet(o);
      (window as any).__geoLook(i, m);
    }, [id, mode, base] as const);
    await page.waitForTimeout(1500);
  };
  const perf: Record<string, unknown> = {};
  const measure = async (key: string) => {
    perf[key] = await page.evaluate(() => (window as any).__geoPerf(3000));
  };
  for (const [id, name] of SAMPLE) {
    for (const mode of ['close', 'street', 'overhead']) {
      await look(id, mode);
      if (!uncapped) await page.screenshot({ path: `${dir}/${label}-${testInfo.project.name}-${name}-${mode}.png` });
      if (mode !== 'overhead' || uncapped) await measure(`${name}-${mode}`);
    }
  }
  await look('all', 'overview');
  if (!uncapped) await page.screenshot({ path: `${dir}/${label}-${testInfo.project.name}-overview.png` });
  await measure('overview');
  const info = await page.evaluate(() => {
    const w = window as any;
    return { triangles: w.__geoBuildings.triangles, textureMemory: w.__geoBuildings.textureMemory ?? null };
  });
  fs.mkdirSync('test-results/perf', { recursive: true });
  const out = `test-results/perf/geo-materials-${label}${uncapped ? '-uncapped' : ''}-${testInfo.project.name}.json`;
  fs.writeFileSync(out, JSON.stringify({ label, uncapped, project: testInfo.project.name, viewport: page.viewportSize(), info, perf }, null, 2));
  for (const [k, v] of Object.entries(perf)) {
    const p = v as { fps: number; p50Ms: number; p95Ms: number; drawCalls: number; triangles: number };
    console.log('MAT', label, uncapped ? 'uncapped' : 'vsync', testInfo.project.name, k, p.fps, p.p50Ms, p.p95Ms, p.drawCalls, p.triangles);
  }
});
