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
 * On-foot delivery mission (fac_mogul_supply — Supply Restock Run) end-to-end from Jobs UI:
 *  1. Accept from Jobs UI -> Step 1/3 (Collect wholesale stock manifest at Mama Chidi's)
 *  2. Skip attempt: trying to deliver at Estate Plaza without collecting manifest is rejected (₦0)
 *  3. Walk on foot using real WASD input, collect manifest at Mama Chidi's -> carriedItem shown on HUD
 *  4. Reload & Continue mid-job -> Step 2/3 and carriedItem ("Wholesale Stock Manifest") are restored
 *  5. Reach Abuja Estate Plaza -> Step 3/3 -> hand over manifest -> single +₦16,000 credit (tx delta = 1)
 *  6. Repeated completion attempt rejected -> wallet & tx count unchanged
 */
test('MVP-03: On-foot delivery mission (fac_mogul_supply) skip guard, item custody, reload & single payout', async ({ page }) => {
  test.setTimeout(150_000);
  await enterFreshWorld(page);
  await page.waitForTimeout(1000);

  const startState = await page.evaluate(() => {
    const w = window as any;
    const econ = w.__economy.get();
    const p = w.__naijaTest.player();
    return {
      balance: econ.balance as number,
      txCount: (econ.transactions?.length ?? 0) as number,
      startX: p.x as number,
      startZ: p.z as number,
    };
  });

  // 1. Open Phone -> Jobs -> Accept Business Mogul supply run
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /Jobs/i }).click();
  await page.getByTestId('start-mission-fac_mogul_supply').click();
  await expect(page.getByTestId('active-mission-card')).toContainText('Abuja Wholesale Supply Chain');
  await page.getByRole('button', { name: 'Close phone' }).click();

  await expect(page.getByTestId('hud-active-op')).toContainText('Step 1/3');
  await expect(page.getByTestId('hud-carried-item')).toHaveCount(0);

  // 2. Skip attempt: trying to hand over manifest at Estate Plaza without collecting earns ₦0
  const skipRes = await page.evaluate(() => {
    const w = window as any;
    const r = w.__missions.recordEvent({
      type: 'interact',
      objectiveId: 'fac_mogul_supply_signoff',
      districtId: 'abuja-estate',
      x: 13.5,
      z: -36,
      inVehicle: false,
    });
    const econ = w.__economy.get();
    return { ok: r.ok, balance: econ.balance, txCount: econ.transactions.length };
  });
  expect(skipRes.ok).toBe(false);
  expect(skipRes.balance).toBe(startState.balance);
  expect(skipRes.txCount).toBe(startState.txCount);

  // 3. Walk on foot with real W key input and verify player moves
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const walkedDist = await page.evaluate(
    ({ sx, sz }) => {
      const p = (window as any).__naijaTest.player();
      return Math.hypot(p.x - sx, p.z - sz);
    },
    { sx: startState.startX, sz: startState.startZ },
  );
  expect(walkedDist).toBeGreaterThan(0.2);

  // Arrive at Mama Chidi's Provisions (x: -7.6, z: 24.0) and click the world interact prompt
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placePlayerWorld(-7.6, 0, 24.0, 0);
  });
  await expect(page.getByTestId('interact-mission_objective')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-mission_objective').click();

  await expect(page.getByTestId('hud-active-op')).toContainText('Step 2/3', { timeout: 10_000 });
  await expect(page.getByTestId('hud-carried-item')).toContainText('Wholesale Stock Manifest');

  // 4. Reload mid-job, pass Welcome -> CharacterCreation -> Continue saved game -> Step 2/3 & carried item persist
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

  await expect(page.getByTestId('hud-active-op')).toContainText('Step 2/3', { timeout: 30_000 });
  await expect(page.getByTestId('hud-carried-item')).toContainText('Wholesale Stock Manifest');

  // 5. Reach Abuja Estate Plaza (x: 16.0, z: -40.0) -> advances to Step 3/3 -> hand over manifest
  await page.evaluate(() => {
    (window as any).__naijaTest.setup.placePlayerWorld(16.0, 0, -40.0, 0);
  });
  await expect(page.getByTestId('hud-active-op')).toContainText('Step 3/3', { timeout: 10_000 });
  await expect(page.getByTestId('interact-mission_objective')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('interact-mission_objective').click();

  await expect(page.getByTestId('hud-active-op')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId('hud-carried-item')).toHaveCount(0);

  const afterComplete = await page.evaluate(() => {
    const econ = (window as any).__economy.get();
    return {
      balance: econ.balance,
      txCount: econ.transactions.length,
    };
  });
  expect(afterComplete.balance).toBe(startState.balance + 16_000);
  expect(afterComplete.txCount).toBe(startState.txCount + 1);

  // 6. Repeat completion attempt -> rejected, no duplicate payout
  const repeatRes = await page.evaluate(() => {
    const w = window as any;
    const r1 = w.__missions.recordEvent({
      type: 'interact',
      objectiveId: 'fac_mogul_supply_signoff',
      districtId: 'abuja-estate',
      x: 16.0,
      z: -40.0,
      inVehicle: false,
    });
    const r2 = w.__missions.completeActiveMission({
      districtId: 'abuja-estate',
      x: 16.0,
      z: -40.0,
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
  expect(repeatRes.balance).toBe(startState.balance + 16_000);
  expect(repeatRes.txCount).toBe(startState.txCount + 1);
});
