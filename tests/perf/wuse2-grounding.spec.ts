import { expect, test, type Page } from '@playwright/test';

/**
 * Reproduces & verifies Wuse II (Ajesa Street) player and car grounding across:
 *  1. Fresh entry directly into Wuse II from WorldEntryScreen
 *  2. Reload -> Continue into Wuse II
 *  3. Estate Link crossing Abuja Estate <-> Wuse II (on foot and in car)
 * Logs world X/Y/Z, queried ground height, rendered road height, groundSampler readiness, and network failures.
 */
async function probeGrounding(page: Page, tag: string) {
  const data = await page.evaluate(() => {
    const w = window as any;
    const p = w.__playerPos;
    const pw = w.__physics ?? w.__vehicleOccupancy?.physicsWorld;
    const hasGroundSampler = Boolean(pw?.groundSampler);
    const playerGround = p && pw ? pw.getGroundHeight(p.x, p.z) : null;

    // Inspect street-wuse-3 (Ajesa Street Corolla) in the Three.js scene
    const carObj = w.__r3fGame?.scene?.getObjectByName('fleet-car-street-wuse-3');
    let carPos: { x: number; y: number; z: number } | null = null;
    if (carObj) {
      carObj.traverse((o: any) => {
        if (!carPos && o.name && (o.name.startsWith('fleet_near_') || o.name.startsWith('fleet_far_'))) {
          carPos = { x: +o.position.x.toFixed(3), y: +o.position.y.toFixed(3), z: +o.position.z.toFixed(3) };
        }
      });
    }
    const carGround = carPos && pw ? +pw.getGroundHeight(carPos.x, carPos.z).toFixed(3) : null;
    const ajesaQueryGround = pw ? +pw.getGroundHeight(-1802.25, -1020.27).toFixed(3) : null;
    const corollaQueryGround = pw ? +pw.getGroundHeight(-1704.45, -1043.78).toFixed(3) : null;
    return {
      loc: w.__naijaLocation?.get?.() ?? null,
      physicsOwner: pw?.owner ?? null,
      hasGroundSampler,
      player: p ? { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) } : null,
      playerGround: playerGround != null ? +playerGround.toFixed(3) : null,
      playerDeltaY: p && playerGround != null ? +(p.y - playerGround).toFixed(3) : null,
      car: carPos,
      carGround,
      carDeltaY: carPos && carGround != null ? +(carPos.y - carGround).toFixed(3) : null,
      ajesaQueryGround,
      corollaQueryGround,
    };
  });
  console.log(`GROUNDING_PROBE [${tag}]`, JSON.stringify(data));
  return data;
}

test('Wuse II Ajesa Street grounding: fresh entry, Continue, and Estate Link crossings both ways', async ({ page }) => {
  test.setTimeout(210_000);
  const failedRequests: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // 1. Fresh entry directly into Wuse II (Ajesa Street spawn: -1802.25, -1020.27)
  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  // Select Wuse II on WorldEntryScreen and enter
  await page.getByRole('button', { name: /Wuse II/i }).click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2000);

  const fresh = await probeGrounding(page, 'fresh-wuse2-ajesa');
  expect(fresh.hasGroundSampler, 'Wuse II groundSampler must stay registered after StreetLifeScene unmount').toBe(true);
  expect(fresh.player!.y, 'Player at Ajesa Street must be near road/sidewalk (-8.2..-7.5), not floating at y=0').toBeLessThan(-6.0);
  expect(Math.abs(fresh.playerDeltaY!), 'Player feet must sit on queried ground').toBeLessThan(0.25);
  if (fresh.car) {
    expect(fresh.car.y, 'Ajesa Street Corolla must be near road (-5.5..-4.8), not floating at y=0').toBeLessThan(-3.5);
    expect(Math.abs(fresh.carDeltaY!), 'Ajesa Street Corolla wheels must sit on queried ground').toBeLessThan(0.25);
  }

  // 2. Reload -> Continue into Wuse II (Ajesa Street)
  await page.evaluate(() => (window as any).__naijaLocation?.save?.());
  await page.waitForTimeout(500);
  await page.reload();
  const age2 = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age2.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const toEntry = page.getByRole('button', { name: /Continue to Enter World/ });
  await toEntry.scrollIntoViewIfNeeded();
  await toEntry.click();
  const contSaved = page.getByRole('button', { name: /Continue saved game/i });
  await expect(contSaved).toBeVisible({ timeout: 20_000 });
  await contSaved.click();
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2000);

  const resumed = await probeGrounding(page, 'continue-wuse2-ajesa');
  expect(resumed.hasGroundSampler, 'Wuse II groundSampler must stay registered after Continue').toBe(true);
  expect(resumed.player!.y, 'Player after Continue must be grounded near -7.97, not y=0').toBeLessThan(-6.0);
  expect(Math.abs(resumed.playerDeltaY!)).toBeLessThan(0.25);
  if (resumed.car) {
    expect(resumed.car.y, 'Car after Continue must be grounded near -5.15').toBeLessThan(-3.5);
    expect(Math.abs(resumed.carDeltaY!)).toBeLessThan(0.25);
  }

  // 3. Cross Estate Link Wuse II -> Abuja Estate -> Wuse II in car (street-wuse-3)
  await page.evaluate(() => {
    const w = window as any;
    const door = w.__naijaTest.vehicleAccess('street-wuse-3')?.find((d: any) => d.id === 'driver_door');
    if (door) w.__naijaTest.setup.placePlayerWorld(door.x, 0, door.z, 0);
  });
  await expect(page.getByTestId('interact-fleet_enter_street-wuse-3')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-fleet_enter_street-wuse-3').click();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-wuse-3',
    null,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(1000);

  // Cross Wuse II -> Abuja Estate
  await page.evaluate(() => {
    const w = window as any;
    const L = w.__link;
    const x = L.T[0] - L.dK[0] * 10;
    const z = L.T[1] - L.dK[1] * 10;
    w.__naijaTest.setup.placeCar('street-wuse-3', x, z, Math.atan2(L.dK[0], L.dK[1]));
  });
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Abuja Estate', { timeout: 25_000 });
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-wuse-3',
    null,
    { timeout: 15_000 },
  );
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(600);
  const inEstate = await probeGrounding(page, 'link-to-estate');
  expect(inEstate.hasGroundSampler).toBe(true);
  expect(Math.abs(inEstate.playerDeltaY!)).toBeLessThan(0.35);

  // Cross Abuja Estate -> Wuse II
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-wuse-3', -1.19, 136, 0);
  });
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 25_000 });
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-wuse-3',
    null,
    { timeout: 15_000 },
  );
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(800);
  const backWuse = await probeGrounding(page, 'link-back-to-wuse2');
  expect(backWuse.hasGroundSampler).toBe(true);
  expect(backWuse.ajesaQueryGround, 'Ajesa Street ground height must stay -7.973 after crossing back into Wuse II (not wiped to 0)').toBeLessThan(-7.5);
  expect(backWuse.corollaQueryGround, 'Ajesa Corolla road ground height must stay -5.15 after crossing back into Wuse II (not wiped to 0)').toBeLessThan(-4.5);
  expect(backWuse.player!.y).toBeLessThan(-6.0);
  expect(Math.abs(backWuse.playerDeltaY!)).toBeLessThan(0.35);

  console.log('FAILED_NETWORK_REQUESTS', JSON.stringify(failedRequests));
  expect(failedRequests.length, `Unexpected failed asset/terrain requests: ${failedRequests.join(', ')}`).toBe(0);
});
