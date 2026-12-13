import { advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

/**
 * Wuse II motion benchmark (measurement only): the same scenarios in the same order on every run, to
 * compare versions under comparable machine conditions.
 *
 *   entry (cold, then warm) → standing → walking → sprinting → manual driving → auto drive
 *
 * Per scenario (dev build, which exposes the renderer and the test hooks):
 *  - frame times: fps, p50/p95/p99/max, frames over 33 and 50 ms;
 *  - main thread: long animation frames (LoAF API) with their script time and the scripts that ran;
 *  - GPU: elapsed GPU time per frame (EXT_disjoint_timer_query_webgl2) when the browser exposes it;
 *  - renderer: draw calls and triangles (mean, max), shadow-map renders, shader programs compiled,
 *    GPU geometries and textures created, JS heap;
 *  - machine: CPU load before and after (other applications included) — runs above 50 % are flagged
 *    INCONCLUSIVE in the output and must not be used to claim a difference.
 *
 * PERF_LABEL names the output: test-results/perf/motion-<label>-<project>.json.
 * PERF_TARGET=prod measures the entries, then standing, walking and sprinting from the spawn (keyboard
 * only: the production build has no test hooks; frame times and long animation frames, no renderer counters).
 */
type W = Record<string, any>;
const LABEL = process.env.PERF_LABEL ?? 'run';
const TARGET = process.env.PERF_TARGET ?? 'dev';
const SECONDS = Number(process.env.PERF_SECONDS ?? 10);
const cpuLoad = () => { try { return Number(execSync('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor).LoadPercentage"').toString().trim()); } catch { return -1; } };

/** Installed before the page runs: frame intervals, LoAF entries, GPU timer queries around gl.render. */
function initProbe() {
  const w = window as unknown as W;
  const P = (w.__bench = { rec: false, frames: [] as number[], loaf: [] as W[], gpu: [] as number[], last: 0 });
  const loop = (t: number) => { if (P.rec && P.last) P.frames.push(t - P.last); P.last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  try {
    new PerformanceObserver((list) => {
      if (!P.rec) return;
      for (const e of list.getEntries() as unknown as W[]) P.loaf.push({ duration: e.duration, blocking: e.blockingDuration, render: e.renderStart ? e.duration - (e.renderStart - e.startTime) : 0, scripts: (e.scripts ?? []).map((s: W) => ({ d: s.duration, src: `${(s.sourceURL ?? '').split('/').pop()}:${s.sourceFunctionName ?? ''}`, inv: s.invoker })) });
    }).observe({ type: 'long-animation-frame', buffered: false });
  } catch { /* LoAF unsupported */ }
}

const stats = (f: number[]) => {
  const s = [...f].sort((a, b) => a - b), n = f.length || 1, tot = f.reduce((a, b) => a + b, 0) || 1;
  const q = (p: number) => +(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0).toFixed(1);
  return { frames: f.length, fps: +((n / tot) * 1000).toFixed(1), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +(s[s.length - 1] ?? 0).toFixed(1), over33: f.filter((x) => x > 33.4).length, over50: f.filter((x) => x > 50).length };
};

/** In the page (dev): per-frame renderer counters and GPU time while recording. */
function installRendererProbe() {
  const w = window as unknown as W;
  const st = w.__r3fGame, gl = st.gl, P = w.__bench;
  if (gl.__benched) return true;
  gl.__benched = true;
  const ctx = gl.getContext();
  const tq = ctx.getExtension('EXT_disjoint_timer_query_webgl2');
  P.hasGpuTimer = !!tq;
  P.r = { calls: [] as number[], tris: [] as number[], shadow: 0, renderMs: [] as number[] };
  const pending: { q: WebGLQuery; shadow: boolean }[] = [];
  P.gpuShadow = [] as number[];
  const orig = gl.render.bind(gl);
  gl.render = (...a: unknown[]) => {
    if (!P.rec) return orig(...a);
    const shadowNow = gl.shadowMap.enabled && gl.shadowMap.needsUpdate;
    let q: WebGLQuery | null = null;
    if (tq) { q = ctx.createQuery(); ctx.beginQuery(tq.TIME_ELAPSED_EXT, q); }
    const t0 = performance.now();
    orig(...a);
    P.r.renderMs.push(performance.now() - t0);
    if (tq && q) { ctx.endQuery(tq.TIME_ELAPSED_EXT); pending.push({ q, shadow: shadowNow }); }
    if (shadowNow) P.r.shadow++;
    P.r.calls.push(gl.info.render.calls); P.r.tris.push(gl.info.render.triangles);
    // collect finished GPU timings
    while (tq && pending.length && ctx.getQueryParameter(pending[0].q, ctx.QUERY_RESULT_AVAILABLE)) {
      const qq = pending.shift()!;
      if (!ctx.getParameter(tq.GPU_DISJOINT_EXT)) (qq.shadow ? P.gpuShadow : P.gpu).push(ctx.getQueryParameter(qq.q, ctx.QUERY_RESULT) / 1e6);
      ctx.deleteQuery(qq.q);
    }
  };
  return true;
}

async function record(page: Page, ms: number, during: () => Promise<void>) {
  const before = await page.evaluate(() => { const w = window as unknown as W, gl = w.__r3fGame?.gl; const P = w.__bench; P.frames = []; P.loaf = []; P.gpu = []; P.gpuShadow = []; if (P.r) { P.r.calls = []; P.r.tris = []; P.r.shadow = 0; P.r.renderMs = []; } P.rec = true; return { programs: gl?.info.programs?.length ?? 0, geometries: gl?.info.memory.geometries ?? 0, textures: gl?.info.memory.textures ?? 0, heap: (performance as unknown as W).memory?.usedJSHeapSize ?? 0, cells: w.__geoLod?.cellsReady ?? null }; });
  const cpu0 = cpuLoad();
  const t0 = Date.now();
  await during();
  const rest = ms - (Date.now() - t0);
  if (rest > 0) await page.waitForTimeout(rest);
  const cpu1 = cpuLoad();
  const r = await page.evaluate((b) => {
    const w = window as unknown as W, gl = w.__r3fGame?.gl, P = w.__bench;
    P.rec = false;
    const mean = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
    const scripts: Record<string, { ms: number; n: number }> = {};
    for (const l of P.loaf) for (const s of l.scripts) { const k = `${s.inv ?? ''} ${s.src}`.slice(0, 120); (scripts[k] ??= { ms: 0, n: 0 }).ms += s.d; scripts[k].n++; }
    return {
      frames: P.frames,
      gpu: P.gpu,
      gpuShadow: P.gpuShadow ?? [],
      loaf: { count: P.loaf.length, totalMs: Math.round(P.loaf.reduce((a: number, l: W) => a + l.duration, 0)), blockingMs: Math.round(P.loaf.reduce((a: number, l: W) => a + l.blocking, 0)), topScripts: Object.entries(scripts).sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, v]) => ({ script: k, ms: Math.round(v.ms), n: v.n })) },
      renderer: P.r ? { callsMean: mean(P.r.calls), callsMax: Math.max(0, ...P.r.calls), trisMean: mean(P.r.tris), trisMax: Math.max(0, ...P.r.tris), shadowRenders: P.r.shadow, renderCpuP95: +([...P.r.renderMs].sort((x: number, y: number) => x - y)[Math.floor(P.r.renderMs.length * 0.95)] ?? 0).toFixed(1) } : null,
      programsCompiled: (gl?.info.programs?.length ?? 0) - b.programs,
      geometriesAdded: (gl?.info.memory.geometries ?? 0) - b.geometries,
      texturesAdded: (gl?.info.memory.textures ?? 0) - b.textures,
      heapMB: +(((performance as unknown as W).memory?.usedJSHeapSize ?? 0) / 1048576).toFixed(1),
      heapDeltaMB: +((((performance as unknown as W).memory?.usedJSHeapSize ?? 0) - b.heap) / 1048576).toFixed(1),
      cells: { before: b.cells, after: w.__geoLod?.cellsReady ?? null },
      at: [Math.round(w.__playerPos?.x ?? 0), Math.round(w.__playerPos?.z ?? 0)],
    };
  }, before);
  const g = [...r.gpu].sort((a: number, b: number) => a - b), gs = [...r.gpuShadow].sort((a: number, b: number) => a - b);
  return { ...stats(r.frames), gpuMs: g.length ? { p50: +g[Math.floor(g.length / 2)].toFixed(1), p95: +g[Math.floor(g.length * 0.95)].toFixed(1), max: +g[g.length - 1].toFixed(1) } : 'not exposed', gpuShadowFramesMs: gs.length ? { n: gs.length, p50: +gs[Math.floor(gs.length / 2)].toFixed(1), max: +gs[gs.length - 1].toFixed(1) } : null, ...r, frames: undefined, gpu: undefined, gpuShadow: undefined, cpu: { before: cpu0, after: cpu1, inconclusive: cpu0 > 50 || cpu1 > 50 } };
}

