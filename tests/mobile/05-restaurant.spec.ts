import { expect, test } from '@playwright/test';
import { SHEET, TouchDriver, auditLayout, econ, enterWorld, hooks, noIssues, rotateAndAudit, snap, tapInteract, walkRoute } from './helpers';

/**
 * Checklist 9 and 11: Iya Bisi's Kitchen — takeaway into the Bag, drinking from the Bag
 * app, dine-in at the assigned table, and leftovers packed into the Bag on leaving.
 * Rotates the phone with the menu panel open.
 */
// Ends at the order point in front of the kitchen island's bar stools (restaurant.ts RESTAURANT_STATIONS.counter).
const TO_COUNTER: [number, number][] = [[24.3, 14.7], [26.4, 14.8], [26.4, 16.2], [26.4, 18.2], [26.8, 20.9]];

test('restaurant: takeaway, Bag, dine-in, leftovers', async ({ page, browserName }, testInfo) => {
  testInfo.annotations.push({ type: 'setup', description: 'SETUP ONLY: player placed on the pavement aisle outside the restaurant (setup.placePlayerAt); walking in uses the touch joystick' });
  await enterWorld(page);
  await hooks(page, 'setup.resetEconomy');
  const touch = await TouchDriver.create(page, browserName);
  await hooks(page, 'setup.placePlayerAt', 24, 7.6, 0);
  await page.waitForTimeout(500);
  await walkRoute(page, touch, TO_COUNTER, 0.45);

  // Takeaway: 2 × zobo.
  await tapInteract(page, 'restaurant_counter');
  const sheet = page.locator(SHEET);
  await expect(sheet.getByRole('radio', { name: /Takeaway/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'More Zobo (large)' }).tap();
  await sheet.getByRole('button', { name: 'More Zobo (large)' }).tap();
  expect(await auditLayout(page, SHEET), 'menu panel').toEqual([]);
  const rot = await rotateAndAudit(page, testInfo, SHEET, 'restaurant-menu');
  expect(rot, 'menu panel after rotation').toEqual(noIssues(rot));
  await expect(sheet.getByLabel('Zobo (large) quantity')).toHaveValue('2');
  await sheet.getByRole('button', { name: 'Review order' }).tap();
  await sheet.getByRole('button', { name: /Confirm & pay/ }).tap();
  await expect(sheet.getByRole('status')).toContainText('added to your Bag');
  expect((await econ(page)).inventory.r_zobo).toBe(2);
  await sheet.getByRole('button', { name: 'Done' }).tap();

  // Drink one from the Bag app (phone).
  const phone = page.locator('.smartphone-container');
  await page.getByRole('button', { name: 'Phone' }).tap();
  await phone.getByRole('button', { name: /Bag/ }).tap();
  await phone.getByRole('button', { name: 'Drink' }).first().tap();
  await expect.poll(async () => (await econ(page)).inventory.r_zobo ?? 0).toBe(1);
  await snap(page, testInfo, 'bag-after-drink');
  expect(await auditLayout(page, '.smartphone-container'), 'Bag app').toEqual([]);
  await page.getByRole('button', { name: 'Close phone' }).tap();

  // Dine-in: 2 × dodo, served at Table 1 (first table assigned after a reset).
  await tapInteract(page, 'restaurant_counter');
  await sheet.getByRole('radio', { name: /Dine-in/ }).tap();
  await sheet.getByRole('button', { name: 'More Fried plantain (dodo)' }).tap();
  await sheet.getByRole('button', { name: 'More Fried plantain (dodo)' }).tap();
  await sheet.getByRole('button', { name: 'Review order' }).tap();
  await sheet.getByRole('button', { name: /Confirm & pay/ }).tap();
  await expect(sheet.getByRole('status')).toContainText('Served at Table 1');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await walkRoute(page, touch, [[26.4, 18.2], [22.8, 18.8]], 0.45);
  await tapInteract(page, 'restaurant_t1');
  await sheet.getByRole('button', { name: 'Eat one' }).first().tap();
  await expect(sheet.getByRole('status')).toContainText('1 left');
  expect(await auditLayout(page, SHEET), 'table panel').toEqual([]);
  await sheet.getByRole('button', { name: 'Close' }).last().tap();

  // Leave with one portion uneaten: packed into the Bag.
  await walkRoute(page, touch, [[26.4, 18.2], [26.4, 16.2], [26.4, 14.8], [24.3, 14.7], [24, 7.6]], 0.5);
  await expect.poll(async () => (await econ(page)).inventory.r_dodo ?? 0, { message: 'leftover dodo in the Bag' }).toBe(1);
});
