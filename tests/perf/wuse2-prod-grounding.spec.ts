import { ensureTestAccount, advanceCreator, startCharacterCreation } from '../character-creation';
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
      const raw = localStorage.getItem(sessionStorage.getItem('naija-test.save-key')!);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return { location: parsed.location, player: parsed.player };
    });
  };

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  // 1. A new game: New Dawn Community, where every new player starts (19 Dec 2026)
  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 25_000 });
  await startCharacterCreation(page);
  await advanceCreator(page);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('New Dawn Community', { timeout: 30_000 });
  await page.waitForTimeout(2500);

  const freshSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [fresh-new-dawn]', JSON.stringify(freshSave));
  expect(freshSave?.location).toBe('wuse-2');
  expect(freshSave?.player?.y, 'A new game must stand on the community ground near -30.9, not float at 0').toBeLessThan(-30.4);
  expect(freshSave?.player?.y).toBeGreaterThan(-31.5);
  await page.screenshot({ path: 'test-results/new-dawn-prod-fresh.png' });

  // 2. Reload -> Continue into Wuse II
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('header')).toContainText('New Dawn Community', { timeout: 30_000 });
  await page.waitForTimeout(2500);

  const continueSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [continue-new-dawn]', JSON.stringify(continueSave));
  expect(continueSave?.location).toBe('wuse-2');
  expect(continueSave?.player?.y, 'Production Continue must stay on the community ground').toBeLessThan(-30.4);
  expect(continueSave?.player?.y).toBeGreaterThan(-31.5);

  // 3. Inject a stale floating save (y = 0 at Ajesa Street) -> Reload -> Continue -> must snap to -7.973
  await page.evaluate(() => {
    const raw = localStorage.getItem(sessionStorage.getItem('naija-test.save-key')!);
    if (raw) {
      const s = JSON.parse(raw);
      s.player = { x: -1802.25, y: 0, z: -1020.27, yaw: 0 };
      s.savedAt = Date.now() + 1;
      localStorage.setItem(sessionStorage.getItem('naija-test.save-key')!, JSON.stringify(s));
    }
  });
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() => (window as any).__naijaLocation.get().id === 'wuse-2', null, { timeout: 30_000 }); // the estate's header names Wuse II too
  await page.waitForTimeout(2500);

  const recoveredSave = await readSavedPlayer();
  console.log('PROD_GROUNDING [recovered-floating-save]', JSON.stringify(recoveredSave));
  expect(recoveredSave?.location).toBe('wuse-2');
  expect(recoveredSave?.player?.y, 'Stale floating save (y=0) must snap to Ajesa Street ground (-7.973)').toBeLessThan(-7.5);
  expect(recoveredSave?.player?.y).toBeGreaterThan(-8.5);

  console.log('PROD_FAILED_NETWORK_REQUESTS', JSON.stringify(failedRequests));
  expect(failedRequests).toEqual([]);
});
