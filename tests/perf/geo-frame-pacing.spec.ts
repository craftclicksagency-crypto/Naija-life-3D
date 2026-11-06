import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * GEO-3B.2 frame-pacing investigation: per-frame durations with renderer counters and subsystem
 * events (near-detail cells, evictions, shadow renders, shader programs, geometries) plus Chrome
 * long tasks, for startup, static views, camera jumps and a street flight. Slow frames (> 50 ms)
 * are attributed to the events inside them.
 *   PACING_LABEL=before PACING_RES=1 PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/geo-frame-pacing.spec.ts --project=desktop
 * PACING_FAMILIES=0 measures the approved GEO-3B.2 look (district styling and boutique off).
 * Output: test-results/perf/geo-pacing-<label>-res<res>[-nofamilies][-uncapped].json (summary + raw).
 */
type Frame = { t: number; dt: number; calls: number; tris: number; programs: number; geometries: number; textures: number; shadow: number; cells: number; pending: number; renderMs: number; heapMB: number };
type Ev = { t: number; type: string; ms?: number; detail?: unknown };

function summarise(name: string, frames: Frame[], events: Ev[], longTasks: { start: number; dur: number }[]) {
  const dts = frames.map((f) => f.dt).filter((d) => d > 0);
  const s = [...dts].sort((a, b) => a - b);
  const q = (p: number) => (s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : 0);
  const total = dts.reduce((a, b) => a + b, 0);
  const spikes = frames.filter((f) => f.dt > 50).map((f, i, arr) => {
    const t0 = f.t - f.dt, t1 = f.t;
    const idx = frames.indexOf(f);
    const prev = idx > 0 ? frames[idx - 1] : f;
    const causes: string[] = [];
    for (const e of events) if (e.t > t0 && e.t <= t1 + 1) causes.push(e.ms != null ? `${e.type}(${e.ms.toFixed(1)}ms main)` : e.type);
    if (f.programs > prev.programs) causes.push(`shader-compile(+${f.programs - prev.programs})`);
    if (f.shadow > prev.shadow) causes.push('shadow-render');
    if (f.geometries > prev.geometries) causes.push(`geometry-upload(+${f.geometries - prev.geometries})`);
    if (f.geometries < prev.geometries) causes.push(`geometry-dispose(${f.geometries - prev.geometries})`);
    if (prev.heapMB - f.heapMB > 1) causes.push(`gc(-${(prev.heapMB - f.heapMB).toFixed(1)}MB)`);
    if (f.renderMs > 25) causes.push(`render-call(${Math.round(f.renderMs)}ms cpu: waiting on GPU or submitting)`);
    for (const lt of longTasks) if (lt.start < t1 && lt.start + lt.dur > t0) causes.push(`longtask(${Math.round(lt.dur)}ms)`);
    void arr;
    return { dt: Math.round(f.dt), causes: causes.length ? [...new Set(causes)] : ['(none recorded: GPU/compositor or untracked)'] };
  });
  const last = frames[frames.length - 1];
  return {
    name, frames: dts.length, seconds: Math.round(total / 100) / 10,
    fps: dts.length ? Math.round((dts.length * 1000 / total) * 10) / 10 : 0,
    medianMs: q(0.5), p95Ms: q(0.95), p99Ms: q(0.99), maxMs: Math.round(s[s.length - 1] ?? 0),
    over33: dts.filter((d) => d > 33.4).length, over50: spikes.length,
    drawCalls: last?.calls, triangles: last?.tris, programs: last?.programs, geometries: last?.geometries, nearCellsBuilt: last?.cells,
    shadowRenders: frames.length ? last.shadow - frames[0].shadow : 0,
    renderCallMedianMs: frames.length ? [...frames.map((x) => x.renderMs)].sort((a, b) => a - b)[frames.length >> 1].toFixed(2) : 0,
    heapStartMB: frames[0]?.heapMB?.toFixed(1), heapEndMB: last?.heapMB?.toFixed(1),
    spikes,
  };
}

