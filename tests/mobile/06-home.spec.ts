import { expect, test } from '@playwright/test';
import { SHEET, TouchDriver, auditLayout, econ, enterWorld, hooks, noIssues, rotateAndAudit, snap, tapInteract, walkRoute } from './helpers';

/**
 * Checklist 10 and 11: starter home — walk in, light switch, Bag ⇄ storage transfers, and
 * rotating with the storage panel open.
 */
test('home: entry, lights, storage transfers', async ({ page, browserName }, testInfo) => {
  testInfo.annotations.push({
    type: 'setup',
    description: 'SETUP ONLY: No. 12 rented through the housing rules (setup.takeHome; new players rent the slum room since 22 Dec 2026), 2 × zobo put in the Bag through the restaurant order rules (setup.giveTakeaway) and player placed outside the gate (setup.placePlayerAt)',
  });
  await enterWorld(page);
  await hooks(page, 'setup.resetEconomy');
  // a new player does not hold No. 12: its switch and cupboard are not offered until it is rented or bought
  expect((await econ(page)).home.ownerId).toBe('');
  const rented = await hooks<{ ok: boolean }>(page, 'setup.takeHome', 'no12', 'rent');
  expect(rented.ok).toBe(true);
  expect((await econ(page)).balance).toBe(25000 - 12000);
  await hooks(page, 'setup.giveTakeaway', { r_zobo: 2 });
  const touch = await TouchDriver.create(page, browserName);
  await hooks(page, 'setup.placePlayerAt', 9.6, -6.8, 0);
  await page.waitForTimeout(500);
  await walkRoute(page, touch, [[9.6, -8.4], [9.6, -10.6], [9.6, -12.6], [9.6, -13.4], [9.6, -14.5], [10.7, -14.3]], 0.4);

  const lights0 = (await econ(page)).home.lightsOn;
  await tapInteract(page, 'home_lights');
  await expect.poll(async () => (await econ(page)).home.lightsOn).toBe(!lights0);
  await snap(page, testInfo, 'lights-toggled');

  await walkRoute(page, touch, [[10.0, -16.5], [9.8, -19.2], [11.1, -20.8]], 0.4);
  await tapInteract(page, 'home_storage');
  const sheet = page.locator(SHEET);
  await expect(sheet).toBeVisible();
  expect(await auditLayout(page, SHEET), 'storage panel').toEqual([]);
  const rot = await rotateAndAudit(page, testInfo, SHEET, 'storage-panel');
  expect(rot, 'storage panel after rotation').toEqual(noIssues(rot));

  await sheet.getByRole('button', { name: 'More Zobo (large) (bag)' }).tap();
  await expect(sheet.getByLabel('Zobo (large) quantity to store')).toHaveValue('2');
  await sheet.getByRole('button', { name: 'Fewer Zobo (large) (bag)' }).tap();
  await sheet.getByRole('button', { name: 'Store', exact: true }).tap();
  await expect.poll(async () => (await econ(page)).home.storage.r_zobo ?? 0).toBe(1);
  expect((await econ(page)).inventory.r_zobo).toBe(1);

  const storageTab = sheet.getByRole('tab', { name: /Storage/ });
  if (await storageTab.isVisible()) await storageTab.tap(); // narrow layouts show one list at a time
  await sheet.getByRole('button', { name: 'Take', exact: true }).tap();
  await expect.poll(async () => (await econ(page)).home.storage.r_zobo ?? 0).toBe(0);
  expect((await econ(page)).inventory.r_zobo).toBe(2);
  await snap(page, testInfo, 'storage-after-transfers');
});
