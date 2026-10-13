import { expect, test } from '@playwright/test';
import { auditLayout, enterWorld, noIssues, rotateAndAudit } from './helpers';

/** Checklist 11 and 12: phone open through a rotation; HUD audit in both orientations. */
test('phone panel survives rotation; HUD layout in both orientations', async ({ page }, testInfo) => {
  await enterWorld(page);
  const phone = '.smartphone-container';
  await page.getByRole('button', { name: 'Phone' }).tap();
  await expect(page.locator(phone)).toBeVisible();
  expect(await auditLayout(page, phone), 'phone').toEqual([]);
  const rot = await rotateAndAudit(page, testInfo, phone, 'phone');
  expect(rot, 'phone after rotation').toEqual(noIssues(rot));
  await page.getByRole('button', { name: 'Close phone' }).tap();
  await expect(page.locator(phone)).toBeHidden();

  const v = page.viewportSize()!;
  await page.setViewportSize({ width: v.height, height: v.width });
  await page.waitForTimeout(800);
  expect(await auditLayout(page), `HUD rotated to ${v.height}x${v.width}`).toEqual([]);
  await page.setViewportSize(v);
  await page.waitForTimeout(800);
  expect(await auditLayout(page), 'HUD rotated back').toEqual([]);
});
