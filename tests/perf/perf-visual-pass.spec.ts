import { ensureTestAccount, advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const LABEL = process.env.PERF_LABEL ?? 'baseline';

/**
 * Production-build Low-preset performance & visual-quality profiler:
 * Measures:
 *  1. Time to playable (cold launch -> HUD ready)
 *  2. Cold first Abuja Estate -> Wuse II crossing (p50, p95, maxMs, avgFps + WebM recording)
 *  3. Boarding & driving the Toyota GR Corolla (p50, p95, maxMs, avgFps)
 *  4. Captures fixed-angle before/after screenshots for visual comparison
 */

async function startFrameProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    const frames: number[] = [];
    let active = true;
    let last = performance.now();
    w.__passProbe = {
      stop: () => {
        active = false;
        const sorted = [...frames].sort((a, b) => a - b);
        const n = sorted.length;
        const sum = frames.reduce((a, b) => a + b, 0);
        const avgMs = n ? +(sum / n).toFixed(1) : 0;
        const avgFps = avgMs > 0 ? +(1000 / avgMs).toFixed(1) : 0;
        const p50Ms = n ? Math.round(sorted[Math.floor(n * 0.5)]) : 0;
        const p95Ms = n ? Math.round(sorted[Math.floor(n * 0.95)]) : 0;
        const maxMs = n ? Math.round(sorted[n - 1]) : 0;
        return { count: n, avgMs, avgFps, p50Ms, p95Ms, maxMs };
      },
    };
    const tick = (t: number) => {
      if (!active) return;
      frames.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopFrameProbe(page: Page) {
  return page.evaluate(() => (window as any).__passProbe?.stop() ?? { count: 0, avgMs: 0, avgFps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 });
}

test(`Perf+Visual (${LABEL}): prod Low-preset baseline — playable, cold Wuse II crossing, Corolla board/drive`, async ({ page }, testInfo) => {
  test.setTimeout(240_000);

  // Cold launch on Low preset (HP EliteBook 840 G6 target)
  const t0 = Date.now();
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('naija-life-3d.settings', JSON.stringify({ quality: 'low', shadows: false, antialias: false, dpr: 1 }));
  });
  await page.reload();

  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 25_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);

  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  const timeToPlayableMs = Date.now() - t0;

  // Switch to third-person view and capture Abuja Estate street + character visual reference
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `test-results/pass-${LABEL}-1-estate-character.png` });

  // Measure steady-state walking in Abuja Estate
  await startFrameProbe(page);
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2000);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  const estateRunMetrics = await stopFrameProbe(page);

  // Board and drive the Toyota GR Corolla (street-estate-3) — measure boarding + driving frame times
  // Walk to Corolla area using normal KeyW/KeyD or click driver door when nearby
  await page.evaluate(() => {
    // Use __naijaTest if dev, otherwise fallback to direct movement test
    const w = window as any;
    const door = w.__naijaTest?.vehicleAccess?.('street-estate-3')?.find((d: any) => d.id === 'driver_door');
    if (door) w.__naijaTest.setup.placePlayerWorld(door.x, 0, door.z, 0);
  });
  const hasDevHook = await page.evaluate(() => Boolean((window as any).__naijaTest));

  let boardMetrics = { count: 0, avgMs: 0, avgFps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  let driveMetrics = { count: 0, avgMs: 0, avgFps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  let crossingMetrics = { count: 0, avgMs: 0, avgFps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };

  // Record continuous WebM of the crossing via native Chrome MediaRecorder (no ffmpeg required)
  const startWebm = async () => {
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas || typeof MediaRecorder === 'undefined') return;
      const chunks: Blob[] = [];
      const stream = (canvas as HTMLCanvasElement).captureStream(30);
      const mr = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
      mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mr.start(200);
      (window as any).__webmRec = { mr, chunks };
    });
  };
  const stopWebm = async (outPath: string) => {
    const b64 = await page.evaluate(
      () =>
        new Promise<string | null>((resolve) => {
          const rec = (window as any).__webmRec;
          if (!rec) return resolve(null);
          rec.mr.onstop = async () => {
            const blob = new Blob(rec.chunks, { type: 'video/webm' });
            const buf = new Uint8Array(await blob.arrayBuffer());
            let bin = '';
            for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
            resolve(btoa(bin));
          };
          rec.mr.stop();
        }),
    );
    if (b64) {
      fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
      return outPath;
    }
    return null;
  };

  let videoPath: string | null = null;
  if (hasDevHook) {
    await expect(page.getByTestId('interact-fleet_enter_street-estate-3')).toBeVisible({ timeout: 10_000 });
    await startFrameProbe(page);
    await page.getByTestId('interact-fleet_enter_street-estate-3').click();
    await page.waitForTimeout(1000);
    boardMetrics = await stopFrameProbe(page);
    await page.screenshot({ path: `test-results/pass-${LABEL}-2-corolla-exterior.png` });

    // Drive Corolla down Abuja Estate road and across Gate T into Wuse II (cold first crossing)
    await startFrameProbe(page);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1800);
    await page.keyboard.up('KeyW');
    driveMetrics = await stopFrameProbe(page);

    // Approach Gate T in Corolla and cross into Wuse II continuously
    await page.evaluate(() => {
      (window as any).__naijaTest.setup.placeCar('street-estate-3', -1.19, 134, 0);
    });
    await page.waitForTimeout(300);
    await startWebm();
    await startFrameProbe(page);
    await page.keyboard.down('KeyW');
    await page.waitForFunction(() => (window as any).__naijaLocation.get().id === 'wuse-2', null, { timeout: 25_000 }); // the estate's header names Wuse II too
    await page.waitForTimeout(1500);
    await page.keyboard.up('KeyW');
    crossingMetrics = await stopFrameProbe(page);
    videoPath = await stopWebm(`test-results/pass-${LABEL}-crossing.webm`);
    await page.screenshot({ path: `test-results/pass-${LABEL}-3-wuse2-link.png` });
  } else {
    // Production build (no __naijaTest): measure cold Wuse II transition via Pause -> Locations
    await page.getByRole('button', { name: 'Pause menu' }).click();
    await startWebm();
    await startFrameProbe(page);
    await startIn(page, 'wuse-2');
    await page.waitForFunction(() => (window as any).__naijaLocation.get().id === 'wuse-2', null, { timeout: 25_000 }); // the estate's header names Wuse II too
    await page.waitForTimeout(2000);
    crossingMetrics = await stopFrameProbe(page);
    videoPath = await stopWebm(`test-results/pass-${LABEL}-crossing.webm`);
    await page.screenshot({ path: `test-results/pass-${LABEL}-3-wuse2-link.png` });
  }

  const report = {
    label: LABEL,
    hasDevHook,
    timeToPlayableMs,
    estateRunMetrics,
    boardMetrics,
    driveMetrics,
    crossingMetrics,
    videoPath,
  };
  console.log('PERF_VISUAL_REPORT', JSON.stringify(report));
  await testInfo.attach(`perf-${LABEL}.json`, { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
});
