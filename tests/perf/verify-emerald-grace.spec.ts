import fs from 'node:fs';
import { expect, test } from '@playwright/test';

test('Verify Emerald Grace female character in Character Creation and Wuse II', async ({ page }) => {
  test.setTimeout(180_000);
  fs.mkdirSync('test-results/emerald-grace', { recursive: true });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const age = page.getByRole('checkbox').first();
  await expect(page.getByRole('button', { name: /^▶ Play$/ })).toBeVisible({ timeout: 25_000 });
  if (!(await age.isChecked())) await page.getByText('I confirm I am 18 or older').click();
  await page.getByRole('button', { name: /^▶ Play$/ }).click();

  // Select Female body type -> Ankara dress or set (Regal Ankara Grace)
  const femaleBtn = page.getByRole('button', { name: /Female/i }).first();
  await expect(femaleBtn).toBeVisible({ timeout: 25_000 });
  await femaleBtn.click();
  const ankaraBtn = page.getByRole('button', { name: /Ankara dress or set/i }).first();
  await expect(ankaraBtn).toBeVisible({ timeout: 15_000 });
  await ankaraBtn.click();
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'test-results/emerald-grace/1-ankara-creation.png' });

  const cont = page.getByRole('button', { name: /Continue to Enter World/ });
  await cont.scrollIntoViewIfNeeded();
  await cont.click();

  // Select Wuse II and enter world
  await page.getByRole('button', { name: /Wuse II/i }).first().click();
  const enter = page.getByRole('button', { name: /Enter World/ });
  await expect(enter).toBeEnabled({ timeout: 90_000 });
  await enter.click();
  await expect(page.locator('.hud-wallet-amount')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('header')).toContainText('Wuse II', { timeout: 25_000 });
  await page.waitForTimeout(2500);

  // Switch to third-person and walk a few steps to verify Walking_Woman + idle
  await page.keyboard.press('KeyC');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'test-results/emerald-grace/2-ankara-ajesa-idle.png' });

  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'test-results/emerald-grace/3-ankara-ajesa-walk.png' });
  await page.keyboard.up('KeyW');

  console.log('EMERALD_GRACE_ERRORS', JSON.stringify(errors));
});

