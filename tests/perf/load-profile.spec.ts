import { advanceCreator, ensureTestAccount, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Load profile (measurement only): how long each step of a cold start takes, what each step downloads, and what
 * the Estate spawn costs to draw. The HTTP cache is disabled, so every run is a cold start.
 *   PERF_TARGET=prod PERF_PORT=5191 PERF_LABEL=before npx playwright test -c playwright.perf.config.ts tests/perf/load-profile.spec.ts --project=mobile
 * Optional PERF_NET=4g throttles the network (CDP: 12 Mbit/s down, 60 ms latency) to show the web case.
 * Results: test-results/perf/load-<label>-<target>-<project>.json. Render inventory (draw calls, triangles,
 * textures, programs) needs the dev build's hooks, so it is only recorded with PERF_TARGET=dev.
 * Emulation on this PC's CPU and GPU: compare runs with each other, not with a phone.
 */
const TARGET = process.env.PERF_TARGET ?? 'dev';
const LABEL = process.env.PERF_LABEL ?? 'run';
const NET = process.env.PERF_NET ?? '';

type Res = { name: string; ext: string; bytes: number; decoded: number; start: number; end: number };

test('load profile', async ({ page }, info) => {
  test.setTimeout(900_000);
  await page.goto('/');
  await ensureTestAccount(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  if (NET === '4g') await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1.5e6, uploadThroughput: 0.75e6 });

  // 1. cold start to the title screen
  const t0 = Date.now();
  await page.reload({ waitUntil: 'commit' });
  await page.evaluate(() => performance.setResourceTimingBufferSize(10000));
  const play = page.getByRole('button', { name: /^(Play|New game)$/ });
  await play.waitFor({ timeout: 300_000 });
  const title = Date.now() - t0;
  const titleAt = await page.evaluate(() => performance.now());

  // 2. title → character creation (the preview model has loaded when the canvas has drawn it; wait for its GLB,
  //    which is under characters/ or outfits/: the default Musician look is outfits/musician_star.glb)
  const t1 = Date.now();
  await play.click();
  const confirm = page.getByRole('button', { name: 'Start new game', exact: true });
  if (await confirm.isVisible()) await confirm.click();
  await page.getByRole('button', { name: 'Next', exact: true }).waitFor({ timeout: 300_000 });
  await page.waitForFunction(() => performance.getEntriesByType('resource').some((r) => /\/models\/(characters|outfits)\/.+\.glb/.test(r.name)), null, { timeout: 300_000 });
  const creation = Date.now() - t1;
  const creationAt = await page.evaluate(() => performance.now());

  // 3. creation → "Enter World" enabled (the district loads behind the location screen)
  await advanceCreator(page);
  const t2 = Date.now();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await startIn(page, 'abuja-estate');
  const enterBtn = page.getByRole('button', { name: /Enter World/ });
  await expect(enterBtn).toBeEnabled({ timeout: 600_000 });
  const location = Date.now() - t2;
  const locationAt = await page.evaluate(() => performance.now());

  // 4. "Enter World" → the HUD is up, then everything that streams in during the first 15 s
  const t3 = Date.now();
  await enterBtn.click();
  await expect(page.getByRole('button', { name: 'Pause menu' })).toBeVisible({ timeout: 600_000 });
  const world = Date.now() - t3;
  const worldAt = await page.evaluate(() => performance.now());
  await page.waitForTimeout(15_000);

  // 5. drawing cost standing at the spawn: frame times over 6 s, heap, renderer inventory (dev only)
  const frames = await page.evaluate(() => new Promise<number[]>((done) => {
    const out: number[] = []; let last = performance.now(); const end = last + 6000;
    const step = (t: number) => { out.push(t - last); last = t; if (t < end) requestAnimationFrame(step); else done(out); };
    requestAnimationFrame(step);
  }));
  const sorted = [...frames].sort((a, b) => a - b);
  const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] * 10) / 10;
  const fps = { fps: Math.round((frames.length / (frames.reduce((a, b) => a + b, 0) / 1000)) * 10) / 10, p50Ms: q(0.5), p95Ms: q(0.95), maxMs: q(0.999) };
  const heapMB = await page.evaluate(() => Math.round(((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e5) / 10);
  const render = await page.evaluate(() => {
    const g = (window as unknown as { __r3fGame?: { gl: { info: { render: { calls: number; triangles: number }; memory: { geometries: number; textures: number }; programs?: unknown[] } } } }).__r3fGame;
    if (!g) return null;
    const i = g.gl.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? null };
  });
  const quality = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('naija-life-3d.graphics-choice.'))?.[1] ?? (matchMedia('(pointer: coarse)').matches ? 'medium (touch default)' : 'high (default)'));

  const resources: Res[] = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => {
    const r = e as PerformanceResourceTiming;
    const path = new URL(r.name).pathname;
    const ext = (path.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'other').toLowerCase();
    return { name: decodeURIComponent(path), ext, bytes: r.encodedBodySize, decoded: r.decodedBodySize, start: Math.round(r.startTime), end: Math.round(r.responseEnd) };
  }));
  const phaseOf = (r: Res) => r.start < titleAt ? '1-title' : r.start < creationAt ? '2-creation' : r.start < locationAt ? '3-location' : r.start < worldAt ? '4-world' : '5-after-hud';
  const sum = (rs: Res[]) => Math.round(rs.reduce((a, r) => a + r.bytes, 0) / 1e5) / 10;
  const phases: Record<string, { files: number; MB: number; byType: Record<string, number> }> = {};
  for (const r of resources) {
    const p = phaseOf(r);
    phases[p] ??= { files: 0, MB: 0, byType: {} };
    phases[p].files++;
    phases[p].byType[r.ext] = Math.round(((phases[p].byType[r.ext] ?? 0) + r.bytes / 1e6) * 10) / 10;
  }
  for (const p of Object.keys(phases)) phases[p].MB = sum(resources.filter((r) => phaseOf(r) === p));
  const models = resources.filter((r) => r.ext === 'glb').map((r) => ({ file: r.name.replace(/^.*\/models\//, ''), MB: Math.round(r.bytes / 1e5) / 10, phase: phaseOf(r) })).sort((a, b) => b.MB - a.MB);
  const result = {
    label: LABEL, target: TARGET, project: info.project.name, network: NET || 'local (unthrottled)', quality,
    secondsTo: { title: title / 1000, creation: creation / 1000, locationReady: location / 1000, hud: world / 1000, total: (title + creation + location + world) / 1000 },
    downloadMB: sum(resources), phases, models, topFiles: [...resources].sort((a, b) => b.bytes - a.bytes).slice(0, 15).map((r) => `${(r.bytes / 1e6).toFixed(2)} MB ${r.name}`),
    spawn: { ...fps, heapMB, render },
  };
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync(`test-results/perf/load-${LABEL}-${TARGET}-${info.project.name}.json`, JSON.stringify(result, null, 2));
  console.log('LOAD', JSON.stringify(result, null, 1));
});
