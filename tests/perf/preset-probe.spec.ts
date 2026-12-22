import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';

/**
 * DIAGNOSTIC: GPU and frame cost of each graphics preset, standing still at spawn.
 * Uses the dev hook __setGraphics and __naijaTest.perf.setShadows. Frame times come from a
 * requestAnimationFrame loop; GPU-process busy time from a Chrome trace. Dev build.
 */
test('preset cost probe', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'abuja-estate');
  const enterBtn = page.getByRole('button', { name: /Enter World/ });
  await expect(enterBtn).toBeEnabled({ timeout: 120_000 });
  await enterBtn.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(8000);
  const cdp = await page.context().newCDPSession(page);
  const measure = async (label: string) => {
    await page.waitForTimeout(2500);
    await cdp.send('Tracing.start', { categories: 'toplevel,gpu', transferMode: 'ReturnAsStream' });
    const r = await page.evaluate(
      () =>
        new Promise<{ fps: number; p50: number; p95: number; calls: number; tris: number; pr: number; canvas: string }>((resolve) => {
          const w = window as any;
          const fr: number[] = [];
          let last = 0;
          const t0 = performance.now();
          const step = (t: number) => {
            if (last) fr.push(t - last);
            last = t;
            if (performance.now() - t0 < 6000) requestAnimationFrame(step);
            else {
              const s = [...fr].sort((a, b) => a - b);
              const gl = w.__r3fGame.gl;
              resolve({ fps: Math.round((fr.length / (fr.reduce((a, b) => a + b, 0) / 1000)) * 10) / 10, p50: Math.round(s[Math.floor(s.length / 2)] * 10) / 10, p95: Math.round(s[Math.floor(s.length * 0.95)] * 10) / 10, calls: gl.info.render.calls, tris: gl.info.render.triangles, pr: gl.getPixelRatio(), canvas: `${gl.domElement.width}x${gl.domElement.height}` });
            }
          };
          requestAnimationFrame(step);
        })
    );
    const done = new Promise<string>((res) => cdp.once('Tracing.tracingComplete', (e) => res(e.stream as string)));
    await cdp.send('Tracing.end');
    const h = await done;
    let raw = '';
    for (;;) {
      const c = await cdp.send('IO.read', { handle: h });
      raw += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data;
      if (c.eof) break;
    }
    type Ev = { name: string; ph: string; pid: number; tid: number; ts: number; dur?: number; args?: { name?: string } };
    const ev = (JSON.parse(raw).traceEvents ?? []) as Ev[];
    const gpu = ev.find((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrGpuMain');
    let busy = 0, end = 0;
    for (const e of ev.filter((x) => gpu && x.pid === gpu.pid && x.tid === gpu.tid && x.ph === 'X' && x.dur && (x.name === 'ThreadControllerImpl::RunTask' || x.name === 'RunTask')).sort((a, b) => a.ts - b.ts))
      if (e.ts >= end) {
        busy += e.dur!;
        end = e.ts + e.dur!;
      }
    const row = `${label}: ${r.fps} fps, p50 ${r.p50} ms, p95 ${r.p95} ms, GPU process busy ${Math.round(busy / 1000 / 6)} ms/s, ${r.calls} draw calls, ${Math.round(r.tris / 1000)}k tris, pixel ratio ${r.pr}, canvas ${r.canvas}`;
    console.log('PRESET', testInfo.project.name, row);
  };
  for (const q of ['high', 'medium', 'low'] as const) {
    await page.evaluate((q) => (window as any).__setGraphics(q), q);
    await measure(q);
  }
  await page.evaluate(() => (window as any).__setGraphics('medium'));
  await page.evaluate(() => (window as any).__naijaTest.perf.setShadows(false));
  await measure('medium, shadow pass paused');
  await page.evaluate(() => (window as any).__naijaTest.perf.setShadows(true));
});
