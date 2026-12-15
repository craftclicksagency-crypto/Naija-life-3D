import { expect, test } from '@playwright/test';
import { enterWorld } from './helpers';

test('Sprint 3: Clout, Naira Spray, NaijaGist, Citizen ID Pillars & Wardrobe Drip', async ({ page }) => {
  await enterWorld(page);

  // 1. HUD shows starting Clout ⭐ 100 and Spray ₦1k button
  await expect(page.getByTestId('hud-clout')).toContainText('100');
  const sprayBtn = page.getByTestId('spray-cash-button');
  await expect(sprayBtn).toBeVisible();

  // 2. Tap Spray ₦1k -> Wallet drops by ₦1,000 (25,000 -> 24,000), Clout rises 100 -> 115
  await sprayBtn.click();
  await expect(page.getByTestId('hud-clout')).toContainText('115');
  await expect(page.locator('.hud-wallet-amount')).toContainText('24,000');
  await expect(page.getByTestId('spray-toast')).toContainText('+15');

  // 3. Open Phone -> NaijaGist shows live Money Rain post and Post Street Flex works
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /NaijaGist/i }).click();
  await expect(page.getByText(/Money Rain/i).first()).toBeVisible();
  await page.getByTestId('gist-post-flex').click();
  await expect(page.getByTestId('hud-clout')).toContainText('125');

  // 4. Back to Phone Home -> Citizen ID shows Pillar, Clout & lets player switch Pillar
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /Citizen ID/i }).click();
  await expect(page.getByTestId('profile-clout')).toContainText('125');
  await expect(page.getByTestId('profile-heat')).toContainText('0%');
  await page.getByRole('button', { name: /Politician/i }).click();
  await expect(page.getByTestId('profile-role-title')).toContainText('Ward Councillor');

  // 5. Back to Phone Home -> Wardrobe allows buying Senator suit (+25 Clout) & toggling accessories
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /Wardrobe/i }).click();
  // Tapping a tile only previews it; Put on confirms it (WardrobeScreen footer).
  await page.getByRole('button', { name: /^Shades$/ }).click();
  await page.getByRole('button', { name: 'Put on', exact: true }).click();
  await expect(page.getByText('Wearing now')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take off', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Shop' }).click();
  await page.getByText('Senator suit').click();
  await page.getByRole('button', { name: /Buy for ₦9,500/i }).click();
  await page.getByRole('button', { name: /Confirm & pay/i }).click();
  await expect(page.getByTestId('hud-clout')).toContainText('150');
});

