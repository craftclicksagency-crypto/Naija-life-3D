import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/**
 * Wuse II district environment: visual evidence set (district cameras, Evidence overview, Ajesa
 * sample), a street-level flight through the district (frame pacing), and an interleaved
 * district OFF/ON timing at street-level and overhead cameras with system CPU load recorded
 * (median load > 50 % → INCONCLUSIVE). Resolution stays at 100 %.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-district-env.spec.ts --project=desktop
 * Output: test-results/visual/geo-district-env/<project>-<view>.png, test-results/perf/geo-district-env-<project>.json
 * DISTRICT_NOTIME=1: screenshots only.
 */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

test('Wuse II district environment', async ({ page }, testInfo) => {
  test.setTimeout(1_800_000);
  const proj = testInfo.project.name;
  const dir = 'test-results/visual/geo-district-env';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady && (window as any).__geoDistrict && (window as any).__geoDistrictLook && (window as any).__geoVegetation, null, { timeout: 300_000 });
  await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: false, nearDetail: true, shadows: true }));
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => { const d = (window as any).__geoDistrict; return { ...d, streets: d.streets }; });
  const settle = async () => {
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(1200);
  };
  const look = async (v: string) => { await page.evaluate((x) => (window as any).__geoDistrictLook(x), v); await settle(); };
  const views = ['overview', 'main-road', 'residential', 'residential-2', 'commercial', 'gates', 'gates-2', 'parking', 'vegetation', 'furniture', 'junction', 'boutique'];
  for (const v of views) { await look(v); await page.screenshot({ path: `${dir}/${proj}-${v}.png` }); }
  // before/after: the district layer off and on, same cameras
  for (const v of ['overview', 'residential', 'commercial']) {
    await page.evaluate(() => (window as any).__geoSet({ district: false }));
    await look(v); await page.screenshot({ path: `${dir}/${proj}-off-${v}.png` });
    await page.evaluate(() => (window as any).__geoSet({ district: true }));
  }
  await page.evaluate(() => (window as any).__geoStreetLook('street-east')); await settle();
  await page.screenshot({ path: `${dir}/${proj}-ajesa-east.png` });
  await page.evaluate(() => (window as any).__geoSet({ evidence: true }));
  await look('overview'); await page.screenshot({ path: `${dir}/${proj}-overview-evidence.png` });
  await page.evaluate(() => (window as any).__geoSet({ evidence: false }));
  const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; };
  const perf: Record<string, any> = {};
  if (process.env.DISTRICT_NOTIME !== '1') {
    // Street-level flight (~900 m at 9 m/s).
    const load0 = cpuLoad();
    const dts: number[] = await page.evaluate(() => (window as any).__geoDistrictFly(900));
    const load1 = cpuLoad();
    perf.flight = { frames: dts.length, seconds: Math.round(dts.reduce((a, b) => a + b, 0) / 100) / 10, fps: Math.round((dts.length / (dts.reduce((a, b) => a + b, 0) / 1000)) * 10) / 10, medianMs: q(dts, 0.5), p95Ms: q(dts, 0.95), p99Ms: q(dts, 0.99), over50: dts.filter((d) => d > 50).length, over100: dts.filter((d) => d > 100).length, cpuLoad: [load0, load1] };
    console.log('DISTRICT', proj, 'flight', JSON.stringify(perf.flight));
    const sample = () => page.evaluate(() => new Promise<any>((resolve) => {
      const w = window as any, ds: number[] = [];
      let last = performance.now(); const t0 = last;
      const step = () => { const now = performance.now(); ds.push(now - last); last = now; if (now - t0 < 4000) requestAnimationFrame(step); else { const s = [...ds].sort((a, b) => a - b); const qq = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; resolve({ fps: Math.round((ds.length / ((now - t0) / 1000)) * 10) / 10, medianMs: qq(0.5), p95Ms: qq(0.95), p99Ms: qq(0.99), over50: ds.filter((d) => d > 50).length, drawCalls: w.__geoHud.drawCalls, triangles: w.__geoHud.triangles }); } };
      requestAnimationFrame(step);
    }));
    for (const v of ['main-road', 'residential', 'commercial', 'gates', 'overview']) {
      await look(v);
      const OFF: any[] = [], ON: any[] = [], loads: number[] = [];
      for (let r = 0; r < 3; r++) {
        await page.evaluate(() => (window as any).__geoSet({ district: false })); await page.waitForTimeout(1500); OFF.push(await sample()); loads.push(cpuLoad());
        await page.evaluate(() => (window as any).__geoSet({ district: true })); await page.waitForTimeout(1500); ON.push(await sample()); loads.push(cpuLoad());
      }
      const med = (xs: any[], k: string) => xs.map((x) => x[k]).sort((a: number, b: number) => a - b)[Math.floor(xs.length / 2)];
      const sum = (xs: any[]) => ({ fps: med(xs, 'fps'), medianMs: med(xs, 'medianMs'), p95Ms: med(xs, 'p95Ms'), p99Ms: med(xs, 'p99Ms'), over50: xs.reduce((a, x) => a + x.over50, 0), drawCalls: xs[0].drawCalls, triangles: xs[0].triangles });
      const medLoad = [...loads].sort((a, b) => a - b)[Math.floor(loads.length / 2)];
      perf[v] = { off: sum(OFF), on: sum(ON), cpuLoad: loads, verdict: medLoad > 50 ? `INCONCLUSIVE (CPU load ${medLoad} %)` : 'measured' };
      console.log('DISTRICT', proj, v.padEnd(12), 'off', JSON.stringify(perf[v].off), 'on', JSON.stringify(perf[v].on), 'cpu', loads.join(','), perf[v].verdict);
    }
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-district-env-${proj}.json`, JSON.stringify({ info, perf, errors }, null, 2));
  console.log('DISTRICTINFO', JSON.stringify({ stats: info.stats, planMs: info.planMs, buildMs: info.buildMs, triangles: info.triangles, cells: info.cells }));
  expect(errors).toEqual([]);
});
