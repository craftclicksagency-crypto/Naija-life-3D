import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const LABEL = process.env.PERF_LABEL ?? 'baseline';

/**
 * Installs lightweight WebGL / ImageBitmap / RAF instrumentation BEFORE app load.
 * Works on unmodified production builds (apps/client/dist) to attribute frame stalls
 * into shader work, texture upload, image decode, and JS/scene-mount work.
 */
async function installPerfHooks(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    const state = {
      active: false,
      frames: [] as Array<{
        idx: number;
        tStart: number;
        dt: number;
        shaderMs: number;
        shaderCalls: number;
        texMs: number;
        texCalls: number;
        decodeMs: number;
        decodeCalls: number;
        drawCalls: number;
      }>,
      cur: {
        shaderMs: 0,
        shaderCalls: 0,
        texMs: 0,
        texCalls: 0,
        decodeMs: 0,
        decodeCalls: 0,
        drawCalls: 0,
      },
      lastRaf: 0,
      rafId: 0,
    };

    const wrapGl = (proto: any) => {
      if (!proto || proto.__naijaWrapped) return;
      proto.__naijaWrapped = true;
      for (const fn of ['compileShader', 'linkProgram', 'getShaderParameter', 'getProgramParameter', 'validateProgram', 'finish']) {
        const orig = proto[fn];
        if (typeof orig !== 'function') continue;
        proto[fn] = function (...args: any[]) {
          if (!state.active) return orig.apply(this, args);
          const t0 = performance.now();
          const r = orig.apply(this, args);
          state.cur.shaderMs += performance.now() - t0;
          state.cur.shaderCalls++;
          return r;
        };
      }
      for (const fn of ['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'generateMipmap']) {
        const orig = proto[fn];
        if (typeof orig !== 'function') continue;
        proto[fn] = function (...args: any[]) {
          if (!state.active) return orig.apply(this, args);
          const t0 = performance.now();
          const r = orig.apply(this, args);
          state.cur.texMs += performance.now() - t0;
          state.cur.texCalls++;
          return r;
        };
      }
      for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const orig = proto[fn];
        if (typeof orig !== 'function') continue;
        proto[fn] = function (...args: any[]) {
          if (state.active) state.cur.drawCalls++;
          return orig.apply(this, args);
        };
      }
    };

    if (typeof WebGLRenderingContext !== 'undefined') wrapGl(WebGLRenderingContext.prototype);
    if (typeof WebGL2RenderingContext !== 'undefined') wrapGl(WebGL2RenderingContext.prototype);

    if (typeof window.createImageBitmap === 'function') {
      const origCib = window.createImageBitmap.bind(window);
      (window as any).createImageBitmap = function (...args: any[]) {
        if (!state.active) return origCib(...args);
        const t0 = performance.now();
        const p = origCib(...args);
        state.cur.decodeCalls++;
        if (p && typeof p.then === 'function') {
          return p.then((res: any) => {
            state.cur.decodeMs += performance.now() - t0;
            return res;
          });
        }
        state.cur.decodeMs += performance.now() - t0;
        return p;
      };
    }

    const tick = (t: number) => {
      if (!state.active) return;
      if (state.lastRaf > 0) {
        state.frames.push({
          idx: state.frames.length,
          tStart: state.lastRaf,
          dt: +(t - state.lastRaf).toFixed(2),
          shaderMs: +state.cur.shaderMs.toFixed(2),
          shaderCalls: state.cur.shaderCalls,
          texMs: +state.cur.texMs.toFixed(2),
          texCalls: state.cur.texCalls,
          decodeMs: +state.cur.decodeMs.toFixed(2),
          decodeCalls: state.cur.decodeCalls,
          drawCalls: state.cur.drawCalls,
        });
      }
      state.cur = { shaderMs: 0, shaderCalls: 0, texMs: 0, texCalls: 0, decodeMs: 0, decodeCalls: 0, drawCalls: 0 };
      state.lastRaf = t;
      state.rafId = requestAnimationFrame(tick);
    };

    w.__stallProbe = {
      start: () => {
        state.frames = [];
        state.cur = { shaderMs: 0, shaderCalls: 0, texMs: 0, texCalls: 0, decodeMs: 0, decodeCalls: 0, drawCalls: 0 };
        state.lastRaf = 0;
        state.active = true;
        state.rafId = requestAnimationFrame(tick);
      },
      stop: () => {
        state.active = false;
        cancelAnimationFrame(state.rafId);
        const frames = state.frames;
        const sorted = [...frames].sort((a, b) => a.dt - b.dt);
        const n = sorted.length;
        const worst = [...frames].sort((a, b) => b.dt - a.dt).slice(0, 8);
        return {
          count: n,
          p50Ms: n ? Math.round(sorted[Math.floor(n * 0.5)].dt) : 0,
          p95Ms: n ? Math.round(sorted[Math.floor(n * 0.95)].dt) : 0,
          maxMs: n ? Math.round(sorted[n - 1].dt) : 0,
          topFrames: worst,
        };
      },
    };
  });
}

