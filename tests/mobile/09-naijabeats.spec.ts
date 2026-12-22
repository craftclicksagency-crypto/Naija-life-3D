import { expect, test } from '@playwright/test';
import { enterWorld } from './helpers';

test('Sprint 4: NaijaBeats AI Studio, Paid Uploads Closed, Promote & Royalties', async ({ page }) => {
  await enterWorld(page);
  // enterWorld keeps the default origin, Hustler: ₦15,000 and 150 clout (owner, 23 Dec 2026)
  await expect(page.getByTestId('hud-clout')).toContainText('150');
  await expect(page.locator('.hud-wallet-amount')).toContainText('15,000');

  // Open Phone -> NaijaBeats
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: /NaijaBeats/i }).click();

  // 1. AI Studio -> Generate & Release AI Song (₦2,500, +35 ⭐ Clout)
  await page.getByTestId('tab-ai-studio').click();
  await page.getByTestId('ai-song-title').fill('Abuja Nights');
  await page.getByTestId('ai-song-prompt').fill('Rooftop log drums');
  await page.getByTestId('generate-ai-song-btn').click();

  await expect(page.getByTestId('hud-clout')).toContainText('185');
  await expect(page.locator('.hud-wallet-amount')).toContainText('12,500');
  await expect(page.getByText('Abuja Nights').first()).toBeVisible();

  // 2. Promote AI Track (-₦1,000, +20 ⭐ Clout) & Claim Royalties (+₦4,100)
  await page.getByTestId('promote-track-btn').first().click();
  await expect(page.getByTestId('hud-clout')).toContainText('205');
  await expect(page.locator('.hud-wallet-amount')).toContainText('11,500');

  await page.getByTestId('claim-royalties-btn').click();
  await expect(page.locator('.hud-wallet-amount')).toContainText('15,600');

  // 3. Real-artist upload: real-money payments are off, so nothing can be paid, verified or published
  await page.getByTestId('tab-real-upload').click();
  await page.getByTestId('real-artist-name').fill('Wizzy Abuja');
  await page.getByTestId('real-song-title').fill('Maitama Anthem');
  await expect(page.getByTestId('publish-real-song-btn')).toBeDisabled();

  await page.getByTestId('tier-billboard-25k').click();
  await expect(page.getByTestId('paid-uploads-closed')).toContainText('No payment was taken');
  await expect(page.getByTestId('pay-upload-fee-btn')).toBeDisabled();
  await expect(page.getByTestId('publish-real-song-btn')).toBeDisabled();
  await expect(page.getByText(/Payment Verified/i)).toHaveCount(0);

  // 4. Clout and wallet are unchanged
  await expect(page.getByTestId('hud-clout')).toContainText('205');
  await expect(page.locator('.hud-wallet-amount')).toContainText('15,600');
});

