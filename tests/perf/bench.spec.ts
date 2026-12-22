import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { TouchDriver, centre } from '../mobile/helpers';
import { initScript, installDevTimers, sceneInventory } from './instrument';

/**
 * Performance benchmark (measurement only; no game code involved beyond the page itself).
 *
 * Same spawn, same scenarios, same order every run:
 *   idle → walk → sprint → camera rotate
 * Desktop drives keyboard + mouse; mobile drives the on-screen joystick and camera zone with
 * CDP touch. Two passes per target: a timing pass (frame times, per-system CPU in dev) and a
 * React pass (commits and components rendered, via a DevTools hook; it adds its own overhead,
 * so its frame times are not reported).
 *
 * PERF_TARGET=dev|prod chooses the dev server or the production preview (see
 * playwright.perf.config.ts). Results are written to test-results/perf/<target>-<project>.json.
 * Emulation on this PC's GPU is not phone FPS.
 */
const TARGET = process.env.PERF_TARGET ?? 'dev';
const SECONDS = Number(process.env.PERF_SECONDS ?? 8);
const LABEL = process.env.PERF_LABEL ?? 'run';

type Scenario = 'idle' | 'walk' | 'sprint' | 'rotate';
const SCENARIOS: Scenario[] = ['idle', 'walk', 'sprint', 'rotate'];

async function enter(page: Page) {
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await startIn(page, 'abuja-estate');
  const enterBtn = page.getByRole('button', { name: /Enter World/ });
  await expect(enterBtn).toBeEnabled({ timeout: 120_000 });
  await enterBtn.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(8000); // models, shaders and shadow maps settle
}

function stats(frames: number[]) {
  const s = [...frames].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  const total = frames.reduce((a, b) => a + b, 0);
  return {
    frames: frames.length,
    fps: Math.round((frames.length / (total / 1000)) * 10) / 10,
    avgMs: Math.round((total / frames.length) * 100) / 100,
    p50Ms: Math.round(q(0.5) * 10) / 10,
    p95Ms: Math.round(q(0.95) * 10) / 10,
    p99Ms: Math.round(q(0.99) * 10) / 10,
    maxMs: Math.round(s[s.length - 1] * 10) / 10,
    over33ms: frames.filter((f) => f > 33.4).length,
    over50ms: frames.filter((f) => f > 50).length,
  };
}

async function drive(page: Page, scenario: Scenario, mobile: boolean, touch: TouchDriver | null, ms: number) {
  const end = Date.now() + ms;
  if (scenario === 'idle') return page.waitForTimeout(ms);
  if (!mobile) {
    if (scenario === 'rotate') {
      const box = (await page.locator('canvas').boundingBox())!;
      const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      let x = cx, dir = 1;
      while (Date.now() < end) {
        x += dir * 12;
        if (Math.abs(x - cx) > 200) dir = -dir;
        await page.mouse.move(x, cy);
        await page.waitForTimeout(16);
      }
      await page.mouse.up();
      return;
    }
    const keys = scenario === 'walk' ? ['w'] : ['Shift', 's'];
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(ms);
    for (const k of keys.reverse()) await page.keyboard.up(k);
    return;
  }
  // Mobile: real on-screen controls through CDP touch.
  if (scenario === 'rotate') {
    const b = (await page.getByTestId('camera-zone').boundingBox())!;
    const cx = b.x + b.width * 0.6, cy = b.y + b.height * 0.5;
    await touch!.start(2, cx, cy);
    let x = cx, dir = 1;
    while (Date.now() < end) {
      x += dir * 8;
      if (Math.abs(x - cx) > 90) dir = -dir;
      await touch!.move(2, x, cy);
      await page.waitForTimeout(16);
    }
    await touch!.end(2);
    return;
  }
  const joy = await centre(page.getByTestId('joystick'));
  const sprint = page.getByTestId('sprint-toggle');
  if (scenario === 'sprint') await sprint.tap();
  const dy = scenario === 'walk' ? -46 : 46;
  await touch!.start(1, joy.x, joy.y);
  while (Date.now() < end) {
    await touch!.move(1, joy.x, joy.y + dy);
    await page.waitForTimeout(100);
  }
  await touch!.end(1);
  if (scenario === 'sprint') await sprint.tap();
}

/**
 * Chrome trace of one scenario: main-thread busy time split by kind, GPU-process busy time,
 * and the longest single tasks (to name hitches). Times are ms per second of wall time.
 */
