import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Controlled benchmark (`?fleetPreview&bench=N`, apps/client/src/dev/FleetBenchScreen.tsx): 5, 10, 20 and 30 vehicles,
 * levels off (`&fleetLods=off`, the previous near/far models) and on, REPEATS times, each in a fresh browser context
 * (empty cache). Output: EVIDENCE/<OUTDIR>/<project>/results.json and a screenshot of each run.
 * Run with SPEC=bench (the config then turns vsync and the frame cap off).
 */
const EVIDENCE = process.env.EVIDENCE ?? path.join(__dirname, '../../.local/evidence/f082b2');
const COUNTS = (process.env.COUNTS ?? '5,10,20,30').split(',').map(Number);
const REPEATS = Number(process.env.REPEATS ?? 1);
const MODES = (process.env.MODES ?? 'off,on').split(',');
const EXTRA = process.env.EXTRA ?? ''; // further query parameters, e.g. &lodFade
test('vehicle benchmark', async ({ browser }, info) => {
  const dir = path.join(EVIDENCE, process.env.OUTDIR ?? 'bench', info.project.name);
  fs.mkdirSync(dir, { recursive: true });
  const rows: unknown[] = [];
  for (let r = 0; r < REPEATS; r++)
    for (const n of COUNTS)
      for (const mode of MODES) {
        const ctx = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
        await page.goto(`/?fleetPreview&bench=${n}&dur=20${mode === 'off' ? '&fleetLods=off' : ''}${EXTRA}`);
        await page.waitForFunction(() => !!(window as any).__benchResult, null, { timeout: 300_000 });
        const res = await page.evaluate(() => (window as any).__benchResult);
        await page.screenshot({ path: path.join(dir, `bench-${n}-${mode}-r${r}.png`) });
        rows.push({ repeat: r, mode, extra: EXTRA, at: new Date().toISOString(), ...res });
        console.log(`${info.project.name} n=${n} ${mode} r${r}: fps ${res.fps} p95 ${res.frameMs.p95} tris ${res.triangles.mean} calls ${res.drawCalls.mean} gpu ${res.memory.gpuEstimate.totalMB}MB first view ${res.loadMs.allVisible}ms ${res.loadMs.glbMBBeforeFirstView}/${res.loadMs.glbMBDuringRun}MB`);
        await ctx.close();
        fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(rows, null, 1));
      }
});