test('frame pacing investigation', async ({ page }) => {
  test.setTimeout(1_500_000);
  const label = process.env.PACING_LABEL ?? 'current';
  const res = Number(process.env.PACING_RES ?? '1');
  const uncapped = process.env.PERF_UNCAPPED === '1';
  await page.addInitScript(() => {
    (window as any).__longTasks = [];
    try {
      new PerformanceObserver((list) => { for (const e of list.getEntries()) (window as any).__longTasks.push({ start: e.startTime, dur: e.duration }); }).observe({ type: 'longtask', buffered: true });
    } catch { /* not supported */ }
  });
  // PACING_FAMILIES=0 measures the approved GEO-3B.2 look (district styling and boutique off).
  const families = process.env.PACING_FAMILIES !== '0';
  await page.goto(families ? '/?geoGreybox' : '/?geoGreybox&variation=0');
  await page.waitForFunction(() => (window as any).__geoRec, null, { timeout: 120_000 });
  const out: Record<string, unknown> = {};
  const record = async (name: string, ms: number, action?: () => Promise<void>) => {
    await page.evaluate(() => { (window as any).__longTasks.length = 0; (window as any).__geoRec.start(); });
    if (action) await action();
    else await page.waitForTimeout(ms);
    const data = await page.evaluate(() => ({ ...(window as any).__geoRec.stop(), longTasks: [...(window as any).__longTasks] }));
    const sum = summarise(name, data.frames, data.events, data.longTasks);
    out[name] = { summary: sum, events: data.events.length, longTasks: data.longTasks.length, ...(name === 'flight' ? { frames: data.frames, eventList: data.events, longTaskList: data.longTasks } : {}) };
    console.log('PACE', label, `res${res}`, families ? 'families' : 'approved', uncapped ? 'uncapped' : 'vsync', JSON.stringify({ ...sum, spikes: undefined }), '| spikes:', JSON.stringify(sum.spikes.slice(0, 6)));
    return sum;
  };
  // 1. Startup: from the first frame, 25 s (textures, initial view, first cells, shader compiles).
  if (process.env.PACING_ONLY !== 'flight') await record('startup', 25_000); else await page.waitForTimeout(15_000);
  console.log('STARTUP measures', JSON.stringify(await page.evaluate(() => performance.getEntriesByType('measure').filter((m) => m.name.startsWith('geo:')).map((m) => ({ name: m.name, start: Math.round(m.startTime), ms: Math.round(m.duration) })))), 'longtasks>200ms', JSON.stringify(await page.evaluate(() => (window as any).__longTasks.filter((l: any) => l.dur > 200).map((l: any) => ({ start: Math.round(l.start), ms: Math.round(l.dur) })))));
  await page.waitForFunction(() => (window as any).__geoBuildings?.texturesReady, null, { timeout: 120_000 });
  await page.evaluate((r) => (window as any).__geoSet({ legend: false, labels: true, nearDetail: true, resScale: r }), res);
  await page.waitForTimeout(3000);
  const allViews: [string, string][] = [['street', 'view'], ['junction', 'view'], ['plaza-street', 'plaza'], ['retail-threequarter', 'retail'], ['overhead', 'view'], ['top', 'view'], ['boutique-threequarter', 'boutique']];
  const quick = process.env.PACING_QUICK === '1';
  const onlyFlight = process.env.PACING_ONLY === 'flight';
  const views = onlyFlight ? [] : quick ? allViews.filter(([n]) => n === 'street' || n === 'plaza-street') : allViews;
  const go = (name: string, kind: string) => page.evaluate(([n, k]) => {
    const w = window as any;
    if (k === 'view') w.__geoView(n); else if (k === 'plaza') w.__geoLook(176919880, 'street'); else if (k === 'boutique') w.__geoLook(248402647, 'threequarter'); else w.__geoLook(1199776974, 'threequarter');
  }, [name, kind] as const);
  for (const [name, kind] of views) {
    // 2. The camera jump itself: the first 6 s after moving (cells, uploads, shadows).
    await record(`${name}:jump`, 6000, async () => { await go(name, kind); await page.waitForTimeout(6000); });
    // 3. Steady state: warmed up, static camera, 8 s.
    await page.waitForTimeout(2000);
    const steady = await record(`${name}:steady`, 8000);
    // The on-screen display summarises the last 5 s: compare it with the recorder's numbers.
    const hudNow = await page.evaluate(() => ({ ...(window as any).__geoHud }));
    console.log('HUDCHECK', name, 'display p95', hudNow.p95Ms.toFixed(1), 'median', hudNow.medianMs.toFixed(1), 'fps', hudNow.fps.toFixed(1), 'calls', hudNow.drawCalls, '| recorder (8 s) p95', steady.p95Ms, 'median', steady.medianMs, 'fps', steady.fps, 'calls', steady.drawCalls);
  }
  // 4. Street flight at 10 m/s along three named streets (new cells stream in, old ones leave).
  const path = await page.evaluate(() => {
    const w = window as any;
    const pick = (n: string) => (w.__geoRoadsByName(n)[0] ?? []) as [number, number][];
    return [...pick('Aminu Kano Crescent'), ...pick('Alexandria Crescent'), ...pick('Monrovia Street')];
  });
  if (!quick) await record('flight', 0, async () => { await page.evaluate((p) => (window as any).__geoFly(p, 10), path); });
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/geo-pacing-${label}-res${res}${families ? '' : '-nofamilies'}${uncapped ? '-uncapped' : ''}.json`, JSON.stringify(out, null, 1));
});
