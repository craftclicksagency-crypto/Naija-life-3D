import { expect, test } from '@playwright/test';
import { SHEET, TouchDriver, auditLayout, econ, enterWorld, hooks, noIssues, rotateAndAudit, snap, sum, tapInteract, walkRoute } from './helpers';

/**
 * Checklist 8 and 11: Mama Chidi's shop — shelf quantity buttons, basket, checkout, and
 * rotating the phone with the shelf and counter panels open.
 */
test('shop: quantity buttons, basket, checkout, rotate with panels open', async ({ page, browserName }, testInfo) => {
  testInfo.annotations.push({ type: 'setup', description: 'SETUP ONLY: player placed on the pavement outside the shop door (setup.placePlayerAt); walking in uses the touch joystick' });
  await enterWorld(page);
  await hooks(page, 'setup.resetEconomy');
  const touch = await TouchDriver.create(page, browserName);
  await hooks(page, 'setup.placePlayerAt', -23.8, -9.4, 0);
  await page.waitForTimeout(500);
  await walkRoute(page, touch, [[-23.8, -11.2], [-23.8, -12.9], [-24.25, -14.3]], 0.4);

  await tapInteract(page, 'shelf_snacks');
  const sheet = page.locator(SHEET);
  await expect(sheet).toBeVisible();
  const qty = sheet.getByLabel('Quantity', { exact: true });
  await expect(qty).toHaveValue('1');
  await sheet.getByRole('button', { name: 'More', exact: true }).tap();
  await sheet.getByRole('button', { name: 'More', exact: true }).tap();
  await expect(qty).toHaveValue('3');
  await sheet.getByRole('button', { name: 'Fewer', exact: true }).tap();
  await expect(qty).toHaveValue('2');
  expect(await auditLayout(page, SHEET), 'shelf panel').toEqual([]);
  const rot1 = await rotateAndAudit(page, testInfo, SHEET, 'shelf-panel');
  expect(rot1, 'shelf panel after rotation').toEqual(noIssues(rot1));
  await expect(qty).toHaveValue('2'); // state survives rotation
  await sheet.getByRole('button', { name: 'Add to basket' }).tap();
  await expect(sheet.getByRole('status')).toContainText('Added 2');
  expect(sum((await econ(page)).basket)).toBe(2);
  await sheet.getByRole('button', { name: 'Close' }).first().tap();
  await expect(sheet).toBeHidden();

  await walkRoute(page, touch, [[-26.2, -13.9], [-28.05, -13.8]], 0.45);
  await tapInteract(page, 'shop_counter');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: /^More / }).first().tap();
  await expect.poll(async () => sum((await econ(page)).basket)).toBe(3);
  await sheet.getByRole('button', { name: /^Fewer / }).first().tap();
  await expect.poll(async () => sum((await econ(page)).basket)).toBe(2);
  const rot2 = await rotateAndAudit(page, testInfo, SHEET, 'checkout-panel');
  expect(rot2, 'checkout panel after rotation').toEqual(noIssues(rot2));
  const before = await econ(page);
  await sheet.getByRole('button', { name: /^Pay ₦/ }).tap();
  await sheet.getByRole('button', { name: /Confirm & pay/ }).tap();
  await expect(sheet.getByRole('status')).toContainText('Paid');
  const after = await econ(page);
  expect(sum(after.basket), 'basket emptied').toBe(0);
  expect(sum(after.inventory) - sum(before.inventory), 'two items in the Bag').toBe(2);
  expect(after.balance, 'wallet charged').toBeLessThan(before.balance);
  await snap(page, testInfo, 'shop-receipt');
  expect(await auditLayout(page, SHEET), 'receipt').toEqual([]);
});
