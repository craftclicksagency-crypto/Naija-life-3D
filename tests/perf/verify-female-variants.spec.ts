import { ensureTestAccount, advanceCreator, startCharacterCreation, startIn } from '../character-creation';
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function goToCharacterCreation(page: Page, clearStorage = true) {
  await page.goto('/');
  if (clearStorage) {
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  }
  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 25_000 });
  await startCharacterCreation(page);
  await advanceCreator(page, 1);
}

test('Female -> Christian (Regal Ankara Grace) preview, spawn, Continue + Female -> Muslim (Emerald Grace)', async ({ page }) => {
  test.setTimeout(240_000);
  fs.mkdirSync('test-results/female-variants', { recursive: true });

  // 1. Female -> Christian: Preview -> Enter World -> Save -> Reload -> Continue
  await goToCharacterCreation(page, true);
  await page.getByRole('button', { name: 'Girls & women' }).first().click();
  const christianBtn = page.getByTestId('female-variant-christian');
  await expect(christianBtn).toBeVisible({ timeout: 10_000 });
  await christianBtn.click();
  await expect(christianBtn).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/female-variants/1-female-christian-preview.png' });

  await advanceCreator(page, 2);
  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();
  await page.getByRole('button', { name: /Wuse II/i }).first().click();
  await startIn(page, 'abuja-estate');
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.getByTestId('joystick')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2000);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/female-variants/2-female-christian-spawn.png' });

  // Leave World to persist save, assert save payload, then reload & Continue
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave World', exact: true }).click();
  await ensureTestAccount(page);
  await expect(page.getByRole('button', { name: /^(Play|New game)$/ })).toBeVisible({ timeout: 15_000 });

  const savedData = await page.evaluate(() => {
    const raw = localStorage.getItem(sessionStorage.getItem('naija-test.save-key')!);
    return raw ? JSON.parse(raw) : null;
  });
  expect(savedData).not.toBeNull();
  expect(savedData.appearance?.gender).toBe('female');
  expect(savedData.appearance?.assetId).toBe('woman_ankara');
  expect(savedData.appearance?.starterOutfitId).toBe('f_starter_ankara');
  console.log('SAVED_CHRISTIAN_APPEARANCE', JSON.stringify(savedData.appearance));

  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByTestId('joystick')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2000);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/female-variants/3-female-christian-continue.png' });

  // 2. Female -> Muslim: Preview -> Enter World
  await goToCharacterCreation(page, true);
  await page.getByRole('button', { name: 'Girls & women' }).first().click();
  const muslimBtn = page.getByTestId('female-variant-muslim');
  await expect(muslimBtn).toBeVisible({ timeout: 10_000 });
  await muslimBtn.click();
  await expect(muslimBtn).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/female-variants/4-female-muslim-preview.png' });

  await advanceCreator(page, 2);
  const cont3 = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont3.scrollIntoViewIfNeeded();
  await cont3.click();
  await page.getByRole('button', { name: /Wuse II/i }).first().click();
  await startIn(page, 'abuja-estate');
  const enter2 = page.getByRole('button', { name: /Enter World/ });
  await expect(enter2).toBeEnabled({ timeout: 90_000 });
  await enter2.click();
  await expect(page.getByTestId('joystick')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2000);
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/female-variants/5-female-muslim-spawn.png' });
});