const logStep = (msg: string) => {
  fs.mkdirSync('test-results/stalls', { recursive: true });
  fs.appendFileSync('test-results/stalls/debug.log', `[${new Date().toISOString()}] ${msg}\n`);
};

async function enterWorldOnLow(page: Page) {
  logStep('goto /');
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const age = page.getByRole('checkbox').first();
  logStep('wait Play');
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();

  logStep('wait Continue to Enter World');
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  logStep('wait Enter World');
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  logStep('HUD visible, opening Pause -> Settings -> Low');

  // Set Low preset via actual UI Settings modal
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Settings/i }).click();
  await page.getByRole('button', { name: /^low$/i }).click();
  await page.getByRole('button', { name: '✕' }).first().click();
  // Resume if pause menu is still open
  const resume = page.getByRole('button', { name: /Resume/i });
  if (await resume.isVisible().catch(() => false)) await resume.click();
  await page.waitForTimeout(400);
  logStep('enterWorldOnLow done');
}

async function clickContinueSaved(page: Page) {
  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  const savedBtn = page.getByTestId('continue-saved');
  await expect(savedBtn).toBeVisible({ timeout: 25_000 });
  await savedBtn.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
}

/** Summarize top self-time & total-time functions from a V8 CPU profile. */
function summarizeCpuProfile(profile: any) {
  const nodes = new Map<number, any>();
  for (const n of profile.nodes ?? []) nodes.set(n.id, n);
  const samples: number[] = profile.samples ?? [];
  const deltas: number[] = profile.timeDeltas ?? [];
  const selfUs = new Map<string, number>();
  let totalUs = 0;
  for (let i = 0; i < samples.length; i++) {
    const dt = deltas[i] ?? 0;
    totalUs += dt;
    const node = nodes.get(samples[i]);
    if (!node) continue;
    const cf = node.callFrame;
    const key = `${cf.functionName || '(anon)'} @ ${(cf.url || '').split('/').pop()}:${cf.lineNumber}:${cf.columnNumber}`;
    selfUs.set(key, (selfUs.get(key) ?? 0) + dt);
  }
  const top = [...selfUs.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([fn, us]) => ({ fn, ms: +(us / 1000).toFixed(1) }));
  return { totalMs: +(totalUs / 1000).toFixed(1), topSelf: top };
}

test(`Profile (${LABEL}) 1: Boarding stall on prod Low`, async ({ page }) => {
  test.setTimeout(180_000);
  try {
  await installPerfHooks(page);
  await enterWorldOnLow(page);

  // Use localStorage save + Continue to place player right beside street-estate-3 (GR Corolla at s=40, u=10.6)
  // First let autosave or Leave World create a valid save, then move player to Corolla driver door
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Leave World/i }).click();
  await page.getByRole('button', { name: /^Leave World$/ }).click();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 15_000 });

  // Place player right at street-estate-3 (Toyota GR Corolla) driver door using its saved pose
  await page.evaluate(() => {
    const raw = localStorage.getItem('naija-life-3d.save');
    if (!raw) throw new Error('No save found');
    const s = JSON.parse(raw);
    const car = s.vehicles?.['street-estate-3'] ?? s.vehicles?.['street-estate-1'];
    if (!car) throw new Error('No street car in save: ' + Object.keys(s.vehicles || {}).join(','));
    // Left-hand-drive driver door is ~1.35 m to the car's +localX (left): world offset (cos(yaw)*1.35, -sin(yaw)*1.35)
    const c = Math.cos(car.yaw), sn = Math.sin(car.yaw);
    s.location = 'abuja-estate';
    s.player = { x: car.x + c * 1.35, y: car.y, z: car.z - sn * 1.35, yaw: car.yaw - Math.PI / 2 };
    localStorage.setItem('naija-life-3d.save', JSON.stringify(s));
  });
  await page.reload();
  await clickContinueSaved(page);

  // Set Low preset again after reload
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Settings/i }).click();
  await page.getByRole('button', { name: /^low$/i }).click();
  await page.getByRole('button', { name: '✕' }).first().click();
  const resume = page.getByRole('button', { name: /Resume/i });
  if (await resume.isVisible().catch(() => false)) await resume.click();
  await page.waitForTimeout(600);

  // Wait for Enter/Drive car interact button (nudge slightly if needed)
  const enterCarBtn = page.locator('[data-testid^="interact-fleet_enter_"]').first();
  if (!(await enterCarBtn.isVisible().catch(() => false))) {
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyD');
  }
  await expect(enterCarBtn).toBeVisible({ timeout: 15_000 });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await page.evaluate(() => (window as any).__stallProbe.start());

  await enterCarBtn.click();
  await page.waitForTimeout(1800);

  const probe = await page.evaluate(() => (window as any).__stallProbe.stop());
  const { profile } = await cdp.send('Profiler.stop');
  const cpu = summarizeCpuProfile(profile);

  fs.mkdirSync('test-results/stalls', { recursive: true });
  fs.writeFileSync(`test-results/stalls/${LABEL}-boarding.json`, JSON.stringify({ probe, cpu }, null, 2));
  fs.writeFileSync(`test-results/stalls/${LABEL}-boarding.cpuprofile`, JSON.stringify(profile));
  console.log('BOARDING_STALL_REPORT', JSON.stringify({ maxMs: probe.maxMs, p95Ms: probe.p95Ms, p50Ms: probe.p50Ms, topFrame: probe.topFrames[0], topCpu: cpu.topSelf.slice(0, 8) }));
  } catch (err) {
    logStep(`BOARDING_ERR: ${String(err)}`);
    throw err;
  }
});

