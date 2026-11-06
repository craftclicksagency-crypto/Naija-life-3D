import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Paired, interleaved A/B (vsync on): in one page, at the same camera, the approved GEO-3B.2 look
 * and district styling alternate several times, so changes in background load hit both alike.
 * Optional third arm (PAIRED_HIDE=name1,name2) hides meshes in the styled state to attribute cost.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-perf-paired.spec.ts --project=desktop
 * Output: test-results/perf/geo-perf-paired-<label>.json
 */
const VIEWS: [string, string][] = [['plaza-street', 'plaza'], ['retail-threequarter', 'retail'], ['top', 'view'], ['boutique-threequarter', 'boutique']];

test('paired A/B: approved look vs district styling', async ({ page }) => {
  test.setTimeout(3_000_000);
  const label = process.env.PAIRED_LABEL ?? 'current';
  const rounds = Number(process.env.PAIRED_ROUNDS ?? '4');
  const views = (process.env.PAIRED_VIEWS ?? VIEWS.map((v) => v[0]).join(',')).split(',');
  const go = (kind: string, name: string) => page.evaluate(([k, n]) => {
    const w = window as any;
    if (k === 'view') w.__geoView(n); else if (k === 'plaza') w.__geoLook(176919880, 'street'); else if (k === 'boutique') w.__geoLook(248402647, 'threequarter'); else w.__geoLook(1199776974, 'threequarter');
  }, [kind, name] as const);
  const ready = () => page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady, null, { timeout: 180_000 });
  const sample = () => page.evaluate(() => new Promise<any>((resolve) => {
    const w = window as any, dts: number[] = [], cpu: number[] = [];
    let last = performance.now(); const t0 = last;
    const step = () => {
      const now = performance.now(); dts.push(now - last); last = now; cpu.push(w.__geoRec.lastRenderMs);
      if (now - t0 < 4000) requestAnimationFrame(step);
      else {
        const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; };
        resolve({ fps: Math.round((dts.length / ((now - t0) / 1000)) * 10) / 10, medianMs: q(dts, 0.5), p95Ms: q(dts, 0.95), p99Ms: q(dts, 0.99), over50: dts.filter((d) => d > 50).length, cpuMs: q(cpu, 0.5), drawCalls: w.__geoHud.drawCalls, triangles: w.__geoHud.triangles });
      }
    };
    requestAnimationFrame(step);
  }));
  const arm = async (variation: boolean, hide: string[], kind: string, name: string, extra: Record<string, unknown> = {}) => {
    await page.evaluate(([v, h, e]) => { (window as any).__geoSet({ variation: v, nearDetail: true, ...e }); (window as any).__geoHide(h); }, [variation, hide, extra] as const);
    await page.waitForTimeout(1500);
    await ready();
    await page.evaluate((h) => (window as any).__geoHide(h), hide);
    await go(kind, name);
    await page.waitForTimeout(2000);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    return sample();
  };
  await page.goto('/?geoGreybox');
  await ready();
  await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
  await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: true, nearDetail: true, shadows: true, resScale: 1 }));
  await page.waitForTimeout(3000);
  const extraHide = (process.env.PAIRED_HIDE ?? '').split(',').filter(Boolean);
  // PAIRED_SET: viewer settings for the third arm, e.g. {"nearDetail":false}.
  const extraSet = JSON.parse(process.env.PAIRED_SET ?? '{}');
  const third = extraHide.length > 0 || Object.keys(extraSet).length > 0;
  const out: Record<string, any> = {};
  for (const [name, kind] of VIEWS.filter(([n]) => views.includes(n))) {
    const A: any[] = [], B: any[] = [], C: any[] = [];
    for (let r = 0; r < rounds; r++) {
      A.push(await arm(false, [], kind, name));
      B.push(await arm(true, [], kind, name));
      if (third) C.push(await arm(true, extraHide, kind, name, extraSet));
    }
    const med = (xs: any[], k: string) => { const s = xs.map((x) => x[k]).sort((p: number, q: number) => p - q); return s[Math.floor(s.length / 2)]; };
    const sum = (xs: any[]) => ({ fps: med(xs, 'fps'), medianMs: med(xs, 'medianMs'), p95Ms: med(xs, 'p95Ms'), p99Ms: med(xs, 'p99Ms'), over50: xs.reduce((a, x) => a + x.over50, 0), cpuMs: med(xs, 'cpuMs'), drawCalls: xs[0].drawCalls, triangles: xs[0].triangles });
    out[name] = { approved: sum(A), styled: sum(B), ...(C.length ? { styledThird: sum(C), hidden: extraHide, set: extraSet } : {}), raw: { A, B, C } };
    console.log('PAIRED', label, name.padEnd(22), 'approved', JSON.stringify(sum(A)));
    console.log('PAIRED', label, name.padEnd(22), 'styled  ', JSON.stringify(sum(B)));
    if (C.length) console.log('PAIRED', label, name.padEnd(22), 'third   ', JSON.stringify(sum(C)), extraHide.join('+'), JSON.stringify(extraSet));
    console.log('PAIRED', label, name.padEnd(22), 'per-round fps approved/styled', A.map((a, i) => `${a.fps}/${B[i].fps}`).join('  '));
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-perf-paired-${label}.json`, JSON.stringify(out, null, 1));
});
