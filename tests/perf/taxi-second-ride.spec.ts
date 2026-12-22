import { advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test } from '@playwright/test';

/**
 * A taxi always sets off for its pickup, also when the area registers the new car late (after a ride before, or on
 * a slow frame). The order to drive used to be given once, on the next frame: if the car was not registered by then,
 * it was lost, and the player waited for ever on "Your ride is on its way".
 *
 * The bad timing is forced here: the first order comes before the car can be registered (requestAnimationFrame
 * answers at once while the taxi is being booked). Booking and the taxi itself are the game's own.
 *   PERF_TARGET=dev npx playwright test -c playwright.perf.config.ts tests/perf/taxi-second-ride.spec.ts --project=desktop
 */
type W = Record<string, any>;
const DEST: [number, number] = [-1696, -1285]; // the Spar ride's destination area (wuse2-play)

test('a taxi booked straight after another still sets off and reaches the player', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await startIn(page, 'wuse-2');
  await page.getByRole('button', { name: /Enter World/ }).click({ timeout: 240_000 });
  await page.waitForFunction(() => (window as W).__naijaTest?.ready() && (window as W).__naijaLocation?.get().phase === 'ready', null, { timeout: 240_000 });
  // the road network loads after the world: wait for it, not for a fixed time (3 s was too short on a slow computer)
  await page.waitForFunction((d) => !!(window as W).__taxi.journeyOptions({ id: 'qa-spar', name: 'Spar', reach: 'here', target: { districtId: 'wuse-2', x: d[0], z: d[1] } }), DEST, { timeout: 60_000 });

  const bal0 = await page.evaluate(() => (window as W).__naijaTest.economy().balance);
  for (const ride of [1, 2]) {
    const booked = await page.evaluate((d) => {
      const w = window as W, raf = window.requestAnimationFrame;
      const o = w.__taxi.journeyOptions({ id: 'qa-spar', name: 'Spar', reach: 'here', target: { districtId: 'wuse-2', x: d[0], z: d[1] } });
      if (!o?.taxi.ok) return false;
      window.requestAnimationFrame = (cb) => { cb(performance.now()); return 0; };
      try { w.__taxi.request(o); } finally { window.requestAnimationFrame = raf; }
      return true;
    }, DEST);
    expect(booked, `ride ${ride}: a taxi can be booked`).toBe(true);
    await page.waitForFunction(() => { const s = (window as W).__taxi.get(); return !s || s.vehicle || s.trip.phase !== 'requested'; }, null, { timeout: 45_000 });
    expect(await page.evaluate(() => (window as W).__taxi.get()?.vehicle), `ride ${ride}: a visible taxi was sent`).toBe(true);
    await page.waitForFunction(() => (window as W).__taxiDriver.state() !== 'approaching', null, { timeout: 90_000 }).catch(() => undefined);
    const r = await page.evaluate(() => { const w = window as W; return { state: w.__taxiDriver.state(), left: w.__taxiDriver.distanceToPickup(), drive: w.__driving.aiDrive.status('taxi'), bal: w.__naijaTest.economy().balance }; });
    console.log(`RIDE ${ride} ${JSON.stringify(r)}`);
    expect(r.state, `ride ${ride}: the taxi has come to the player`).toBe('waiting');
    expect(r.bal, `ride ${ride}: nothing is charged before getting in`).toBe(bal0);
    // cancelled for free; the next one is booked at once, while this car is still leaving
    await page.evaluate(() => { (window as W).__taxi.cancel(); (window as W).__taxi.dismiss(); });
  }
});
