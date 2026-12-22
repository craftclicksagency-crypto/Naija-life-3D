import { expect, test } from '@playwright/test';
import { enterWorld, hooks } from './helpers';

test('Sprint 3: Clout, Cash Tip, NaijaGist, Citizen ID Pillars & Wardrobe Drip', async ({ page }) => {
  await enterWorld(page);
  // the start now depends on the origin chosen (22 Dec 2026); this test is about tips and clout from the fixed
  // starting economy (₦25,000, clout 100), so it sets that first, as 06-home does
  await hooks(page, 'setup.resetEconomy');

  // 1. HUD shows starting Clout ⭐ 100 and Tip ₦1k button (a tip is handed over; naira is never sprayed)
  await expect(page.getByTestId('hud-clout')).toContainText('100');
  const tipBtn = page.getByTestId('tip-cash-button');
  await expect(tipBtn).toBeVisible();
  await expect(tipBtn).toHaveText(/Tip ₦1k/);

  // 2. Tap Tip ₦1k -> Wallet drops by ₦1,000 (25,000 -> 24,000), Clout rises 100 -> 115
  await tipBtn.click();
  await expect(page.getByTestId('hud-clout')).toContainText('115');
  await expect(page.locator('.hud-wallet-amount')).toContainText('24,000');
  await expect(page.getByTestId('hud-toast')).toContainText('You tipped');
  await expect(page.getByTestId('hud-toast')).toContainText('+15');

  // 3. Open Phone -> NaijaGist shows the live Big Heart tip post and Post Street Flex works
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /NaijaGist/i }).click();
  await expect(page.getByText(/Big Heart!.*Tip for a street vendor/i).first()).toBeVisible();
  await page.getByTestId('gist-post-flex').click();
  await expect(page.getByTestId('hud-clout')).toContainText('125');

  // 4. Back to Phone Home -> Citizen ID shows Pillar, Clout & lets player switch Pillar
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /Citizen ID/i }).click();
  await expect(page.getByTestId('profile-clout')).toContainText('125');
  await expect(page.getByTestId('profile-heat')).toContainText('0%');
  await page.getByRole('button', { name: /Politician/i }).click();
  await expect(page.getByTestId('profile-role-title')).toContainText('Ward Councillor');

  // 5. Back to Phone Home -> Wardrobe allows buying a garment (+25 Clout) & toggling accessories
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /Wardrobe/i }).click();
  // Tapping a tile only previews it; Put on confirms it (WardrobeScreen footer) and clears the selection.
  await page.getByRole('button', { name: /^Shades$/ }).click();
  await page.getByRole('button', { name: 'Put on', exact: true }).click();
  await expect(page.getByText('Put on Shades.')).toBeVisible();
  // The worn tile carries the On badge; selecting it again shows it is really worn, not just previewed.
  const worn = page.getByRole('button', { name: 'Shades On', exact: true });
  await expect(worn).toBeVisible();
  await worn.click();
  await expect(page.getByText('Wearing now')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take off', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Shop' }).click();
  // The Senator suit left the catalogue in 3768a7c; any garment purchase still adds +25 Clout.
  await page.getByText('Midnight zip jacket', { exact: true }).click();
  await page.getByRole('button', { name: /Buy for ₦8,500/i }).click();
  await page.getByRole('button', { name: /Confirm & pay/i }).click();
  await expect(page.getByTestId('hud-clout')).toContainText('150');
});

