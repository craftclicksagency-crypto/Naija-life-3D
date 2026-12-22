import { expect, test } from '@playwright/test';
import { advanceCreator, startCharacterCreation } from '../character-creation';

// Offline browser fixture. Use the A9 post-Continue position; no taxi, seat,
// route, gate, fare or arrival state is injected.
test('Estate Link: passenger stays aboard through both district handovers', async ({ page }) => {
  test.setTimeout(1_800_000);
  page.setDefaultTimeout(120_000);
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/models/') && (!response.ok() || response.headers()['content-type']?.includes('text/html')))
      console.warn('Unexpected model response:', response.status(), path);
  });
  await page.goto('/');
  await startCharacterCreation(page);
  await advanceCreator(page);
  await page.getByRole('button', { name: /Continue to Enter World/ }).click();
  await page.locator('[data-location="wuse-2"]').click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter.or(page.getByRole('alert'))).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await enter.click();
  type W = Record<string, any>;
  await page.waitForFunction(() => {
    const loc = (window as W).__naijaLocation?.get();
    return loc?.id === 'wuse-2' && loc.phase === 'ready';
  }, null, { timeout: 240_000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const w = window as W, x = -1699.621263, z = -1287.05657;
    w.__naijaTest.setup.grantMoney(150000);
    w.__naijaTest.setup.placePlayerWorld(x, w.__physics.getGroundHeight(x, z), z);
  });
  for (const [query, district] of [['iya bisi', 'abuja-estate'], ['spar', 'wuse-2']]) {
    console.log('Requesting taxi to', district);
    await page.waitForTimeout(4500);
    const balance = () => page.evaluate(() => (window as W).__naijaTest.economy().balance);
    const before = await balance();
    await page.getByRole('button', { name: /open the map/ }).first().click();
    await page.getByTestId('map-search').fill(query);
    await page.waitForTimeout(500);
    await page.getByTestId('map-results').getByRole('button').first().click();
    await page.getByTestId('map-directions').click();
    await page.getByTestId('journey-taxi').getByRole('button').click();
    await page.waitForFunction(() => (window as W).__taxiDriver.state() === 'waiting', null, { timeout: 180_000 });
    expect(await balance()).toBe(before);
    await page.evaluate(() => {
      const w = window as W;
      const distance = (d: W) => Math.hypot(d.world.x - w.__playerPos.x, d.world.z - w.__playerPos.z);
      const { x, z } = w.__vehicleOccupancy.accessPointsWorld('taxi')
        .filter((d: W) => d.seat !== 'driver').sort((a: W, b: W) => distance(a) - distance(b))[0].world;
      w.__naijaTest.setup.placePlayerWorld(x, w.__physics.getGroundHeight(x, z), z);
    });
    await page.waitForTimeout(1500);
    await page.getByTestId('taxi-board').press('Enter');
    const paid = await balance();
    expect(paid).toBeLessThan(before);
    await page.waitForFunction(() => ['arrived', 'refunded', 'failed'].includes((window as W).__taxi.get()?.trip.phase),
      null, { timeout: 600_000 });
    const end = await page.evaluate(() => {
      const w = window as W;
      return [w.__taxi.get().trip.phase, w.__naijaLocation.get().id, w.__vehicleOccupancy.store.get().occupied?.instanceId];
    });
    expect(end).toEqual(['arrived', district, 'taxi']);
    console.log('Arrived with passenger aboard:', district);
    await page.getByTestId('taxi-exit').click();
    await page.waitForFunction(() => {
      const w = window as W, p = w.__playerPos;
      return !w.__vehicleOccupancy.store.get().occupied && Math.abs(p.y - w.__physics.getGroundHeight(p.x, p.z)) < 0.15;
    });
    expect(await balance()).toBe(paid);
    await page.evaluate(() => (window as W).__taxi.dismiss());
  }
});