async function enterWuse(page: Page) {
  const t0 = Date.now();
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await page.locator('[data-location="wuse-2"]').click();
  const tChoose = Date.now();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 240_000 });
  const tReady = Date.now();
  await enter.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 120_000 });
  return { toEnterButtonMs: tReady - tChoose, totalMs: Date.now() - t0 };
}

test('Wuse II motion benchmark', async ({ page, browser }, testInfo) => {
  test.setTimeout(1_800_000);
  const proj = testInfo.project.name;
  const out: W = { label: LABEL, target: TARGET, project: proj, date: new Date().toISOString(), cpuIdleBefore: cpuLoad() };
  await page.addInitScript(initProbe);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  // cold entry: a fresh browser context (empty HTTP cache), then warm entry: the same page again
  const cold = await browser.newContext({ viewport: page.viewportSize()! });
  const cp = await cold.newPage();
  out.coldEntry = await enterWuse(cp);
  await cold.close();
  out.warmEntry = await enterWuse(page);
  out.warmEntryRepeat = await enterWuse(page);
  if (TARGET === 'prod') {
    const ms = SECONDS * 1000;
    await page.waitForTimeout(12_000);
    out.standing = await record(page, ms, async () => {});
    out.walking = await record(page, ms, async () => { await page.keyboard.down('w'); await page.waitForTimeout(ms); await page.keyboard.up('w'); });
    await page.keyboard.down('s'); await page.waitForTimeout(ms); await page.keyboard.up('s'); // back to the start
    await page.waitForTimeout(2000);
    out.sprinting = await record(page, ms, async () => { await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(ms); await page.keyboard.up('w'); await page.keyboard.up('Shift'); });
    out.cpuIdleAfter = cpuLoad();
    fs.mkdirSync('test-results/perf', { recursive: true });
    fs.writeFileSync(`test-results/perf/motion-${LABEL}-${TARGET}-${proj}.json`, JSON.stringify(out, null, 2));
    console.log('MOTION', JSON.stringify(out));
    return;
  }
  await page.waitForFunction(() => (window as unknown as W).__naijaTest?.ready?.(), null, { timeout: 120_000 });
  await page.waitForTimeout(12_000); // district plan, meshes and shaders settle
  await page.evaluate(installRendererProbe);
  out.gpuTimer = await page.evaluate(() => (window as unknown as W).__bench.hasGpuTimer);
  const ms = SECONDS * 1000;
  // a fixed start on Ajesa Street (the spawn), facing the same way every run
  const start = { x: -1802.25, z: -1020.27 };
  const placeAt = (p: { x: number; z: number }, yaw: number) => page.evaluate(([q, y]) => { const w = window as unknown as W; w.__naijaTest.setup.placePlayerWorld(q.x, w.__physics.getGroundHeight(q.x, q.z), q.z, y); }, [p, yaw] as const);
  await placeAt(start, Math.PI);
  await page.waitForTimeout(3000);
  out.standing = await record(page, ms, async () => {});
  out.walking = await record(page, ms, async () => { await page.keyboard.down('w'); await page.waitForTimeout(ms); await page.keyboard.up('w'); });
  await placeAt(start, Math.PI); await page.waitForTimeout(3000);
  out.sprinting = await record(page, ms, async () => { await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(ms); await page.keyboard.up('w'); await page.keyboard.up('Shift'); });
  // a car: bought with test money, placed at the start of the longest straight road near the spawn
  const car = await page.evaluate(() => {
    const w = window as unknown as W;
    w.__naijaTest.setup.grantMoney(200_000);
    const r = w.__dealership.buy('w201_1982', w.__dealership.newPurchaseId());
    const net = w.__abujaNet.get();
    let best: W | null = null;
    for (const e of net.graph.edges) {
      if (e.oneway || !/^(primary|secondary|tertiary|residential|unclassified)/.test(e.highway)) continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1], b = e.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const d = Math.hypot(a[0] + 1802, a[1] + 1020);
        if (L > 120 && d < 400 && (!best || L > best.L)) best = { a, b, L };
      }
    }
    return { ok: r.ok, id: r.ok ? r.vehicle.id : null, seg: best };
  });
  out.straight = car.seg ? { length: Math.round(car.seg.L) } : null;
  await page.waitForTimeout(2000);
  if (car.ok && car.seg) {
    const yaw = Math.atan2(car.seg.b[0] - car.seg.a[0], car.seg.b[1] - car.seg.a[1]);
    const dirx = Math.sin(yaw), dirz = Math.cos(yaw);
    const p0 = { x: car.seg.a[0] + dirx * 6 - dirz * 1.8, z: car.seg.a[1] + dirz * 6 + dirx * 1.8 }; // right-hand lane
    await page.evaluate(([id, p, y]) => (window as unknown as W).__naijaTest.setup.placeCar(id, p.x, p.z, y), [car.id, p0, yaw] as const);
    await page.waitForTimeout(1500);
    await page.evaluate((id) => { const w = window as unknown as W; const a = w.__vehicleOccupancy.accessPointsWorld(id).find((x: W) => x.seat === 'driver'); w.__vehicleOccupancy.store.board(id, 'driver'); return !!a; }, car.id);
    await page.waitForTimeout(2500);
    out.manualDriving = await record(page, ms, async () => { await page.keyboard.down('w'); await page.waitForTimeout(ms); await page.keyboard.up('w'); });
    await page.keyboard.down('s'); await page.waitForTimeout(2500); await page.keyboard.up('s');
    await page.waitForFunction(() => Math.abs((window as unknown as W).__driving.state.speed) < 0.05, null, { timeout: 15_000 }).catch(() => undefined);
    await page.evaluate(([id, p, y]) => (window as unknown as W).__naijaTest.setup.placeCar(id, p.x, p.z, y), [car.id, p0, yaw] as const);
    await page.waitForTimeout(2500);
    out.autoStart = await page.evaluate(([p, y]) => {
      const w = window as unknown as W, net = w.__abujaNet.get();
      // a destination ~350 m on along the network, the way the car faces
      const ahead = [p.x + Math.sin(y) * 300, p.z + Math.cos(y) * 300];
      const rt = net.route(p.x, p.z, ahead[0], ahead[1], 'drive');
      return rt ? { started: w.__driving.autoDrive.start(net.lanePath(rt)), refusal: w.__driving.autoDrive.refusal(), length: Math.round(rt.length) } : { started: false, refusal: 'no route', length: 0 };
    }, [p0, yaw] as const);
    out.autoDrive = await record(page, ms, async () => {});
    out.autoEnd = await page.evaluate(() => (window as unknown as W).__driving.autoDrive.status());
  }
  out.cpuIdleAfter = cpuLoad();
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/motion-${LABEL}-${TARGET}-${proj}.json`, JSON.stringify(out, null, 2));
  console.log('MOTION', JSON.stringify(out));
});