async function traceScenario(page: Page, run: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  const categories = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'blink.user_timing', 'gpu', 'toplevel'].join(',');
  await cdp.send('Tracing.start', { categories, transferMode: 'ReturnAsStream' });
  const t0 = Date.now();
  await run();
  const wall = (Date.now() - t0) / 1000;
  const done = new Promise<string>((resolve) => cdp.once('Tracing.tracingComplete', (e) => resolve(e.stream as string)));
  await cdp.send('Tracing.end');
  const stream = await done;
  let raw = '';
  for (;;) {
    const chunk = await cdp.send('IO.read', { handle: stream });
    raw += chunk.base64Encoded ? Buffer.from(chunk.data, 'base64').toString() : chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send('IO.close', { handle: stream });
  await cdp.detach();
  type Ev = { name: string; ph: string; pid: number; tid: number; ts: number; dur?: number; args?: { name?: string; data?: unknown } };
  const events = (JSON.parse(raw).traceEvents ?? JSON.parse(raw)) as Ev[];
  const threads = new Map<string, string>();
  for (const e of events) if (e.ph === 'M' && e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args?.name ?? '');
  // The page's main thread: the CrRendererMain with the most animation frames.
  const rafCount = new Map<string, number>();
  for (const e of events) if (e.name === 'FireAnimationFrame') rafCount.set(`${e.pid}:${e.tid}`, (rafCount.get(`${e.pid}:${e.tid}`) ?? 0) + 1);
  const main = [...rafCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const gpuMain = [...threads.entries()].find(([, n]) => n === 'CrGpuMain')?.[0];
  const busy = (key: string | undefined) => {
    if (!key) return 0;
    // Top-level tasks only (nested RunTask would double count).
    let total = 0, end = 0;
    const tasks = events.filter((e) => `${e.pid}:${e.tid}` === key && e.ph === 'X' && (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') && e.dur).sort((a, b) => a.ts - b.ts);
    for (const t of tasks) {
      if (t.ts >= end) {
        total += t.dur!;
        end = t.ts + t.dur!;
      }
    }
    return total / 1000;
  };
  const sumBy = (key: string | undefined, names: string[]) => {
    let total = 0, end = 0;
    const evs = events.filter((e) => `${e.pid}:${e.tid}` === key && e.ph === 'X' && names.includes(e.name) && e.dur).sort((a, b) => a.ts - b.ts);
    for (const t of evs) {
      if (t.ts >= end) {
        total += t.dur!;
        end = t.ts + t.dur!;
      }
    }
    return total / 1000;
  };
  const per = (ms: number) => Math.round((ms / wall) * 10) / 10;
  const mainTasks = events.filter((e) => `${e.pid}:${e.tid}` === main && e.ph === 'X' && e.name === 'RunTask' && e.dur).sort((a, b) => b.dur! - a.dur!);
  // Name what the longest tasks were doing: the longest child events inside each.
  const longest = mainTasks.slice(0, 5).map((t) => {
    const kids = events
      .filter((e) => `${e.pid}:${e.tid}` === main && e.ph === 'X' && e.dur && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur! && e !== t && e.name !== 'RunTask')
      .sort((a, b) => b.dur! - a.dur!)
      .slice(0, 4)
      .map((k) => `${k.name} ${Math.round(k.dur! / 1000)}ms`);
    return `${Math.round(t.dur! / 1000)}ms: ${kids.join(', ')}`;
  });
  return {
    wallSeconds: Math.round(wall * 10) / 10,
    mainThreadBusyMsPerSec: per(busy(main)),
    animationFrameMsPerSec: per(sumBy(main, ['FireAnimationFrame'])),
    gcMsPerSec: per(sumBy(main, ['MinorGC', 'MajorGC', 'V8.GC_SCAVENGER', 'V8.GCScavenger', 'V8.GC_MC_BACKGROUND_EVACUATE_COPY', 'BlinkGC.AtomicPhase', 'V8.GCFinalizeMC'])),
    styleLayoutPaintMsPerSec: per(sumBy(main, ['UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'UpdateLayer', 'Commit'])),
    otherScriptMsPerSec: per(sumBy(main, ['FunctionCall', 'TimerFire', 'EventDispatch', 'v8.callFunction']) - 0),
    gpuProcessBusyMsPerSec: per(busy(gpuMain)),
    longestMainTasks: longest,
  };
}

async function runTracePass(browser: Browser, opts: { baseURL: string; viewport: { width: number; height: number }; mobile: boolean; dpr: number }) {
  const ctx = await browser.newContext({ baseURL: opts.baseURL, viewport: opts.viewport, hasTouch: opts.mobile, isMobile: opts.mobile, deviceScaleFactor: opts.dpr });
  const page = await ctx.newPage();
  await page.addInitScript(initScript, { countReact: false });
  await enter(page);
  const touch = opts.mobile ? await TouchDriver.create(page, 'chromium') : null;
  const out: Record<string, unknown> = {};
  for (const sc of SCENARIOS) {
    out[sc] = await traceScenario(page, () => drive(page, sc, opts.mobile, touch, SECONDS * 1000));
    await page.waitForTimeout(1500);
  }
  await ctx.close();
  return out;
}

async function runPass(browser: Browser, opts: { baseURL: string; viewport: { width: number; height: number }; mobile: boolean; dpr: number }, countReact: boolean) {
  const ctx = await browser.newContext({ baseURL: opts.baseURL, viewport: opts.viewport, hasTouch: opts.mobile, isMobile: opts.mobile, deviceScaleFactor: opts.dpr });
  const page = await ctx.newPage();
  await page.addInitScript(initScript, { countReact });
  await enter(page);
  const touch = opts.mobile ? await TouchDriver.create(page, 'chromium') : null;
  const dev = TARGET === 'dev' && !countReact ? await page.evaluate(installDevTimers) : null;
  const inventory = TARGET === 'dev' ? await page.evaluate(sceneInventory) : null;
  const out: Record<string, unknown> = {};
  for (const sc of SCENARIOS) {
    await page.evaluate(() => {
      const w = window as any;
      w.__perf.frames = [];
      w.__perf.react = {};
      if (w.__perfTimers) {
        w.__perfTimers.cb = {};
        w.__perfTimers.render = { ms: 0, calls: 0 };
        w.__perfTimers.physics = {};
      }
      w.__perf.heap0 = (performance as any).memory?.usedJSHeapSize ?? 0;
      w.__perf.heapUp = 0;
      w.__perf.heapPrev = w.__perf.heap0;
      w.__perf.heapTimer = setInterval(() => {
        const h = (performance as any).memory?.usedJSHeapSize ?? 0;
        if (h > w.__perf.heapPrev) w.__perf.heapUp += h - w.__perf.heapPrev;
        w.__perf.heapPrev = h;
      }, 100);
      w.__perf.recording = true;
    });
    const t0 = Date.now();
    await drive(page, sc, opts.mobile, touch, SECONDS * 1000);
    const elapsed = (Date.now() - t0) / 1000;
    const r = await page.evaluate(() => {
      const w = window as any;
      w.__perf.recording = false;
      clearInterval(w.__perf.heapTimer);
      return { frames: w.__perf.frames as number[], react: w.__perf.react, timers: w.__perfTimers ?? null, heapUpMB: w.__perf.heapUp / 1048576 };
    });
    const st = stats(r.frames);
    const perFrame = (e: { ms: number; calls: number }) => ({ msPerFrame: Math.round((e.ms / r.frames.length) * 1000) / 1000, callsPerFrame: Math.round((e.calls / r.frames.length) * 10) / 10 });
    out[sc] = countReact
      ? {
          react: Object.fromEntries(
            Object.entries(r.react as Record<string, { commits: number; fibers: number }>).map(([k, v]) => [
              k,
              { commitsPerSec: Math.round((v.commits / elapsed) * 10) / 10, componentsRenderedPerSec: Math.round(v.fibers / elapsed), componentsPerCommit: Math.round(v.fibers / Math.max(1, v.commits)) },
            ])
          ),
        }
      : {
          ...st,
          jsHeapAllocMBps: Math.round((r.heapUpMB / elapsed) * 100) / 100,
          ...(r.timers
            ? {
                renderSubmitMsPerFrame: perFrame(r.timers.render).msPerFrame,
                useFrame: Object.fromEntries(Object.entries(r.timers.cb as Record<string, { ms: number; calls: number }>).map(([k, v]) => [k, perFrame(v)])),
                physics: Object.fromEntries(Object.entries(r.timers.physics as Record<string, { ms: number; calls: number }>).map(([k, v]) => [k, perFrame(v)])),
              }
            : {}),
        };
    await page.waitForTimeout(1500);
  }
  await ctx.close();
  return { dev, inventory, scenarios: out };
}

test('performance benchmark', async ({ browser }, testInfo) => {
  test.setTimeout(900_000);
  const p = testInfo.project.use as { viewport: { width: number; height: number }; isMobile?: boolean; deviceScaleFactor?: number; baseURL: string };
  const opts = { baseURL: p.baseURL, viewport: p.viewport, mobile: !!p.isMobile, dpr: p.deviceScaleFactor ?? 1 };
  const timing = await runPass(browser, opts, false);
  const react = await runPass(browser, opts, true);
  const trace = await runTracePass(browser, opts);
  const result = {
    label: LABEL,
    target: TARGET,
    project: testInfo.project.name,
    viewport: opts.viewport,
    deviceScaleFactor: opts.dpr,
    seconds: SECONDS,
    gpu: await (async () => {
      const ctx = await browser.newContext();
      const pg = await ctx.newPage();
      const g = await pg.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
      });
      await ctx.close();
      return g;
    })(),
    timing,
    react: react.scenarios,
    trace,
  };
  const fs = await import('node:fs');
  fs.mkdirSync('test-results/perf', { recursive: true });
  const file = `test-results/perf/${LABEL}-${TARGET}-${testInfo.project.name}.json`;
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log(`PERF RESULT ${file}`);
});
