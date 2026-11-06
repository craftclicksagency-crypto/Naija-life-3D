import { test } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/**
 * Wuse II district environment: per-layer cost attribution at close-range cameras (gates,
 * commercial). Interleaved: all on, then each layer off in turn, 2 rounds; CPU load recorded
 * (median > 50 % → INCONCLUSIVE).
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-district-layers.spec.ts --project=desktop
 */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

test('district layer attribution', async ({ page }, testInfo) => {
  test.setTimeout(1_800_000);
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady && (window as any).__geoDistrict && (window as any).__geoDistrictLook, null, { timeout: 300_000 });
  await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: false, nearDetail: true, shadows: true }));
  await page.waitForTimeout(3000);
  const sample = () => page.evaluate(() => new Promise<any>((resolve) => {
    const w = window as any, ds: number[] = [];
    let last = performance.now(); const t0 = last;
    const step = () => { const now = performance.now(); ds.push(now - last); last = now; if (now - t0 < 3000) requestAnimationFrame(step); else resolve({ fps: Math.round((ds.length / ((now - t0) / 1000)) * 10) / 10, drawCalls: w.__geoHud.drawCalls, triangles: w.__geoHud.triangles }); };
    requestAnimationFrame(step);
  }));
  const cases: [string, Record<string, boolean>][] = [['all', {}], ['district off', { district: false }], ['compounds off', { compounds: false }], ['vegetation off', { vegetation: false }], ['vehicles off', { vehicles: false }], ['commercial off', { commercial: false }], ['furniture off', { furniture: false }], ['shadows off', { shadows: false }]];
  const all = { district: true, compounds: true, vegetation: true, vehicles: true, commercial: true, furniture: true, shadows: true };
  const out: Record<string, any> = {};
  for (const v of ['gates', 'commercial']) {
    await page.evaluate((x) => (window as any).__geoDistrictLook(x), v);
    await page.waitForTimeout(3000);
    const res: Record<string, any[]> = {}, loads: number[] = [];
    for (let r = 0; r < 2; r++) for (const [name, o] of cases) {
      await page.evaluate((s) => (window as any).__geoSet(s), { ...all, ...o });
      await page.waitForTimeout(1200);
      (res[name] ??= []).push(await sample());
      loads.push(cpuLoad());
    }
    await page.evaluate((s) => (window as any).__geoSet(s), all);
    const medLoad = [...loads].sort((a, b) => a - b)[Math.floor(loads.length / 2)];
    out[v] = { cases: Object.fromEntries(Object.entries(res).map(([k, xs]) => [k, { fps: Math.max(...xs.map((x) => x.fps)), drawCalls: xs[0].drawCalls, triangles: xs[0].triangles }])), cpuLoad: loads, verdict: medLoad > 50 ? `INCONCLUSIVE (CPU load ${medLoad} %)` : 'measured' };
    for (const [k, x] of Object.entries(out[v].cases)) console.log('LAYERS', v, k.padEnd(15), JSON.stringify(x));
    console.log('LAYERS', v, 'cpu', loads.join(','), out[v].verdict);
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-district-layers-${testInfo.project.name}.json`, JSON.stringify(out, null, 2));
});
