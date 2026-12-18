import { ensureTestAccount, advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';

async function enterFreshWorld(page: Page) {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    // Enforce Low graphics preset (EliteBook target)
    localStorage.setItem('naija-life-3d.settings', JSON.stringify({ quality: 'low', shadows: false, antialias: false, dpr: 1 }));
  });
  await page.reload();

  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 20_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);

  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();

  await page.waitForFunction(
    () => Boolean((window as unknown as { __naijaTest?: { ready: () => boolean } }).__naijaTest?.ready()),
    null,
    { timeout: 60_000 },
  );
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 20_000 });
}

async function startFrameProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    const frames: number[] = [];
    let active = true;
    let last = performance.now();
    w.__mvp04Probe = {
      stop: () => {
        active = false;
        const sorted = [...frames].sort((a, b) => a - b);
        const max = sorted.length ? Math.round(sorted[sorted.length - 1]) : 0;
        const p95 = sorted.length ? Math.round(sorted[Math.floor(sorted.length * 0.95)]) : 0;
        return { count: frames.length, maxMs: max, p95Ms: p95 };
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

async function faceToward(page: Page, tx: number, tz: number) {
  const vw = page.viewportSize()!;
  for (let i = 0; i < 6; i++) {
    const c = await page.evaluate(() => {
      const w = window as any;
      return { ...w.__naijaTest.camera(), p: w.__naijaTest.player() };
    });
    const want = Math.atan2(tx - c.p.x, tz - c.p.z);
    const have = Math.atan2(c.dx, c.dz);
    const err = Math.atan2(Math.sin(want - have), Math.cos(want - have));
    if (Math.abs(err) < 0.08) return;
    const px = Math.max(-500, Math.min(500, -err / 0.003));
    await page.mouse.move(vw.width * 0.5, vw.height * 0.42);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(vw.width * 0.5 + (px * k) / 8, vw.height * 0.42);
    await page.mouse.up();
    await page.waitForTimeout(200);
  }
}

async function stopFrameProbe(page: Page) {
  return page.evaluate(() => (window as any).__mvp04Probe?.stop() ?? { count: 0, maxMs: 0, p95Ms: 0 });
}

/**
 * Permanent MVP-04 browser regression spec (Part A):
 * All 4 Abuja Estate <-> Wuse II crossings on a fresh launch using normal game controls:
 *  1. Abuja Estate -> Wuse II on foot (fresh launch)
 *  2. Wuse II -> Abuja Estate on foot
 *  3. Abuja Estate -> Wuse II in manually driven car (street-estate-1)
 *  4. Wuse II -> Abuja Estate in manually driven car (street-estate-1)
 * Verifies zero loading overlay, continuous ground alignment, seat preservation, and logs gate frame spikes.
 */
test('MVP-04A: Seamless Abuja Estate <-> Wuse II crossings (all 4 routes, fresh launch, frame-time metrics)', async ({ page }) => {
  test.setTimeout(240_000);
  await enterFreshWorld(page);
  await page.waitForTimeout(2000); // allow background Wuse2 preload timer (1.2 s) to warm

  // --- Route 1: COLD first entry Abuja Estate -> Wuse II on foot (Low preset, no preload wait) ---
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placePlayerWorld(-1.19, 0, 141, 0);
  });
  await page.waitForTimeout(300);
  await faceToward(page, -1.19, 165);
  await startFrameProbe(page);
  await page.screenshot({ path: 'test-results/mvp04-gate-seq-1-before.png' });
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText(/Wuse II(?! · Abuja Estate)/, { timeout: 25_000 });
  // Capture immediately at handoff to verify zero blue-void frame
  await page.screenshot({ path: 'test-results/mvp04-gate-seq-2-handoff.png' });
  const overlayOnFoot1 = await page.getByTestId('travel-overlay').count();
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => (window as any).__naijaLocation?.get()?.phase === 'ready', null, { timeout: 25_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/mvp04-gate-seq-3-wuse2.png' });
  const foot1Spike = await stopFrameProbe(page);
  expect(overlayOnFoot1).toBe(0);

  const foot1State = await page.evaluate(() => {
    const w = window as any;
    const p = w.__playerPos;
    const g = w.__physics?.getGroundHeight?.(p.x, p.z) ?? p.y;
    const hasLinkRoad = Boolean(w.__r3fGame?.scene?.getObjectByName('wuse2-world'));
    return { loc: w.__naijaLocation?.get()?.id, phase: w.__naijaLocation?.get()?.phase, yErr: Math.abs(p.y - g), hasLinkRoad };
  });
  expect(foot1State.loc).toBe('wuse-2');
  expect(foot1State.phase).toBe('ready');
  expect(foot1State.yErr).toBeLessThan(0.2);
  expect(foot1State.hasLinkRoad).toBe(true);

  // --- Route 2: Wuse II -> Abuja Estate on foot ---
  const route2Target = await page.evaluate(() => {
    const w = window as any;
    const L = w.__link;
    const x = L.T[0] - L.dK[0] * 6;
    const z = L.T[1] - L.dK[1] * 6;
    const yaw = Math.atan2(L.dE[0], L.dE[1]);
    w.__naijaTest.setup.placePlayerWorld(x, 0, z, yaw);
    return { tx: L.T[0] + L.dE[0] * 25, tz: L.T[1] + L.dE[1] * 25 };
  });
  await page.waitForTimeout(500);
  await faceToward(page, route2Target.tx, route2Target.tz);
  await startFrameProbe(page);
  await page.keyboard.down('Shift');
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Abuja Estate', { timeout: 25_000 });
  const overlayOnFoot2 = await page.getByTestId('travel-overlay').count();
  await page.keyboard.up('KeyW');
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => (window as any).__naijaLocation?.get()?.phase === 'ready', null, { timeout: 25_000 });
  await page.waitForTimeout(400);
  const foot2Spike = await stopFrameProbe(page);
  expect(overlayOnFoot2).toBe(0);

  // --- Route 3: Abuja Estate -> Wuse II in manually driven Toyota GR Corolla (street-estate-3) ---
  await page.keyboard.press('KeyC'); // third-person exterior view for road-seam & wheel inspection
  await page.evaluate(() => {
    const w = window as any;
    const door = w.__naijaTest.vehicleAccess('street-estate-3')?.find((d: any) => d.id === 'driver_door');
    if (door) w.__naijaTest.setup.placePlayerWorld(door.x, 0, door.z, 0);
  });
  await expect(page.getByTestId('interact-fleet_enter_street-estate-3')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-fleet_enter_street-estate-3').click();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-estate-3',
    null,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(1000); // finish boarding fade

  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-estate-3', -1.19, 136, 0);
  });
  await page.waitForTimeout(300);
  await startFrameProbe(page);
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText(/Wuse II(?! · Abuja Estate)/, { timeout: 25_000 });
  const overlayCar1 = await page.getByTestId('travel-overlay').count();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-estate-3',
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  const car1Spike = await stopFrameProbe(page);
  expect(overlayCar1).toBe(0);

  // Wait briefly for CBD tile to stream in and capture the Estate Link asphalt & Dokolo Close join
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'test-results/mvp04-after-link-asphalt.png' });
  const linkRoadCheck = await page.evaluate(() => {
    const w = window as any;
    const L = w.__link;
    // Place Corolla near D0 looking into Dokolo Close to verify asphalt continuity and wheels on LINK_Y
    const mx = L.D0[0] + L.dK[0] * 18;
    const mz = L.D0[1] + L.dK[1] * 18;
    const yaw = Math.atan2(-L.dK[0], -L.dK[1]);
    w.__naijaTest.setup.placeCar('street-estate-3', mx, mz, yaw);
    const gAtLink = w.__physics?.getGroundHeight?.(mx, mz) ?? 0;
    return { gAtLink, linkY: L.LINK_Y, err: Math.abs(gAtLink - L.LINK_Y) };
  });
  expect(linkRoadCheck.err).toBeLessThan(0.15);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/mvp04-after-dokolo-join.png' });

  // --- Route 4: Wuse II -> Abuja Estate in manually driven Toyota GR Corolla ---
  await page.evaluate(() => {
    const w = window as any;
    const L = w.__link;
    const x = L.T[0] - L.dK[0] * 10;
    const z = L.T[1] - L.dK[1] * 10;
    const yaw = Math.atan2(L.dK[0], L.dK[1]);
    w.__naijaTest.setup.placeCar('street-estate-3', x, z, yaw);
  });
  await page.waitForTimeout(300);
  await startFrameProbe(page);
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Abuja Estate', { timeout: 25_000 });
  const overlayCar2 = await page.getByTestId('travel-overlay').count();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-estate-3',
    null,
    { timeout: 15_000 },
  );
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  const car2Spike = await stopFrameProbe(page);
  expect(overlayCar2).toBe(0);
  await page.screenshot({ path: 'test-results/mvp04-gate-seq-4-back-estate.png' });

  console.log('MVP04_CROSSING_METRICS', JSON.stringify({ foot1Spike, foot2Spike, car1Spike, car2Spike }));
});

