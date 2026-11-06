import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/**
 * GEO-3C.2 Ajesa Street vegetation showcase: before/after (vegetation OFF / ON, identical cameras,
 * street furniture ON in both) at street east, street west, a junction with its sign, a residential
 * and a commercial frontage and overhead; close-ups of each tree design; the Evidence view; and an
 * interleaved vegetation OFF/ON timing with system CPU load recorded (loaded results are flagged
 * INCONCLUSIVE). The furniture stays ON throughout, so the cost measured is the vegetation's alone.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-vegetation.spec.ts --project=desktop
 * Output: test-results/visual/geo-vegetation/<project>-<off|on>-<view>.png, test-results/perf/geo-vegetation-<project>.json
 * VEG_NOTIME=1: screenshots only.
 */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

test('Ajesa Street vegetation showcase', async ({ page }, testInfo) => {
  test.setTimeout(1_200_000);
  const proj = testInfo.project.name;
  const dir = 'test-results/visual/geo-vegetation';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady && (window as any).__geoVegetation && (window as any).__geoVegLook, null, { timeout: 180_000 });
  await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: false, nearDetail: true, shadows: true, furniture: true }));
  await page.waitForTimeout(4000);
  const info = await page.evaluate(() => (window as any).__geoVegetation);
  const look = async (v: string) => {
    await page.evaluate((x) => (window as any).__geoVegLook(x), v);
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(1200);
  };
  const set = (on: boolean) => page.evaluate((f) => (window as any).__geoSet({ vegetation: f }), on);
  for (const v of ['street-east', 'street-west', 'sign', 'residential', 'commercial', 'overhead']) {
    for (const on of [false, true]) {
      await set(on);
      await look(v);
      await page.screenshot({ path: `${dir}/${proj}-${on ? 'on' : 'off'}-${v}.png` });
    }
  }
  await set(true);
  for (const v of ['tree-neem', 'tree-flamboyant', 'tree-almond', 'tree-palm', 'tree-frangipani']) {
    await look(v);
    await page.screenshot({ path: `${dir}/${proj}-on-${v}.png` });
  }
  await page.evaluate(() => (window as any).__geoSet({ evidence: true }));
  await look('overhead');
  await page.screenshot({ path: `${dir}/${proj}-on-overhead-evidence.png` });
  await page.evaluate(() => (window as any).__geoSet({ evidence: false }));
  const sample = () => page.evaluate(() => new Promise<any>((resolve) => {
    const w = window as any, dts: number[] = [];
    let last = performance.now(); const t0 = last;
    const step = () => {
      const now = performance.now(); dts.push(now - last); last = now;
      if (now - t0 < 4000) requestAnimationFrame(step);
      else {
        const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; };
        resolve({ fps: Math.round((dts.length / ((now - t0) / 1000)) * 10) / 10, medianMs: q(dts, 0.5), p95Ms: q(dts, 0.95), p99Ms: q(dts, 0.99), over50: dts.filter((d) => d > 50).length, drawCalls: w.__geoHud.drawCalls, triangles: w.__geoHud.triangles });
      }
    };
    requestAnimationFrame(step);
  }));
  const perf: Record<string, any> = {};
  for (const v of process.env.VEG_NOTIME === '1' ? [] : ['street-east', 'residential', 'overhead']) {
    await look(v);
    const OFF: any[] = [], ON: any[] = [], loads: number[] = [];
    for (let r = 0; r < 4; r++) {
      await set(false); await page.waitForTimeout(1500); OFF.push(await sample()); loads.push(cpuLoad());
      await set(true); await page.waitForTimeout(1500); ON.push(await sample()); loads.push(cpuLoad());
    }
    const med = (xs: any[], k: string) => xs.map((x) => x[k]).sort((a: number, b: number) => a - b)[Math.floor(xs.length / 2)];
    const sum = (xs: any[]) => ({ fps: med(xs, 'fps'), medianMs: med(xs, 'medianMs'), p95Ms: med(xs, 'p95Ms'), p99Ms: med(xs, 'p99Ms'), over50: xs.reduce((a, x) => a + x.over50, 0), drawCalls: xs[0].drawCalls, triangles: xs[0].triangles });
    const medLoad = [...loads].sort((a, b) => a - b)[Math.floor(loads.length / 2)];
    perf[v] = { off: sum(OFF), on: sum(ON), rounds: { off: OFF.map((x) => x.fps), on: ON.map((x) => x.fps) }, cpuLoad: loads, verdict: medLoad > 50 ? `INCONCLUSIVE (CPU load ${medLoad} %)` : 'measured' };
    console.log('VEG', proj, v.padEnd(12), 'off', JSON.stringify(perf[v].off));
    console.log('VEG', proj, v.padEnd(12), 'on ', JSON.stringify(perf[v].on));
    console.log('VEG', proj, v.padEnd(12), 'cpu load', loads.join(','), '→', perf[v].verdict);
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-vegetation-${proj}.json`, JSON.stringify({ info: { ...info, trees: undefined }, perf, errors }, null, 2));
  console.log('VEGINFO', JSON.stringify({ ...info, trees: undefined }));
  expect(errors).toEqual([]);
  expect(info.truth).toBe('ARTISTIC');
  expect(info.road).toBe('Ajesa Street');
});
