import { expect, test, type Page } from '@playwright/test';

async function enterFreshWorld(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 20_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();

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

/**
 * Permanent MVP-03 browser regression spec:
 * Presidential Candidate Escort (fac_pol_escort) end-to-end from Jobs UI:
 *  1. Accept from Jobs UI -> Candidate flagship stages in Abuja Estate
 *  2. Skip attempt (park-in-bay at Aminu Kano early) earns ₦0
 *  3. Board escort car & pull into formation -> convoy departs
 *  4. Fall behind -> convoy holds & HUD shows regroup warning -> regroup resumes convoy
 *  5. Cross Estate Link into Wuse II in the car without losing convoy or forced exit
 *  6. Convoy arrives at Aminu Kano -> reload & Continue restores safe checkpoint (no duplicate convoy or payout)
 *  7. Park & stop inside marked escort bay -> single +₦18,000 credit (tx delta = 1)
 *  8. Repeated completion attempt rejected -> wallet & tx count unchanged
 */
test('MVP-03: Presidential Candidate Escort (fac_pol_escort) full convoy route, regroup, Estate Link, reload & single payout', async ({ page }) => {
  test.setTimeout(180_000);
  await enterFreshWorld(page);
  await page.waitForTimeout(1000);

  const startState = await page.evaluate(() => {
    const econ = (window as any).__economy.get();
    return {
      balance: econ.balance as number,
      txCount: (econ.transactions?.length ?? 0) as number,
    };
  });
  expect(startState.balance).toBeGreaterThan(0);

  // 1. Open Phone -> Jobs -> Accept Presidential Motorcade Escort
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /Jobs/i }).click();
  await page.getByTestId('start-mission-fac_pol_escort').click();
  await expect(page.getByTestId('active-mission-card')).toContainText('Presidential Motorcade Escort');
  await page.getByRole('button', { name: 'Close phone' }).click();

  await expect(page.getByTestId('hud-active-op')).toContainText('Step 1/4');
  await expect(page.getByTestId('hud-convoy-status')).toContainText(/Candidate waiting at staging/i);

  // 2. Skip attempt: attempting to park_in_bay at Aminu Kano early earns ₦0
  const skipResult = await page.evaluate(() => {
    const w = window as any;
    const res = w.__missions.recordEvent({
      type: 'park_in_bay',
      districtId: 'wuse-2',
      x: -1832.57,
      z: -1122.63,
      inVehicle: true,
      speed: 0,
    });
    const econ = w.__economy.get();
    return { ok: res.ok, balance: econ.balance, txCount: econ.transactions.length };
  });
  expect(skipResult.ok).toBe(false);
  expect(skipResult.balance).toBe(startState.balance);
  expect(skipResult.txCount).toBe(startState.txCount);

  // 3. Board the Abuja Estate escort car (street-estate-1) via the real in-world interact prompt -> Step 2/4
  await page.evaluate(() => {
    const w = window as any;
    const acc = w.__naijaTest.vehicleAccess('street-estate-1');
    const door = acc?.[0];
    if (door) {
      w.__naijaTest.setup.placePlayerAt(door.s, door.u, 0);
    }
  });
  await expect(page.getByTestId('interact-fleet_enter_street-estate-1')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-fleet_enter_street-estate-1').click();
  await expect(page.getByTestId('hud-active-op')).toContainText('Step 2/4', { timeout: 10_000 });

  // Pull into formation beside the Candidate's vehicle at Abuja Estate staging (-1.19, -18)
  await page.evaluate(() => {
    const w = window as any;
    w.__naijaTest.setup.placeCar('street-estate-1', -1.19, -15.5, Math.PI);
  });
  await expect(page.getByTestId('hud-active-op')).toContainText('Step 3/4', { timeout: 10_000 });

  const afterDepart = await page.evaluate(() => {
    const c = (window as any).__convoy.get();
    return { phase: c.phase, active: c.active };
  });
  expect(afterDepart.active).toBe(true);
  expect(['moving', 'slowing']).toContain(afterDepart.phase);

  // 4. Fall behind (> 48m) -> convoy holds & HUD shows regroup warning; then regroup -> resumes moving
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-estate-1', 0, 50, Math.PI);
  });
  await expect(page.getByTestId('hud-convoy-status')).toContainText(/holding|regroup/i, { timeout: 8_000 });

  const heldState = await page.evaluate(() => {
    const c = (window as any).__convoy.get();
    return { phase: c.phase, speed: c.speed };
  });
  expect(heldState.phase).toBe('holding');
  expect(heldState.speed).toBe(0);

  // Regroup next to the Candidate vehicle
  await page.evaluate(() => {
    const w = window as any;
    const pose = w.__convoy.poseInArea('abuja-estate');
    w.__naijaTest.setup.placeCar('street-estate-1', pose.x, pose.z, pose.yaw);
  });
  await expect(page.getByTestId('hud-convoy-status')).toContainText(/Escorting Candidate convoy/i, { timeout: 8_000 });

  // 5. Cross the Estate Link into Wuse II in the escort car using real W driving input
  // Gate T is at s = -146 (z = +146), heading toward Wuse II is +z (yaw = 0)
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-estate-1', -1.19, 136, 0);
  });
  await page.keyboard.down('KeyW');
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.keyboard.up('KeyW');

  // Wait for Wuse2World to finish mounting and carry the escort car across the Estate Link
  await page.waitForFunction(
    () => (window as any).__naijaTest?.occupancy()?.occupied?.instanceId === 'street-estate-1',
    null,
    { timeout: 30_000 },
  );

  // Verify player is STILL seated in the car in Wuse II and convoy has exactly 1 scene group
  const wuseCheck = await page.evaluate(() => {
    const w = window as any;
    let convoyGroups = 0;
    w.__r3fGame?.scene?.traverse((o: any) => {
      if (o.name === 'mission-convoy') convoyGroups++;
    });
    return {
      occupied: w.__naijaTest.occupancy()?.occupied?.instanceId ?? null,
      convoyActive: w.__convoy.get().active,
      convoyGroups,
    };
  });
  expect(wuseCheck.occupied).toBe('street-estate-1');
  expect(wuseCheck.convoyActive).toBe(true);
  expect(wuseCheck.convoyGroups).toBe(1);

  // 6. Advance convoy to Aminu Kano Crescent -> triggers Step 4/4 (park_in_bay, safe checkpoint)
  await page.evaluate(() => {
    const w = window as any;
    const c = w.__convoy;
    for (let i = 0; i < 400; i++) {
      const cur = c.get();
      if (cur.phase === 'arrived') break;
      const res = c.step(0.1, cur.X, cur.Z, true);
      if (res.justArrived) {
        w.__missions.recordEvent({
          type: 'convoy_arrived',
          districtId: 'wuse-2',
          x: -1832.57,
          z: -1122.63,
        });
        break;
      }
    }
  });
  await expect(page.getByTestId('hud-active-op')).toContainText('Step 4/4', { timeout: 10_000 });
  await expect(page.getByTestId('hud-convoy-status')).toContainText(/Candidate arrived/i, { timeout: 8_000 });

  // Wait for save flush, reload, pass Welcome -> CharacterCreation -> Continue saved game
  await page.waitForTimeout(1500);
  await page.reload();
  const age2 = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 20_000 });
  if (!(await age2.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const toEntry = page.getByRole('button', { name: /Continue to Enter World/i });
  await toEntry.scrollIntoViewIfNeeded();
  await toEntry.click();
  const contBtn = page.getByRole('button', { name: /Continue saved game/i });
  await expect(contBtn).toBeVisible({ timeout: 20_000 });
  await contBtn.click();
  await expect(page.getByTestId('hud-active-op')).toContainText('Step 4/4', { timeout: 30_000 });
  await expect(page.getByTestId('wuse2-hud')).toBeVisible({ timeout: 30_000 });
  // Wait for Wuse2World base physics and ConvoyVehicle to finish mounting after Continue
  await page.waitForFunction(
    () => {
      const w = window as any;
      let count = 0;
      w.__r3fGame?.scene?.traverse((o: any) => {
        if (o.name === 'mission-convoy') count++;
      });
      return count >= 1;
    },
    null,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(1000);

  // Verify zero duplicate convoy objects and zero premature payout after reload
  const postReload = await page.evaluate(() => {
    const w = window as any;
    let convoyGroups = 0;
    w.__r3fGame?.scene?.traverse((o: any) => {
      if (o.name === 'mission-convoy') convoyGroups++;
    });
    const econ = w.__economy.get();
    return {
      convoyPhase: w.__convoy.get().phase,
      convoyGroups,
      balance: econ.balance,
      txCount: econ.transactions.length,
    };
  });
  expect(postReload.convoyPhase).toBe('arrived');
  expect(postReload.convoyGroups).toBe(1);
  expect(postReload.balance).toBe(startState.balance);
  expect(postReload.txCount).toBe(startState.txCount);

  // 7. Board street car at Aminu Kano via real interact prompt and stop inside the marked escort bay -> pays ₦18,000 once
  await page.evaluate(() => {
    const w = window as any;
    const door = w.__naijaTest.vehicleAccess('street-wuse-1')?.[0];
    w.__naijaTest.setup.placePlayerWorld(door?.x ?? -1832.57, 0, door?.z ?? -1122.63, 0);
  });
  await expect(page.getByTestId('interact-fleet_enter_street-wuse-1')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('interact-fleet_enter_street-wuse-1').click();
  await page.waitForFunction(
    () => Boolean((window as any).__naijaTest?.occupancy()?.occupied?.instanceId),
    null,
    { timeout: 10_000 },
  );
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placeCar('street-wuse-1', -1832.57, -1122.63, 2.17);
  });

  await expect(page.getByTestId('hud-active-op')).toHaveCount(0, { timeout: 10_000 });

  const afterComplete = await page.evaluate(() => {
    const w = window as any;
    const econ = w.__economy.get();
    return {
      balance: econ.balance,
      txCount: econ.transactions.length,
      convoyActive: w.__convoy.get().active,
    };
  });
  expect(afterComplete.balance).toBe(startState.balance + 18_000);
  expect(afterComplete.txCount).toBe(startState.txCount + 1);
  expect(afterComplete.convoyActive).toBe(false);

  // 8. Repeat completion attempt -> rejected, no duplicate payout
  const repeatRes = await page.evaluate(() => {
    const w = window as any;
    const r1 = w.__missions.recordEvent({
      type: 'park_in_bay',
      districtId: 'wuse-2',
      x: -1832.57,
      z: -1122.63,
      inVehicle: true,
      speed: 0,
    });
    const r2 = w.__missions.completeActiveMission({
      districtId: 'wuse-2',
      x: -1832.57,
      z: -1122.63,
      withTeamExecute: true,
    });
    const econ = w.__economy.get();
    return {
      r1Ok: r1.ok,
      r2Ok: r2.ok,
      balance: econ.balance,
      txCount: econ.transactions.length,
    };
  });
  expect(repeatRes.r1Ok).toBe(false);
  expect(repeatRes.r2Ok).toBe(false);
  expect(repeatRes.balance).toBe(startState.balance + 18_000);
  expect(repeatRes.txCount).toBe(startState.txCount + 1);
});
