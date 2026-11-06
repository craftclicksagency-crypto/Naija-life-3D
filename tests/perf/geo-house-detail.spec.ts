import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 near-detail review of the house sample (OSM 1274785907): screenshots from fixed
 * camera presets with the near-detail geometry ON, and frame timing ON vs OFF (shader facade)
 * measured back to back in the same session, so machine noise affects both equally.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-house-detail.spec.ts
 * (PERF_UNCAPPED=1 for uncapped frame times.)
 * Output: test-results/visual/geo-house/<project>-<view>-<on|off>.png, test-results/perf/geo-house-<project>.json
 */
const HOUSE = 1274785907;
const VIEWS = ['detail', 'close', 'street', 'threequarter', 'overhead'];

test('house near detail: views and A/B timing', async ({ page }, testInfo) => {
  test.setTimeout(900_000);
  const uncapped = process.env.PERF_UNCAPPED === '1';
  const dir = 'test-results/visual/geo-house';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoReady && (window as any).__geoBuildings?.texturesReady && typeof (window as any).__geoLook === 'function', null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  const set = async (view: string, nearDetail: boolean) => {
    await page.evaluate(([v, nd]) => {
      (window as any).__geoSet({ legend: false, labels: false, evidence: false, styled: true, buildings: true, roads: true, nearDetail: nd });
      (window as any).__geoLook(1274785907, v);
    }, [view, nearDetail] as const);
    await page.waitForTimeout(1500);
  };
  const perf: Record<string, unknown> = {};
  for (const view of VIEWS) {
    for (const nd of [false, true, false, true]) {
      await set(view, nd);
      const p = await page.evaluate(() => (window as any).__geoPerf(2500));
      const lod = await page.evaluate(() => (window as any).__geoLod);
      perf[`${view}-${nd ? 'on' : 'off'}-${Object.keys(perf).filter((k) => k.startsWith(`${view}-${nd ? 'on' : 'off'}`)).length}`] = { ...p, lodNear: lod?.near };
      if (!uncapped && Object.keys(perf).filter((k) => k.startsWith(`${view}-${nd ? 'on' : 'off'}`)).length === 1) await page.screenshot({ path: `${dir}/${testInfo.project.name}-${view}-${nd ? 'on' : 'off'}.png` });
    }
  }
  await page.evaluate(() => (window as any).__geoSet({ evidence: true, nearDetail: true }));
  await page.evaluate(() => (window as any).__geoLook(1274785907, 'close'));
  await page.waitForTimeout(1500);
  if (!uncapped) await page.screenshot({ path: `${dir}/${testInfo.project.name}-close-evidence.png` });
  const info = await page.evaluate(() => {
    const w = (window as any).__geoBuildings;
    return { triangles: w.triangles, detail: w.detail, textureMemoryMB: w.textureMemoryMB, nearDetailDistance: w.nearDetailDistance };
  });
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-house-${uncapped ? 'uncapped-' : ''}${testInfo.project.name}.json`, JSON.stringify({ uncapped, info, errors, perf }, null, 2));
  console.log('INFO', JSON.stringify(info), 'errors', errors.length, errors[0] ?? '');
  for (const [k, v] of Object.entries(perf)) {
    const p = v as { fps: number; p50Ms: number; p95Ms: number; drawCalls: number; triangles: number; lodNear: boolean };
    console.log('HOUSE', uncapped ? 'uncapped' : 'vsync', k, p.fps, p.p50Ms, p.p95Ms, p.drawCalls, p.triangles, p.lodNear);
  }
});
