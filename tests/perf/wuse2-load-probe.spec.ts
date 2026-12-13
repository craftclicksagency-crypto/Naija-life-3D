import { advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/**
 * Where Wuse II's load time goes (cold and warm): resource timings of the lazy chunk, the district
 * worker and its plan data; main-thread long tasks (≥ 50 ms) during the load; when "Enter World"
 * becomes available; when the district colliders (worker plan) arrive; the worker's own plan/build
 * times; and the CPU load.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/wuse2-load-probe.spec.ts --project=desktop
 */
const cpu = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };
type W = Record<string, any>;

test('Wuse II load breakdown', async ({ page }) => {
  test.setTimeout(900_000);
  const runs: W[] = [];
  for (const pass of ['cold', 'warm']) {
    await page.addInitScript(() => {
      (window as W).__longTasks = [];
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as W).__longTasks.push({ start: Math.round(e.startTime), ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ }
    });
    await page.goto('/');
    await startCharacterCreation(page);
    await advanceCreator(page);
    const cont = page.getByRole('button', { name: /Continue to Enter World/ });
    await cont.scrollIntoViewIfNeeded();
    await cont.click();
    const cpu0 = cpu();
    const tPick = await page.evaluate(() => performance.now());
    await page.locator('[data-location="wuse-2"]').click();
    await expect(page.getByRole('button', { name: /Enter World/ })).toBeEnabled({ timeout: 300_000 });
    const tEnter = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: /Enter World/ }).click();
    // the collider count is a development hook; a production build reports Enter World only
    if (process.env.PERF_TARGET !== 'prod') await page.waitForFunction(() => (window as W).__physics?.gridCount > 1500, null, { timeout: 400_000 });
    const tDistrict = await page.evaluate(() => performance.now());
    const r = await page.evaluate((t0) => {
      const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const pick = (re: RegExp) => res.filter((e) => re.test(e.name)).map((e) => ({ name: e.name.split('/').pop()!.split('?')[0], start: Math.round(e.startTime - t0), ms: Math.round(e.duration), kb: Math.round((e.transferSize || e.encodedBodySize) / 1024) }));
      const lt = ((window as W).__longTasks as { start: number; ms: number }[]).filter((x) => x.start >= t0);
      return {
        resources: [...pick(/Wuse2World/), ...pick(/district\.worker|nearDetail\.worker/), ...pick(/district-plan|wuse2-benchmark|wuse2-roads/)],
        longTasks: { count: lt.length, totalMs: lt.reduce((s, x) => s + x.ms, 0), top: [...lt].sort((a, b) => b.ms - a.ms).slice(0, 8).map((x) => ({ at: x.start - Math.round(t0), ms: x.ms })) },
        district: (window as W).__geoDistrict ? { planMs: (window as W).__geoDistrict.planMs, buildMs: (window as W).__geoDistrict.buildMs } : null,
      };
    }, tPick);
    runs.push({ pass, enterReadyMs: Math.round(tEnter - tPick), districtCollidersMs: Math.round(tDistrict - tPick), cpuStart: cpu0, cpuEnd: cpu(), ...r });
    console.log('LOADPROBE', JSON.stringify(runs[runs.length - 1]));
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/wuse2-load-probe.json', JSON.stringify(runs, null, 2));
});
