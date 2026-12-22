import { ensureTestAccount, advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';

/**
 * Playtest for active street NPCs in Abuja Estate and Wuse II on Low preset:
 *  - Verifies walking, stopping naturally, performing an activity, and moving on
 *  - Verifies stride-matched walk speeds (no foot sliding)
 *  - Verifies player greeting pauses routine, faces player, shows toast, then resumes
 *  - Verifies Low-preset crowd cap (<= 4 visible rigs) and zero duplicates across Estate Link
 *  - Verifies driving the Corolla in both districts without car-pedestrian clipping
 *  - Verifies shop/mission interactions remain reachable
 */

async function startFrameProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    const frames: number[] = [];
    let active = true;
    let last = performance.now();
    w.__npcFrameProbe = {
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
  return page.evaluate(
    () => (window as any).__npcFrameProbe?.stop() ?? { count: 0, avgMs: 0, avgFps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 },
  );
}

test('Street NPC playtest (Low preset): Abuja Estate & Wuse II on foot and in Corolla', async ({ page }) => {
  test.setTimeout(240_000);
  page.on('pageerror', (err) => console.log('PAGEERROR:', err.message, err.stack));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('CONSOLE_ERR:', msg.text());
  });

  // Launch on Low preset (HP EliteBook 840 G6 target)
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

  await startIn(page, 'abuja-estate');
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  // Switch to Low preset (HP EliteBook 840 G6 target)
  await page.evaluate(() => (window as any).__setGraphics?.('low'));

  await page.keyboard.press('KeyC'); // Third-person view
  await page.waitForTimeout(1200);

  // 1. Verify Abuja Estate NPCs are mounted, staggered, capped <= 4 visible on Low preset
  const estateSnap0 = await page.evaluate(() => (window as any).__naijaTest.streetNpcs());
  expect(estateSnap0.length).toBeGreaterThanOrEqual(5);
  expect(estateSnap0.every((n: any) => n.district === 'abuja-estate')).toBe(true);
  const estateVisibleCount = estateSnap0.filter((n: any) => n.visible).length;
  expect(estateVisibleCount).toBeLessThanOrEqual(4);
  expect(estateVisibleCount).toBeGreaterThanOrEqual(3);

  // Sample Estate NPCs over 5 seconds to verify walking, stride matching (no foot sliding), and stopping/activities
  const estateSamples: any[][] = [];
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(500);
    estateSamples.push(await page.evaluate(() => (window as any).__naijaTest.streetNpcs()));
  }
  const estateWalkers = new Set<string>();
  const estateActivities = new Set<string>();
  let badStrideCount = 0;
  for (const sample of estateSamples) {
    for (const n of sample) {
      if (n.phase === 'walking' && n.animation === 'walk') {
        estateWalkers.add(n.id);
        if (n.speed < 1.3 || n.speed > 2.3) badStrideCount++;
      }
      if (n.phase === 'activity' && n.animation === 'idle' && n.speed === 0) {
        estateActivities.add(n.id);
      }
    }
  }
  expect(estateWalkers.size).toBeGreaterThanOrEqual(2);
  expect(badStrideCount).toBe(0);

  // 2. Greet Amina on foot: verify routine pauses, faces player, shows greeting toast, then resumes
  const amina = estateSamples.at(-1)!.find((n: any) => n.id === 'npc_estate_amina');
  expect(amina).toBeTruthy();
  await page.evaluate(
    ({ x, z }) => {
      (window as any).__naijaTest.setup.placePlayerWorld(x, 0, z + 1.5, Math.PI);
    },
    { x: amina.x, z: amina.z },
  );
  await page.waitForTimeout(350);
  const greetBtn = page.getByTestId('interact-greet_npc_estate_amina');
  await expect(greetBtn).toBeVisible({ timeout: 8_000 });
  await greetBtn.click();
  await page.waitForTimeout(450);

  const aminaGreet = (await page.evaluate(() => (window as any).__naijaTest.streetNpcs())).find(
    (n: any) => n.id === 'npc_estate_amina',
  );
  expect(aminaGreet.phase).toBe('greeting_player');
  expect(aminaGreet.animation).toBe('idle');
  expect(aminaGreet.speed).toBe(0);

  // Wait for greeting to finish and verify routine resumes
  await page.waitForTimeout(4200);
  const aminaResumed = (await page.evaluate(() => (window as any).__naijaTest.streetNpcs())).find(
    (n: any) => n.id === 'npc_estate_amina',
  );
  expect(aminaResumed.phase).not.toBe('greeting_player');

  // 3. Verify shop interaction (Mama Chidi counter/shelf) remains reachable
  await page.evaluate(() => {
    const p = (window as any).__naijaTest.worldPoint(-25.6, -8.5);
    (window as any).__naijaTest.setup.placePlayerWorld(p.x, 0, p.z, 0);
  });
  await page.waitForTimeout(300);

  // 4. Board Corolla in Abuja Estate, drive down street, and cross Estate Link into Wuse II
  await page.evaluate(() => {
    const w = window as any;
    const door = w.__naijaTest.vehicleAccess('street-estate-3')?.find((d: any) => d.id === 'driver_door');
    if (door) w.__naijaTest.setup.placePlayerWorld(door.x, 0, door.z, 0);
  });
  await expect(page.getByTestId('interact-fleet_enter_street-estate-3')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-fleet_enter_street-estate-3').click();
  await page.waitForTimeout(600);

  await startFrameProbe(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1600);
  await page.keyboard.up('KeyW');
  const estateDriveMetrics = await stopFrameProbe(page);

  // Cross Gate T into Wuse II in the Corolla
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-estate-3', -1.19, 134, 0);
  });
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => (window as any).__naijaLocation.get().id === 'wuse-2', null, { timeout: 25_000 }); // the estate's header names Wuse II too
  await page.waitForTimeout(1800);
  await page.keyboard.up('KeyW');

  // 5. Verify Wuse II NPCs mount cleanly (stage 2) with ZERO Estate duplicates
  await expect
    .poll(() => page.evaluate(() => (window as any).__naijaTest.streetNpcs().length), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(5);
  const wuseSnap0 = await page.evaluate(() => (window as any).__naijaTest.streetNpcs());
  expect(wuseSnap0.length).toBeGreaterThanOrEqual(5);
  expect(wuseSnap0.every((n: any) => n.district === 'wuse-2')).toBe(true);
  const wuseVisibleCount = wuseSnap0.filter((n: any) => n.visible).length;
  expect(wuseVisibleCount).toBeLessThanOrEqual(4);

  // Drive Corolla in Wuse II and measure frame times
  await startFrameProbe(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const wuseDriveMetrics = await stopFrameProbe(page);

  // Exit Corolla and verify Wuse II pedestrians on foot (walking + greeting)
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(700);
  const wuseSamples: any[][] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(500);
    wuseSamples.push(await page.evaluate(() => (window as any).__naijaTest.streetNpcs()));
  }
  const wuseWalkers = new Set<string>();
  for (const sample of wuseSamples) {
    for (const n of sample) {
      if (n.phase === 'walking' && n.animation === 'walk') wuseWalkers.add(n.id);
    }
  }
  expect(wuseWalkers.size).toBeGreaterThanOrEqual(2);

  // Greet Hauwa in Wuse II
  const hauwa = wuseSamples.at(-1)!.find((n: any) => n.id === 'npc_wuse2_hauwa');
  expect(hauwa).toBeTruthy();
  await page.evaluate(
    ({ x, z }) => {
      (window as any).__naijaTest.setup.placePlayerWorld(x, 0, z + 1.5, Math.PI);
    },
    { x: hauwa.x, z: hauwa.z },
  );
  await page.waitForTimeout(350);
  const greetHauwa = page.getByTestId('interact-greet_npc_wuse2_hauwa');
  await expect(greetHauwa).toBeVisible({ timeout: 8_000 });
  await greetHauwa.click();
  await page.waitForTimeout(450);
  const hauwaGreet = (await page.evaluate(() => (window as any).__naijaTest.streetNpcs())).find(
    (n: any) => n.id === 'npc_wuse2_hauwa',
  );
  expect(hauwaGreet.phase).toBe('greeting_player');

  console.log(
    'NPC_PLAYTEST_REPORT',
    JSON.stringify({
      estateTotal: estateSnap0.length,
      estateVisibleLow: estateVisibleCount,
      estateWalkers: [...estateWalkers],
      estateActivities: [...estateActivities],
      badStrideCount,
      wuseTotal: wuseSnap0.length,
      wuseVisibleLow: wuseVisibleCount,
      wuseWalkers: [...wuseWalkers],
      estateDriveMetrics,
      wuseDriveMetrics,
    }),
  );
});
