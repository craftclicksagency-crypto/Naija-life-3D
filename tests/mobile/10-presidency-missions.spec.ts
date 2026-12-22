import { expect, test } from '@playwright/test';
import { enterWorld } from './helpers';

test('Sprint 5: Aso Rock Presidency, Cabinet, Tax Rate, Treasury, Crew & Custom Missions', async ({ page }) => {
  await enterWorld(page);
  // enterWorld keeps the default origin, Hustler: ₦15,000 and 150 clout (owner, 23 Dec 2026)
  await expect(page.getByTestId('hud-clout')).toContainText('150');
  await expect(page.locator('.hud-wallet-amount')).toContainText('15,000');

  // 1. Open Phone -> Aso Rock
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /Aso Rock/i }).click();

  // Hold 2 campaign rallies (24% -> 42% -> 60%, -₦6,000) and win Presidency
  await page.getByTestId('campaign-rally-btn').click();
  await page.getByTestId('campaign-rally-btn').click();
  await expect(page.getByTestId('aso-approval')).toContainText('60%');
  await page.getByTestId('win-presidency-btn').click();
  await expect(page.getByTestId('aso-president-name')).toContainText('GCFR');

  // Set Tax Rate to 15% and Claim Treasury Allocation (+₦15,000)
  await page.getByTestId('tax-rate-15').click();
  await expect(page.getByTestId('aso-tax-rate')).toContainText('15%');
  await page.getByTestId('claim-treasury-btn').click();
  await expect(page.locator('.hud-wallet-amount')).toContainText('24,000');

  // 2. Back -> Jobs / Ops Board -> Recruit Crew Member (-₦2,000 -> ₦22,000)
  await page.getByRole('button', { name: /← Apps/i }).click();
  await page.getByRole('button', { name: /^Jobs\b/ }).click(); // the Jobs app, not the story card's 'Open Jobs'
  await page.getByTestId('tab-crew').click();
  await page.getByTestId('recruit-member-name').fill('Chinedu Sniper');
  await page.getByTestId('recruit-member-btn').click();
  await expect(page.locator('.hud-wallet-amount')).toContainText('22,000');

  // 3. Create Custom Mission -> starts on Step 1 with verified objectives (no instant-payout bypass)
  await page.getByTestId('tab-create-mission').click();
  await page.getByTestId('custom-mission-title').fill('Plaza Supply Run');
  await page.getByTestId('create-custom-mission-btn').click();

  await expect(page.getByTestId('hud-active-op')).toContainText('Plaza Supply Run');
  await expect(page.getByTestId('mission-step-hint')).toBeVisible();
  await expect(page.getByTestId('complete-mission-btn')).toHaveCount(0);
  await expect(page.locator('.hud-wallet-amount')).toContainText('22,000');
});

