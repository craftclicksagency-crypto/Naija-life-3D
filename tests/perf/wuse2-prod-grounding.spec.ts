import { expect, test } from '@playwright/test';

/**
 * Verifies Wuse II (Ajesa Street) grounding in the PRODUCTION build (vite build + vite preview,
 * where React.StrictMode is stripped and StreetLifeScene -> Wuse2World unmount/mount ordering
 * runs without double-invocation).
 *
 * Tests:
 *  1. Fresh entry into Wuse II (Ajesa Street) -> player grounded at y ≈ -7.973 (not floating at y = 0)
 *  2. Reload -> Continue into Wuse II -> player stays grounded at y ≈ -7.973
 *  3. Recovery of a corrupted/stale floating save (y = 0 at Ajesa Street) -> Continue snaps feet to y ≈ -7.973
 *  4. Zero failed network requests (status >= 400) for terrain/roads/GLBs/assets
 */
test('Production build Wuse II Ajesa Street grounding: fresh entry, Continue, and floating-save recovery', async ({ page }) => {
  test.setTimeout(180_000);
  const failedRequests: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });

  const readSavedPlayer = async () => {
    // Trigger pagehide so App's saveNow() writes the live localPlayerMotion.position to localStorage
    return page.evaluate(() => {
      window.dispatchEvent(new Event('pagehide'));
      const raw = localStorage.getItem('naija-life-3d.save');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return { location: parsed.location, player: parsed.player };
    });
  };

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // 1. Fresh entry directly into Wuse II (Ajesa Street)
  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await page.getByRole('button', { name: /Wuse II/i }).click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2500);

  const freshSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [fresh-wuse2-ajesa]', JSON.stringify(freshSave));
  expect(freshSave?.location).toBe('wuse-2');
  expect(freshSave?.player?.y, 'Production fresh Wuse II entry must be grounded near -7.973, not floating at 0').toBeLessThan(-7.5);
  expect(freshSave?.player?.y).toBeGreaterThan(-8.5);
  await page.screenshot({ path: 'test-results/wuse2-prod-ajesa-fresh.png' });

  // 2. Reload -> Continue into Wuse II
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
  await page.waitForTimeout(2500);

  const continueSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [continue-wuse2-ajesa]', JSON.stringify(continueSave));
  expect(continueSave?.location).toBe('wuse-2');
  expect(continueSave?.player?.y, 'Production Continue into Wuse II must stay grounded near -7.973').toBeLessThan(-7.5);
  expect(continueSave?.player?.y).toBeGreaterThan(-8.5);

  // 3. Inject a stale floating save (y = 0 at Ajesa Street) -> Reload -> Continue -> must snap to -7.973
  await page.evaluate(() => {
    const raw = localStorage.getItem('naija-life-3d.save');
    if (raw) {
      const s = JSON.parse(raw);
      s.player = { x: -1802.25, y: 0, z: -1020.27, yaw: 0 };
      localStorage.setItem('naija-life-3d.save', JSON.stringify(s));
    }
  });
  await page.reload();
  const age3 = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age3.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const toEntry3 = page.getByRole('button', { name: /Continue to Enter World/ });
  await toEntry3.scrollIntoViewIfNeeded();
  await toEntry3.click();
  const contSaved3 = page.getByRole('button', { name: /Continue saved game/i });
  await expect(contSaved3).toBeVisible({ timeout: 20_000 });
  await contSaved3.click();
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 30_000 });
  await page.waitForTimeout(2500);

  const recoveredSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [recovered-floating-save]', JSON.stringify(recoveredSave));
  expect(recoveredSave?.location).toBe('wuse-2');
  expect(recoveredSave?.player?.y, 'Stale floating save (y=0) must snap to Ajesa Street ground (-7.973)').toBeLessThan(-7.5);
  expect(recoveredSave?.player?.y).toBeGreaterThan(-8.5);

  console.log('PROD_FAILED_NETWORK_REQUESTS', JSON.stringify(failedRequests));
  expect(failedRequests).toEqual([]);
});
