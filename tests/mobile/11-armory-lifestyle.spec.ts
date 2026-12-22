import { expect, test } from '@playwright/test';
import { enterWorld, hooks } from './helpers';

test('Sprint 6: Armory, Underworld Threat, VIP Companion Intimacy & Family Dynasty', async ({ page }) => {
  await enterWorld(page);
  // the start now depends on the origin chosen (22 Dec 2026); the sums below start from the fixed ₦25,000
  await hooks(page, 'setup.resetEconomy');

  // 1. Top up wallet in Phone -> Wallet (+₦100,000 -> ₦125,000) so we can test full flow
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.locator('.smartphone-container').getByRole('button', { name: /Wallet/i }).click();
  await page.getByTestId('wallet-test-topup').click();
  await expect(page.locator('.hud-wallet-amount')).toContainText('125,000');

  // 2. Open Life & Armory -> Buy Firearm License (-₦5k) & Licensed Pistol (-₦12k)
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /Life & Armory/i }).click();
  await page.getByTestId('buy-license-btn').click();
  await expect(page.getByTestId('license-status')).toContainText('Licensed');
  await page.getByTestId('buy-weapon-licensed-pistol').click();
  await expect(page.getByTestId('equip-weapon-licensed-pistol')).toContainText('Equipped');

  // Trigger & resolve Area Boy Shakedown via Pay (-₦2k)
  await page.getByTestId('trigger-thug-btn').click();
  await page.getByTestId('resolve-shakedown-pay').click();
  await expect(page.getByTestId('lifestyle-feedback')).toContainText('You paid and they let you pass');

  // 3. Date Ebele (companion id chioma) & Trigger Bedroom Intimacy
  await page.getByTestId('tab-companions').click();
  await page.getByTestId('meet-companion-chioma').click();
  await page.getByTestId('intimacy-action-btn').click();
  await expect(page.getByTestId('lifestyle-feedback')).toContainText('Ebele');

  // 4. Marriage, Owambe Wedding & Family Dynasty Heir
  await page.getByTestId('tab-family').click();
  await page.getByTestId('marry-partner-btn').click();
  await expect(page.getByTestId('family-dynasty-badge')).toContainText('Okafor Dynasty');
  await page.getByTestId('add-family-heir-btn').click();
  await expect(page.getByTestId('lifestyle-feedback')).toContainText('Chidi Jr.');

  // 5. Close phone and confirm HUD combat buttons are visible while armed on foot
  await page.getByRole('button', { name: 'Close phone' }).click();
  await expect(page.getByTestId('fire-weapon-btn')).toBeVisible();
  // The Street Hold-Up button was removed (owner decision, 15 Dec): crime is a consequence, not a HUD action.
  await expect(page.getByTestId('robbery-action-btn')).toHaveCount(0);
});

