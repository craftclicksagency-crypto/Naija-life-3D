import { test } from '@playwright/test';
import fs from 'node:fs';

/**
 * Taxi dispatch reliability at the Wuse II spawn (diagnostic; dev build): asks for a taxi many times, with
 * the AI traffic running, and records whether a visible taxi was sent and, if not, why
 * (__taxiDriver.lastDispatch()), with the traffic cars near the player at that moment.
 *   PERF_TARGET=dev PERF_LABEL=x npx playwright test -c playwright.perf.config.ts tests/perf/taxi-dispatch.spec.ts --project=desktop
 */
type W = Record<string, any>;
const LABEL = process.env.PERF_LABEL ?? 'run';
const TRIES = Number(process.env.TAXI_TRIES ?? 20);
const DEST: [number, number] = [-1696, -1285]; // the Spar ride's destination area (wuse2-play)

async function enter(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByText('I confirm I am 18 or older').waitFor({ timeout: 180_000 });
  await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await page.locator('[data-location="wuse-2"]').click();
  await page.getByRole('button', { name: /Enter World/ }).click({ timeout: 240_000 });
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 120_000 });
  await page.waitForFunction(() => (window as W).__traffic?.state().cars.length > 0, null, { timeout: 120_000 }).catch(() => undefined);
  await page.waitForTimeout(5000);
}

test('taxi booking with a car standing on the usual stop (-1808.5, -1026.7): a taxi still comes, nothing charged before', async ({ page }) => {
  test.setTimeout(900_000);
  fs.mkdirSync('test-results/perf', { recursive: true });
  await enter(page);
  const placed = await page.evaluate(() => { const w = window as W; w.__traffic.setTarget(0); w.__traffic.clear(); let id: string | null = null; const tried: number[] = [];
    // on the lane beside the stop, either heading (the lane planner needs a heading along a lane)
    for (const yaw of [-4.0, -4.0 + Math.PI, -4.0 + Math.PI / 2, -4.0 - Math.PI / 2]) for (const [x, z] of [[-1808.5, -1026.7], [-1809, -1026], [-1810, -1025]]) { if (id) break; tried.push(yaw); id = w.__traffic.spawnForTest(x, z, yaw, undefined, 0); }
    w.__traffic.setFrozen(true); return { id, cars: w.__traffic.state().cars.map((c: W) => [Math.round(c.x * 10) / 10, Math.round(c.z * 10) / 10]) }; });
  await page.waitForTimeout(2000);
  console.log('BLOCK placed', JSON.stringify(placed));
  test.expect(placed.id, 'test setup: a car stands on the stop').not.toBeNull();
  const runs: W[] = [];
  for (let i = 0; i < 5; i++) {
    const r = await page.evaluate((dest) => { const w = window as W; const ok = w.__taxiDriver.dispatch(dest); const out = { ok, why: { ...w.__taxiDriver.lastDispatch() }, pickup: w.__taxiDriver.pickup() }; w.__taxiDriver.dismiss(); return out; }, DEST);
    console.log(`BLOCK ${i} ${JSON.stringify(r)}`);
    runs.push(r);
    await page.waitForTimeout(1000);
  }
  // a booking (the game's own flow): it keeps looking until a taxi can come; nothing is charged meanwhile, and
  // getting in is impossible without the car
  const bal0 = await page.evaluate(() => (window as W).__naijaTest.economy().balance);
  const booked = await page.evaluate((d) => { const w = window as W; const o = w.__taxi.journeyOptions({ id: 'qa-spar', name: 'Spar', reach: 'here', target: { districtId: 'wuse-2', x: d[0], z: d[1] } }); if (!o?.taxi.ok) return { ok: false }; w.__taxi.request(o); const s = w.__taxi.get(); w.__taxi.board(); return { ok: true, vehicle: s.vehicle, phase: w.__taxi.get().trip.phase, bal: w.__naijaTest.economy().balance }; }, DEST);
  console.log('BLOCK booking', JSON.stringify(booked));
  const t0 = Date.now();
  await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 60_000, polling: 250 }).catch(() => undefined);
  const came = await page.evaluate(() => { const w = window as W, s = w.__taxi.get(); return { vehicle: s?.vehicle ?? null, phase: s?.trip.phase ?? null, message: s?.trip.message ?? null, driver: w.__taxiDriver.state(), why: { ...w.__taxiDriver.lastDispatch() }, bal: w.__naijaTest.economy().balance }; });
  console.log('BLOCK came', Date.now() - t0, 'ms', JSON.stringify(came));
  fs.writeFileSync(`test-results/perf/taxi-dispatch-blocked-${LABEL}.json`, JSON.stringify({ placed, runs, booked, came, waitedMs: Date.now() - t0 }, null, 1));
  test.expect(booked.ok, 'a taxi can be booked to the destination').toBe(true);
  test.expect(booked.bal, 'nothing charged at booking, nor by "get in" before a car has come').toBe(bal0);
  test.expect(came.vehicle, 'the booking finds a visible taxi although a car stands on the usual stop').toBe(true);
  test.expect(came.bal, 'still nothing charged before getting in').toBe(bal0);
});

test('taxi dispatch from the spawn: how often a visible taxi comes, and why not', async ({ page }) => {
  test.setTimeout(1_200_000);
  fs.mkdirSync('test-results/perf', { recursive: true });
  await enter(page);

  const runs: W[] = [];
  for (let i = 0; i < TRIES; i++) {
    const r = await page.evaluate((dest) => {
      const w = window as W, me = w.__playerPos;
      const ok = w.__taxiDriver.dispatch(dest);
      const out = { ok, why: { ...w.__taxiDriver.lastDispatch() }, pickup: w.__taxiDriver.pickup(), traffic: w.__traffic.state().cars.filter((c: W) => Math.hypot(c.x - me.x, c.z - me.z) < 30).map((c: W) => [Math.round(c.x), Math.round(c.z), Math.round(c.v * 10) / 10]) };
      w.__taxiDriver.dismiss();
      return out;
    }, DEST);
    console.log(`TAXI ${i} ${JSON.stringify(r)}`);
    runs.push(r);
    await page.waitForTimeout(3000);
  }
  const ok = runs.filter((r) => r.ok).length;
  const reasons: Record<string, number> = {};
  for (const r of runs.filter((x) => !x.ok)) for (const [k, v] of Object.entries(r.why)) if (k !== 'result') reasons[k] = (reasons[k] ?? 0) + (v as number);
  const summary = { tries: TRIES, ok, failed: TRIES - ok, results: runs.map((r) => r.why.result), reasons };
  console.log('TAXI summary', JSON.stringify(summary));
  fs.writeFileSync(`test-results/perf/taxi-dispatch-${LABEL}.json`, JSON.stringify({ summary, runs }, null, 1));
});
