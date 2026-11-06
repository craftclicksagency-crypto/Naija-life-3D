import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B performance gate (vsync on, as the user plays): at fixed cameras, per-frame interval,
 * CPU time of renderer.render() and GPU time (EXT_disjoint_timer_query_webgl2 when exposed), for
 * the approved look (?variation=0) and district styling, plus A/B toggles of each new part,
 * alternated three times. Run with no other browser or test using the GPU:
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-perf-gate.spec.ts --project=desktop
 * Output: test-results/perf/geo-perf-gate-<label>.json (GATE_LABEL, default "current").
 */
const VIEWS: [string, string][] = [['plaza-street', 'plaza'], ['retail-threequarter', 'retail'], ['top', 'view'], ['boutique-threequarter', 'boutique']];
const GLB = ['kit-glb-walls-near', 'kit-glb-roofs-near', 'kit-glb-metal-near', 'kit-glb-interior', 'kit-glb-glass', 'kit-glb-walls-far', 'kit-glb-roofs-far', 'kit-glb-metal-far'];

test('GEO-3B performance gate', async ({ page }) => {
  test.setTimeout(3_000_000);
  const label = process.env.GATE_LABEL ?? 'current';
  const toggles = process.env.GATE_TOGGLES !== '0';
  const ready = () => page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady && (window as any).__geoBuildings?.glbReady, null, { timeout: 180_000 });
  const go = (name: string, kind: string) => page.evaluate(([n, k]) => {
    const w = window as any;
    if (k === 'view') w.__geoView(n); else if (k === 'plaza') w.__geoLook(176919880, 'street'); else if (k === 'boutique') w.__geoLook(248402647, 'threequarter'); else w.__geoLook(1199776974, 'threequarter');
  }, [name, kind] as const);
  /** 5 s of frames: interval, CPU render time and GPU time (median, p95), frames over 50 ms. */
  const sample = () => page.evaluate(() => new Promise<any>((resolve) => {
    const w = window as any, dts: number[] = [], cpu: number[] = [];
    const g0 = w.__geoGpu?.samples.length ?? 0;
    let last = performance.now(); const t0 = last;
    const step = () => {
      const now = performance.now(); dts.push(now - last); last = now; cpu.push(w.__geoRec.lastRenderMs);
      if (now - t0 < 5000) requestAnimationFrame(step);
      else {
        const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10; };
        const gpu: number[] = w.__geoGpu?.samples.slice(g0) ?? [];
        resolve({ fps: Math.round((dts.length / ((now - t0) / 1000)) * 10) / 10, medianMs: q(dts, 0.5), p95Ms: q(dts, 0.95), p99Ms: q(dts, 0.99), over50: dts.filter((d) => d > 50).length, cpuMedianMs: q(cpu, 0.5), gpuMedianMs: gpu.length ? q(gpu, 0.5) : null, gpuP95Ms: gpu.length ? q(gpu, 0.95) : null, gpuSamples: gpu.length, drawCalls: w.__geoHud.drawCalls, triangles: w.__geoHud.triangles });
      }
    };
    requestAnimationFrame(step);
  }));
  const settle = async () => {
    await page.waitForTimeout(2000);
    await page.waitForFunction(() => ((window as any).__geoLod?.pending ?? 0) === 0, null, { timeout: 30_000 });
    await page.waitForTimeout(3000);
  };
  const set = async (o: any, hide: string[]) => { await page.evaluate(([oo, h]) => { (window as any).__geoSet(oo); (window as any).__geoHide(h); }, [o, hide] as const); await page.waitForTimeout(2500); };
  const out: Record<string, any> = {};
  for (const url of ['/?geoGreybox&variation=0', '/?geoGreybox']) {
    const tag = url.includes('variation=0') ? 'approved' : 'styled';
    await page.goto(url);
    await ready();
    await page.addStyleTag({ content: '[data-testid=geo-district],[data-testid=geo-sample-review],[data-testid=geo-credits]{display:none!important}' });
    await page.evaluate(() => (window as any).__geoSet({ legend: false, labels: true, nearDetail: true, shadows: true, resScale: 1 }));
    await page.waitForTimeout(4000);
    out.gpuTimer = await page.evaluate(() => (window as any).__geoGpu?.available ?? false);
    for (const [name, kind] of VIEWS) {
      await go(name, kind);
      await settle();
      const base: any[] = [];
      base.push(await sample());
      if (tag === 'styled' && toggles) {
        const variants: [string, any, string[]][] = [
          ['no family trim', {}, ['kit-trim']], ['no near detail', { nearDetail: false }, []], ['no boutique', {}, GLB],
          ['no roofs', {}, ['kit-roofs']], ['no far walls', {}, ['kit-walls-far']], ['no shadows', { shadows: false }, []], ['no labels', { labels: false }, []],
        ];
        for (const [vName, o, hide] of variants) {
          const a: any[] = [], b: any[] = [];
          for (let k = 0; k < 3; k++) {
            await set({ nearDetail: true, shadows: true, labels: true }, []); a.push(await sample());
            await set({ nearDetail: true, shadows: true, labels: true, ...o }, hide); b.push(await sample());
          }
          await set({ nearDetail: true, shadows: true, labels: true }, []);
          const med = (xs: any[], k: string) => [...xs.map((x) => x[k])].sort((p, q) => p - q)[1];
          out[`${tag} ${name} | ${vName}`] = { with: { fps: med(a, 'fps'), median: med(a, 'medianMs'), gpu: med(a, 'gpuMedianMs'), cpu: med(a, 'cpuMedianMs') }, without: { fps: med(b, 'fps'), median: med(b, 'medianMs'), gpu: med(b, 'gpuMedianMs'), cpu: med(b, 'cpuMedianMs') } };
          console.log('TOGGLE', name.padEnd(22), vName.padEnd(15), 'with', JSON.stringify(out[`${tag} ${name} | ${vName}`].with), 'without', JSON.stringify(out[`${tag} ${name} | ${vName}`].without));
        }
      }
      base.push(await sample(), await sample());
      out[`${tag} ${name}`] = base;
      for (const s of base) console.log('GATE', label, tag.padEnd(8), name.padEnd(22), JSON.stringify(s));
    }
  }
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-perf-gate-${label}.json`, JSON.stringify(out, null, 1));
  console.log('GPUTIMER', out.gpuTimer);
});