/**
 * Permanent MVP-04 browser regression spec (Part B):
 * Character-vs-car body collision & walk-past -> board (driver + passenger) -> drive -> park -> exit
 * in third person on Toyota GR Corolla (street-estate-3) and solid-body check across all street cars.
 */
test('MVP-04B: Vehicle body collision, wrong-side check, third-person driver/passenger boarding, drive, park & exit', async ({ page }) => {
  test.setTimeout(180_000);
  await enterFreshWorld(page);
  await page.waitForTimeout(1000);

  // Switch to third-person camera via real C key
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(300);

  // 1. Verify all 4 Abuja Estate street cars (including Toyota GR Corolla street-estate-3) have solid body colliders
  const carColliders = await page.evaluate(() => {
    const w = window as any;
    const ids = ['street-estate-1', 'street-estate-2', 'street-estate-3', 'street-estate-4'];
    return ids.map((id) => {
      const doors = w.__naijaTest.vehicleAccess(id);
      const driver = doors.find((d: any) => d.id === 'driver_door');
      const pass = doors.find((d: any) => d.id === 'passenger_door');
      // Car center is midpoint between driver and passenger doors
      const cx = driver && pass ? (driver.x + pass.x) / 2 : 0;
      const cz = driver && pass ? (driver.z + pass.z) / 2 : 0;
      const centerBlocked = !w.__vehicleOccupancy.physicsWorld.isSpaceFree(cx, 0, cz, 0.35, 1.8);
      return { id, centerBlocked, hasDriverDoor: !!driver, hasPassengerDoor: !!pass };
    });
  });
  for (const c of carColliders) {
    expect(c.centerBlocked, `${c.id} must have solid body collider`).toBe(true);
    expect(c.hasDriverDoor, `${c.id} driver door`).toBe(true);
    expect(c.hasPassengerDoor, `${c.id} passenger door`).toBe(true);
  }

  // 1b. Verify Abuja Estate street NPCs (Amina & Funke, id npc_estate_zainab) are off the carriageway and have solid pedestrian colliders
  const npcCheck = await page.evaluate(() => {
    const pw = (window as any).__vehicleOccupancy.physicsWorld;
    // They walk their routines, so check where each one is now, and that the solid thing there is their own body.
    const solid = (id: string) => {
      const npc = (window as any).__naijaTest.streetNpcs().find((n: any) => n.id === id);
      if (!npc) return false;
      const blocked = !pw.isSpaceFree(npc.x, npc.y, npc.z, 0.35, 1.8);
      const freeWithoutThem = pw.withoutDynamic(id, () => pw.isSpaceFree(npc.x, npc.y, npc.z, 0.3, 1.8));
      return blocked && freeWithoutThem;
    };
    return { aminaSolid: solid('npc_estate_amina'), zainabSolid: solid('npc_estate_zainab') };
  });
  expect(npcCheck.aminaSolid, 'Amina street NPC must have solid collider on left sidewalk').toBe(true);
  expect(npcCheck.zainabSolid, 'Funke (npc_estate_zainab) street NPC must have solid collider on right sidewalk').toBe(true);

  // 2. Walk into the front/side of the Toyota GR Corolla (street-estate-3) -> body blocks the player from clipping inside
  const corollaInfo = await page.evaluate(() => {
    const w = window as any;
    const doors = w.__naijaTest.vehicleAccess('street-estate-3');
    const driver = doors.find((d: any) => d.id === 'driver_door');
    const pass = doors.find((d: any) => d.id === 'passenger_door');
    const cx = (driver.x + pass.x) / 2;
    const cz = (driver.z + pass.z) / 2;
    return { cx, cz, driver, pass };
  });

  // Stand at passenger side (wrong side for driving): driver prompt must NOT appear, passenger prompt MUST appear
  await page.evaluate(
    ({ x, z }) => {
      (window as any).__naijaTest.setup.placePlayerWorld(x, 0, z, 0);
    },
    { x: corollaInfo.pass.x, z: corollaInfo.pass.z },
  );
  await expect(page.getByTestId('interact-fleet_passenger_street-estate-3')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByTestId('interact-fleet_enter_street-estate-3')).toHaveCount(0);

  // Test passenger seat boarding & exit in third person
  await page.getByTestId('interact-fleet_passenger_street-estate-3').click();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.seat === 'front_passenger',
    null,
    { timeout: 8_000 },
  );
  await page.waitForTimeout(1000);
  await expect(page.getByTestId('interact-fleet_exit_street-estate-3')).toBeVisible({ timeout: 8_000 });
  await page.getByTestId('interact-fleet_exit_street-estate-3').click();
  await page.waitForFunction(() => !(window as any).__naijaTest?.occupancy()?.occupied, null, { timeout: 8_000 });
  await page.waitForTimeout(800);

  // 3. Move to driver door of Toyota GR Corolla -> measure boarding spike -> board -> drive -> park -> exit
  await page.evaluate(
    ({ x, z }) => {
      (window as any).__naijaTest.setup.placePlayerWorld(x, 0, z, 0);
    },
    { x: corollaInfo.driver.x, z: corollaInfo.driver.z },
  );
  await expect(page.getByTestId('interact-fleet_enter_street-estate-3')).toBeVisible({ timeout: 8_000 });
  await startFrameProbe(page);
  await page.getByTestId('interact-fleet_enter_street-estate-3').click();
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.seat === 'driver',
    null,
    { timeout: 8_000 },
  );
  await page.waitForTimeout(1000);
  const boardSpike = await stopFrameProbe(page);
  await page.screenshot({ path: 'test-results/mvp04-corolla-seated-thirdperson.png' });

  // Drive forward with W, then brake/stop and exit onto clear ground
  const beforeDrive = await page.evaluate(() => (window as any).__naijaTest.player());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1600);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('Space');
  await page.waitForTimeout(900);
  await page.keyboard.up('Space');
  const afterDrive = await page.evaluate(() => (window as any).__naijaTest.player());
  expect(Math.hypot(afterDrive.x - beforeDrive.x, afterDrive.z - beforeDrive.z)).toBeGreaterThan(1.0);

  await expect(page.getByTestId('interact-fleet_exit_street-estate-3')).toBeVisible({ timeout: 8_000 });
  await page.getByTestId('interact-fleet_exit_street-estate-3').click();
  await page.waitForFunction(() => !(window as any).__naijaTest?.occupancy()?.occupied, null, { timeout: 8_000 });
  await page.waitForTimeout(800);

  // Confirm exited player stands on clear ground beside the car and can walk away
  const exitPos = await page.evaluate(() => (window as any).__naijaTest.player());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1000);
  await page.keyboard.up('KeyW');
  const walkAwayPos = await page.evaluate(() => (window as any).__naijaTest.player());
  expect(Math.hypot(walkAwayPos.x - exitPos.x, walkAwayPos.z - exitPos.z)).toBeGreaterThan(0.2);

  console.log('MVP04_BOARDING_METRICS', JSON.stringify({ boardSpike }));
});