test(`Profile (${LABEL}) 2: Cold-crossing stall on prod Low`, async ({ page }) => {
  test.setTimeout(240_000);
  try {
  await installPerfHooks(page);
  await enterWorldOnLow(page);

  // Save & place player on Estate Link approach (x=-1.19, z=120, yaw=0 facing +z toward Gate T at z=146)
  // Reloading ensures Wuse II is 100% cold (except normal boot preload)
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Leave World/i }).click();
  await page.getByRole('button', { name: /^Leave World$/ }).click();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => {
    const raw = localStorage.getItem('naija-life-3d.save');
    if (!raw) throw new Error('No save found');
    const s = JSON.parse(raw);
    s.location = 'abuja-estate';
    s.player = { x: -1.19, y: 0, z: 122, yaw: 0 };
    localStorage.setItem('naija-life-3d.save', JSON.stringify(s));
  });
  await page.reload();
  await clickContinueSaved(page);

  // Set Low preset
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Settings/i }).click();
  await page.getByRole('button', { name: /^low$/i }).click();
  await page.getByRole('button', { name: '✕' }).first().click();
  const resume = page.getByRole('button', { name: /Resume/i });
  if (await resume.isVisible().catch(() => false)) await resume.click();
  await page.waitForTimeout(400);

  // Switch to third-person so we can also see character on road
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(200);

  // Record continuous WebM of the first cold crossing via native Chrome MediaRecorder
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    const chunks: Blob[] = [];
    const stream = (canvas as HTMLCanvasElement).captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const mr = new MediaRecorder(stream, { mimeType: mime });
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.start(200);
    (window as any).__crossingRec = { mr, chunks };
  });

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await page.evaluate(() => (window as any).__stallProbe.start());

  // Sprint forward (+z) across Gate T (z=146) into Wuse II
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2200);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');

  const probe = await page.evaluate(() => (window as any).__stallProbe.stop());
  const { profile } = await cdp.send('Profiler.stop');
  const cpu = summarizeCpuProfile(profile);

  const webmB64 = await page.evaluate(() => new Promise<string | null>((resolve) => {
    const rec = (window as any).__crossingRec;
    if (!rec) return resolve(null);
    rec.mr.onstop = async () => {
      const blob = new Blob(rec.chunks, { type: 'video/webm' });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
      resolve(btoa(bin));
    };
    rec.mr.stop();
  }));
  fs.mkdirSync('test-results/stalls', { recursive: true });
  if (webmB64) fs.writeFileSync(`test-results/stalls/${LABEL}-first-crossing.webm`, Buffer.from(webmB64, 'base64'));
  await page.screenshot({ path: `test-results/stalls/${LABEL}-crossing-end.png` });
  fs.writeFileSync(`test-results/stalls/${LABEL}-crossing.json`, JSON.stringify({ probe, cpu }, null, 2));
  fs.writeFileSync(`test-results/stalls/${LABEL}-crossing.cpuprofile`, JSON.stringify(profile));
  console.log('CROSSING_STALL_REPORT', JSON.stringify({ maxMs: probe.maxMs, p95Ms: probe.p95Ms, p50Ms: probe.p50Ms, topFrames: probe.topFrames.slice(0, 4), topCpu: cpu.topSelf.slice(0, 8) }));
  } catch (err) {
    logStep(`CROSSING_ERR: ${String(err)}`);
    throw err;
  }
});
