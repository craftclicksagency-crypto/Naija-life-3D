import { ensureTestAccount, advanceCreator, startCharacterCreation } from '../character-creation';
import { expect, test, type Page } from '@playwright/test';
import { WITHHELD_VEHICLES } from '../../apps/client/src/world/vehicles/withheldVehicles';

/**
 * Vehicles whose files are not in the repository (world/vehicles/withheldVehicles.ts), in the running game: not in the
 * fleet, the dealership or the Help credits; cannot be bought; a saved one stays the player's with the wallet unchanged;
 * the presidential convoy is complete; and nothing asks for a missing file.
 */
const PARKED = { districtId: 'abuja-estate', x: 0, z: -30, yaw: 0 };
const NAMES = /Escalade|Land Cruiser|BMW 7|Suburban|Maybach|Cyber Car|Defender 130|EQS 580|Civic Type R|Cullinan|Rolls-Royce Dawn|Cybertruck/i;

async function enterFreshWorld(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await ensureTestAccount(page);
  // the world loads behind the start screen since 19 Dec 2026 (New Dawn start): wait as new-dawn-start.spec.ts does
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 240_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await page.waitForFunction(() => (window as any).__naijaTest?.ready(), null, { timeout: 60_000 });
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 20_000 });
}
const openApp = async (page: Page, name: RegExp) => {
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name }).click();
};

test('withheld vehicles: not offered, saves kept, convoy complete, no missing file', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const shot = (n: string) => page.screenshot({ path: `test-results/dec18/${testInfo.project.name}-${n}.png` });
  const bad: string[] = [], errors: string[] = [];
  page.on('request', (r) => { if (WITHHELD_VEHICLES.some((id) => r.url().includes(`/${id}`))) bad.push('asked for ' + r.url()); });
  page.on('response', (r) => {
    const type = r.headers()['content-type'] ?? '';
    // the dev server answers a missing file with the page itself
    if (/\/models\//.test(r.url()) && (r.status() >= 400 || type.includes('text/html'))) bad.push(`${r.status()} ${r.url()}`);
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await enterFreshWorld(page);
  const fleet = await page.evaluate(() => (window as any).__fleet.cars().map((c: any) => c.typeId));
  expect(fleet.filter((id: string) => WITHHELD_VEHICLES.includes(id))).toEqual([]);
  expect(fleet.length).toBe(21);

  await openApp(page, /^Car Dealer\b/);
  await expect(page.getByTestId('dealer-app')).toBeVisible();
  await expect(page.locator('[data-testid^="dealer-car-"]')).toHaveCount(21);
  expect(await page.getByTestId('dealer-app').innerText()).not.toMatch(NAMES);
  await shot('dealer');
  const buy = await page.evaluate(() => {
    const w = window as any, before = w.__economy.get().balance;
    const r = w.__dealership.buy('escalade_2021', 'withheld-test');
    return { ok: r.ok, message: r.message, spent: before - w.__economy.get().balance, owned: w.__ownership.get().vehicles.length };
  });
  expect(buy).toEqual({ ok: false, message: 'This car is not available.', spent: 0, owned: 0 });
  await page.getByRole('button', { name: 'Close phone' }).click();

  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Controls/ }).click();
  const credits = page.getByTestId('model-credits');
  await expect(credits).toContainText('1982 Mercedes W201');
  expect(await credits.innerText()).not.toMatch(NAMES);
  await page.reload(); // back to the game, as the player would continue it
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() => (window as any).__naijaTest?.ready(), null, { timeout: 60_000 });

  // a game saved elsewhere with a withheld car in it: save, reload, continue
  const before = await page.evaluate((parked) => {
    const w = window as any;
    w.__ownership.add({ id: 'car_saved', typeId: 'escalade_2021', name: '2021 Cadillac Escalade', plate: 'ABJ 001 AA', parked, status: 'parked' });
    return { balance: w.__economy.get().balance, tx: w.__economy.get().transactions.length };
  }, PARKED);
  await page.waitForTimeout(6000); // the autosave
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() => (window as any).__naijaTest?.ready(), null, { timeout: 60_000 });
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 20_000 });
  const after = await page.evaluate(() => {
    const w = window as any;
    return { car: w.__ownership.get().vehicles.find((x: any) => x.id === 'car_saved') ?? null, balance: w.__economy.get().balance, tx: w.__economy.get().transactions.length };
  });
  expect(after.car).toMatchObject({ typeId: 'escalade_2021', plate: 'ABJ 001 AA', parked: PARKED });
  expect({ balance: after.balance, tx: after.tx }).toEqual(before);
  await openApp(page, /^My Cars\b/);
  await expect(page.getByTestId('garage-status-car_saved')).toContainText("isn't available to drive yet");
  await shot('my-cars');
  await page.getByRole('button', { name: 'Close phone' }).click();

  // the presidential convoy at its staging point
  await openApp(page, /^Jobs\b/);
  await page.getByTestId('start-mission-fac_pol_escort').click();
  await page.getByRole('button', { name: 'Close phone' }).click();
  await page.waitForFunction(() => {
    let cars = 0;
    (window as any).__r3fGame?.scene?.traverse((o: any) => { if (o.name === 'mission-convoy') cars = o.children.length; });
    return cars >= 7;
  }, null, { timeout: 30_000 });
  await page.evaluate(() => {
    const w = window as any, p = w.__convoy.poseInArea('abuja-estate');
    w.__naijaTest.setup.placePlayerWorld(p.x + 6, 0, p.z + 10, Math.PI + 0.5);
  });
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(4000);
  await shot('convoy');

  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});
