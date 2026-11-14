import { expect, test } from '@playwright/test';
import { enterWorld } from './helpers';

test('Sprint 4: NaijaBeats AI Studio, Paystack Real-Song Gate, Promote & Royalties', async ({ page }) => {
  await enterWorld(page);

  // Open Phone -> NaijaBeats
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /NaijaBeats/i }).click();

  // 1. AI Studio -> Generate & Release AI Song (₦2,500, +35 ⭐ Clout)
  await page.getByTestId('tab-ai-studio').click();
  await page.getByTestId('ai-song-title').fill('Abuja Nights');
  await page.getByTestId('ai-song-prompt').fill('Rooftop log drums');
  await page.getByTestId('generate-ai-song-btn').click();

  await expect(page.getByTestId('hud-clout')).toContainText('135');
  await expect(page.locator('.hud-wallet-amount')).toContainText('22,500');
  await expect(page.getByText('Abuja Nights').first()).toBeVisible();

  // 2. Promote AI Track (-₦1,000, +20 ⭐ Clout) & Claim Royalties (+₦4,100)
  await page.getByTestId('promote-track-btn').first().click();
  await expect(page.getByTestId('hud-clout')).toContainText('155');
  await expect(page.locator('.hud-wallet-amount')).toContainText('21,500');

  await page.getByTestId('claim-royalties-btn').click();
  await expect(page.locator('.hud-wallet-amount')).toContainText('25,600');

  // 3. Real-Artist Upload: Publish button is disabled until Paystack payment is completed
  await page.getByTestId('tab-real-upload').click();
  await page.getByTestId('real-artist-name').fill('Wizzy Abuja');
  await page.getByTestId('real-song-title').fill('Maitama Anthem');
  await expect(page.getByTestId('publish-real-song-btn')).toBeDisabled();

  await page.getByTestId('tier-billboard-25k').click();
  await page.getByTestId('pay-upload-fee-btn').click();
  await page.getByTestId('confirm-paystack-payment-btn').click();

  await expect(page.getByTestId('publish-real-song-btn')).toBeEnabled();
  await page.getByTestId('publish-real-song-btn').click();

  // 4. Published #1 on chart + +150 ⭐ Clout (155 -> 305)
  await expect(page.getByTestId('hud-clout')).toContainText('305');
  await expect(page.getByText('#1 Maitama Anthem')).toBeVisible();
});

