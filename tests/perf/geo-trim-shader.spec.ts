import { test } from '@playwright/test';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

/** System CPU load (%) right after a sample: results under heavy load are flagged inconclusive. */
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

/**
 * Trim shader A/B (vsync on): district styling at fixed cameras with the trim meshes drawn by the
 * full facade shader or the lightweight trim shader, alternated 6 times in one page (same load),
 * plus identical-camera screenshots of both for the visual check.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-trim-shader.spec.ts --project=desktop
 * Output: test-results/perf/geo-trim-shader.json, test-results/visual/geo-trim-shader/<view>-<full|lite>.png
 */
const VIEWS: [string, string][] = [['plaza-street', 'plaza'], ['retail-threequarter', 'retail'], ['boutique-threequarter', 'boutique'], ['top', 'view'], ['plaza-close', 'plaza-close'], ['luxury-close', 'luxury']];

test('trim shader: full vs lite', async ({ page }) => {
  test.setTimeout(2_400_000);
  const dir = 'test-results/visual/geo-trim-shader';
  fs.mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto('/?geoGreybox');
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady && (window as any).__geoTrimShader, null, { timeout: 180_000 });
  await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: true, nearDetail: true, shadows: true, resScale: 1 }));
  await page.waitForTimeout(4000);
  const lux = await page.evaluate(() => (window as any).__geoBuildings.families.find((f: any) => f.family === 3)?.osmId ?? 1279904801);
  const go = (kind: string, name: string) => page.evaluate(([k, n, l]) => {
    const w = window as any;
    if (k === 'view') w.__geoView(n); else if (k === 'plaza') w.__geoLook(176919880, 'street'); else if (k === 'plaza-close') w.__geoLook(891293825, 'close');
    else if (k === 'luxury') w.__geoLook(l, 'threequarter'); else if (k === 'boutique') w.__geoLook(248402647, 'threequarter'); else w.__geoLook(1199776974, 'threequarter');
  }, [kind, name, lux] as const);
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
  const shader = async (m: 'full' | 'lite') => { await page.evaluate((x) => (window as any).__geoTrimShader(x), m); await page.waitForTimeout(1500); };
  const out: Record<string, any> = {};
  const med = (xs: any[], k: string) => { const s = xs.map((x) => x[k]).sort((p: number, q: number) => p - q); return s[Math.floor(s.length / 2)]; };
  const sum = (xs: any[]) => ({ fps: med(xs, 'fps'), medianMs: med(xs, 'medianMs'), p95Ms: med(xs, 'p95Ms'), p99Ms: med(xs, 'p99Ms'), over50: xs.reduce((a, x) => a + x.over50, 0), drawCalls: xs[0].drawCalls, triangles: xs[0].triangles });
  // TRIM_SHORT=1: plaza and boutique only, 4 rounds, no screenshots (short check).
  const short = process.env.TRIM_SHORT === '1';
  const rounds = short ? 4 : 6;
  for (const [name, kind] of VIEWS.filter(([n]) => !short || n === 'plaza-street' || n === 'boutique-threequarter')) {
    await go(kind, name);
    await page.waitForTimeout(2000);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    if (!short) for (const m of ['full', 'lite'] as const) { await shader(m); await page.waitForTimeout(1000); await page.screenshot({ path: `${dir}/${name}-${m}.png` }); }
    if (name.endsWith('close')) continue; // visual-only views
    const F: any[] = [], L: any[] = [];
    const loads: number[] = [];
    for (let r = 0; r < rounds; r++) {
      await shader('full'); F.push(await sample()); loads.push(cpuLoad());
      await shader('lite'); L.push(await sample()); loads.push(cpuLoad());
    }
    const medLoad = [...loads].sort((a, b) => a - b)[Math.floor(loads.length / 2)];
    const wins = F.filter((f, i) => L[i].medianMs < f.medianMs - 0.3).length, losses = F.filter((f, i) => L[i].medianMs > f.medianMs + 0.3).length;
    const verdict = medLoad > 50 ? 'INCONCLUSIVE (CPU load ' + medLoad + ' %)' : wins >= rounds - 1 ? 'lite faster' : losses >= rounds - 1 ? 'lite slower' : 'no consistent difference';
    out[name] = { full: sum(F), lite: sum(L), rounds: F.map((f, i) => `${f.fps}/${L[i].fps}`), cpuLoad: loads, verdict };
    console.log('TRIM', name.padEnd(22), 'cpu load', loads.join(','), '→', verdict);
    console.log('TRIM', name.padEnd(22), 'full', JSON.stringify(out[name].full));
    console.log('TRIM', name.padEnd(22), 'lite', JSON.stringify(out[name].lite));
    console.log('TRIM', name.padEnd(22), 'per-round fps full/lite', out[name].rounds.join('  '));
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/geo-trim-shader.json', JSON.stringify({ out, errors }, null, 1));
  console.log('ERRORS', errors.length, errors[0] ?? '');
});
