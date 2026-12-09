import fs from 'node:fs';
import { expect, test } from '@playwright/test';

test('Mobile viewport: verify distinct street outfits for Amina/Zainab (Abuja Estate) and Hauwa/Fatima (Wuse II)', async ({ page }) => {
  test.setTimeout(240_000);
  fs.mkdirSync('test-results/npc-outfits', { recursive: true });

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();

  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  // 1. Enter Abuja Estate (default) — step slightly forward/right so Amina (left sidewalk) and Zainab (right sidewalk) are both in view
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(1400);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/npc-outfits/1-estate-amina-zainab-t0.png' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/npc-outfits/2-estate-amina-zainab-walking.png' });

  // 2. Travel to Wuse II (via Leave World -> Wuse II) to capture Hauwa (Deep Burgundy) and Fatima (Warm Terracotta Ankara)
  await page.getByRole('button', { name: 'Pause menu' }).click();
  await page.getByRole('button', { name: /Leave World/i }).click();
  await page.getByRole('button', { name: /^Leave World$/ }).click();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 15_000 });

  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();
  const cont2 = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont2.scrollIntoViewIfNeeded();
  await cont2.click();
  await page.getByRole('button', { name: /Wuse II/i }).first().click();
  const enter2 = page.getByRole('button', { name: /Enter World/ });
  await expect(enter2).toBeEnabled({ timeout: 90_000 });
  await enter2.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 25_000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/npc-outfits/3-wuse2-hauwa-fatima-t0.png' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/npc-outfits/4-wuse2-hauwa-fatima-walking.png' });
});
